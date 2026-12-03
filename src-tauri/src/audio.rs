use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use tauri_plugin_shell::ShellExt;

use crate::byok;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WordTimestamp {
    pub word: String,
    pub start_ms: u64,
    pub end_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessedAudioResult {
    pub audio_path: String,
    pub duration_ms: u64,
    pub transcript: String,
    pub words: Vec<WordTimestamp>,
    pub provider_used: String,
    pub silence_trimmed: bool,
}

/// Wrap raw 16-bit mono PCM @ 24,000 Hz into a standard 44-byte RIFF/WAVE file
pub fn pcm24k_to_wav(pcm: &[u8]) -> Vec<u8> {
    let sample_rate: u32 = 24_000;
    let channels: u16 = 1;
    let bits_per_sample: u16 = 16;
    let byte_rate: u32 = sample_rate * u32::from(channels) * u32::from(bits_per_sample) / 8;
    let block_align: u16 = channels * bits_per_sample / 8;
    let data_size: u32 = pcm.len() as u32;
    let riff_size: u32 = 36 + data_size;

    let mut wav = Vec::with_capacity(44 + pcm.len());
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&riff_size.to_le_bytes());
    wav.extend_from_slice(b"WAVE");
    wav.extend_from_slice(b"fmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes()); // PCM format
    wav.extend_from_slice(&channels.to_le_bytes());
    wav.extend_from_slice(&sample_rate.to_le_bytes());
    wav.extend_from_slice(&byte_rate.to_le_bytes());
    wav.extend_from_slice(&block_align.to_le_bytes());
    wav.extend_from_slice(&bits_per_sample.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_size.to_le_bytes());
    wav.extend_from_slice(pcm);
    wav
}

/// Deterministic character-weighted fallback alignment so caption sync never fails
pub fn align_words_proportionally(text: &str, duration_ms: u64) -> Vec<WordTimestamp> {
    let tokens: Vec<&str> = text.split_whitespace().filter(|w| !w.is_empty()).collect();
    if tokens.is_empty() || duration_ms == 0 {
        return Vec::new();
    }

    let safe_dur = duration_ms.max(500);
    let weights: Vec<f64> = tokens
        .iter()
        .map(|w| {
            let clean_len = w.chars().filter(|c| c.is_alphanumeric()).count().max(2) as f64;
            let pause_bonus = if w.ends_with('.') || w.ends_with('?') || w.ends_with('!') {
                3.0
            } else if w.ends_with(',') {
                1.5
            } else {
                0.0
            };
            clean_len + pause_bonus
        })
        .collect();
    let total_weight: f64 = weights.iter().sum::<f64>().max(1.0);

    let mut cursor = 0.0f64;
    let mut out = Vec::with_capacity(tokens.len());

    for (i, token) in tokens.iter().enumerate() {
        let span = (weights[i] / total_weight) * (safe_dur as f64);
        let start_ms = cursor.round() as u64;
        cursor += span;
        let end_ms = if i == tokens.len() - 1 {
            safe_dur
        } else {
            (cursor.round() as u64).max(start_ms + 40).min(safe_dur)
        };
        out.push(WordTimestamp {
            word: (*token).to_string(),
            start_ms,
            end_ms,
        });
    }

    out
}

fn audio_cache_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Gagal mengakses AppData: {e}"))?
        .join("audio_cache");
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Gagal membuat folder audio_cache: {e}"))?;
    Ok(dir)
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

pub async fn probe_audio_duration_ms(app: &AppHandle, path: &str) -> Result<u64, String> {
    let output = app
        .shell()
        .sidecar("ffprobe")
        .map_err(|e| format!("Sidecar ffprobe tidak tersedia: {e}"))?
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            path,
        ])
        .output()
        .await
        .map_err(|e| format!("Gagal menjalankan ffprobe pada audio: {e}"))?;

    if !output.status.success() {
        return Err("ffprobe gagal membaca durasi file audio.".to_string());
    }

    let val: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Gagal parse durasi audio: {e}"))?;
    let sec = val["format"]["duration"]
        .as_str()
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);

    Ok((sec * 1000.0).round() as u64)
}

async fn synthesize_windows_offline_wav(text: &str, out_path: &PathBuf) -> Result<(), String> {
    let clean_text = text.replace('\r', " ").replace('\n', ". ");

    #[cfg(target_os = "windows")]
    {
        // Security: NEVER interpolate user/LLM text into PowerShell code (prevents Unicode curly-quote RCE & syntax breaks!)
        const PS_SCRIPT: &str = "Add-Type -AssemblyName System.Speech; \
            $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; \
            $voices = $s.GetInstalledVoices() | Where-Object { $_.Enabled }; \
            $idVoice = $voices | Where-Object { $_.VoiceInfo.Culture.Name -like 'id*' -or $_.VoiceInfo.Name -like '*Indones*' -or $_.VoiceInfo.Name -like '*Andika*' -or $_.VoiceInfo.Name -like '*Gadis*' -or $_.VoiceInfo.Name -like '*Ardi*' } | Select-Object -First 1; \
            if ($idVoice) { $s.SelectVoice($idVoice.VoiceInfo.Name) }; \
            $s.Rate = 1; \
            $s.Volume = 100; \
            $s.SetOutputToWaveFile($env:SYNKCUT_TTS_OUT); \
            $s.Speak($env:SYNKCUT_TTS_TEXT); \
            $s.Dispose();";

        let fut = tokio::process::Command::new("powershell")
            .kill_on_drop(true)
            .args(["-NoProfile", "-NonInteractive", "-Command", PS_SCRIPT])
            .env("SYNKCUT_TTS_OUT", out_path.as_os_str())
            .env("SYNKCUT_TTS_TEXT", &clean_text)
            .output();

        let output = tokio::time::timeout(std::time::Duration::from_secs(45), fut)
            .await
            .map_err(|_| "Offline TTS melebihi batas waktu 45 detik.".to_string())?
            .map_err(|e| format!("Gagal menjalankan Offline TTS: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Offline TTS gagal: {stderr}"));
        }
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        // macOS ships native `say` with Indonesian voice "Damayanti" (falls back to system default if unavailable)
        let aiff_path = out_path.with_extension("aiff");
        let run_say = |voice: Option<&str>| {
            let mut cmd = tokio::process::Command::new("say");
            cmd.kill_on_drop(true);
            if let Some(v) = voice {
                cmd.args(["-v", v]);
            }
            cmd.arg("-o").arg(&aiff_path).arg(&clean_text);
            cmd.output()
        };

        let first = tokio::time::timeout(std::time::Duration::from_secs(45), run_say(Some("Damayanti")))
            .await
            .map_err(|_| "macOS Offline TTS melebihi batas waktu 45 detik.".to_string())?
            .map_err(|e| format!("Gagal menjalankan macOS Offline TTS: {e}"))?;

        if !first.status.success() {
            let fallback = tokio::time::timeout(std::time::Duration::from_secs(45), run_say(None))
                .await
                .map_err(|_| "macOS Offline TTS melebihi batas waktu 45 detik.".to_string())?
                .map_err(|e| format!("Gagal menjalankan macOS Offline TTS: {e}"))?;
            if !fallback.status.success() {
                let stderr = String::from_utf8_lossy(&fallback.stderr);
                return Err(format!("macOS Offline TTS gagal: {stderr}"));
            }
        }

        let ffmpeg_bin = crate::hyperframes_export::resolve_ffmpeg_binary_pub()?;
        let conv = tokio::process::Command::new(&ffmpeg_bin)
            .args([
                "-y",
                "-i",
                aiff_path.to_string_lossy().as_ref(),
                "-ac",
                "1",
                "-ar",
                "24000",
                out_path.to_string_lossy().as_ref(),
            ])
            .output()
            .await
            .map_err(|e| format!("Gagal konversi audio macOS TTS ke WAV: {e}"))?;
        let _ = std::fs::remove_file(&aiff_path);
        if !conv.status.success() {
            let stderr = String::from_utf8_lossy(&conv.stderr);
            return Err(format!("Konversi WAV macOS TTS gagal: {stderr}"));
        }
        return Ok(());
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let _ = (clean_text, out_path);
        Err("Offline TTS bawaan hanya tersedia di Windows dan macOS. Gunakan Gemini/OpenAI TTS di Pengaturan.".to_string())
    }
}

async fn transcribe_with_gemini(
    app: &AppHandle,
    api_key: &str,
    audio_bytes: &[u8],
    mime_type: &str,
    known_script: Option<&str>,
    duration_ms: u64,
) -> Result<(String, Vec<WordTimestamp>), String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())?;

    let b64 = BASE64.encode(audio_bytes);
    let hint = known_script
        .filter(|s| !s.trim().is_empty())
        .map(|s| format!("Referensi naskah (gunakan ejaan yang benar jika sesuai): \"{s}\""))
        .unwrap_or_default();

    let prompt = format!(
        "Transkripsikan audio Bahasa Indonesia/Inggris ini secara akurat dan berikan timestamp milidetik per kata. \
         Total durasi audio adalah {duration_ms} ms. {hint}\n\
         Balas HANYA dalam JSON valid dengan struktur:\n\
         {{\"transcript\":\"teks lengkap\",\"words\":[{{\"word\":\"kata\",\"startMs\":0,\"endMs\":320}}]}}\n\
         Pastikan semua startMs dan endMs berada di antara 0 sampai {duration_ms} dan berurutan naik."
    );

    let body = json!({
        "contents": [{
            "role": "user",
            "parts": [
                { "inlineData": { "mimeType": mime_type, "data": b64 } },
                { "text": prompt }
            ]
        }],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.1
        }
    });

    let mut candidates = vec![byok::get_gemini_model_for_app(app)];
    for fb in byok::GEMINI_FALLBACK_MODELS {
        if !candidates.iter().any(|c| c == fb) {
            candidates.push(fb.to_string());
        }
    }

    let mut raw_text_opt: Option<String> = None;
    let mut last_status = 0u16;
    for candidate in candidates {
        let url = format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{candidate}:generateContent"
        );
        let res = match client
            .post(url)
            .header("x-goog-api-key", api_key)
            .json(&body)
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) if e.is_timeout() => {
                last_status = 504;
                continue;
            }
            Err(e) => return Err(format!("Gagal menghubungi Gemini Audio API: {}", e.without_url())),
        };

        if res.status().is_success() {
            let data: serde_json::Value = crate::ai::decode_llm_http_body(res).await?;
            if let Some(txt) = crate::ai::extract_gemini_text(&data) {
                raw_text_opt = Some(txt);
                break;
            }
            continue;
        }
        last_status = res.status().as_u16();
        if !matches!(last_status, 404 | 503 | 429) {
            return Err(format!("Gemini Audio API gagal (HTTP {last_status})."));
        }
    }

    let raw_text = raw_text_opt
        .ok_or_else(|| format!("Gemini Audio API gagal (HTTP {last_status})."))?;

    let parsed = crate::ai::parse_llm_json(&raw_text)
        .map_err(|e| format!("JSON transkrip Gemini tidak valid: {e}"))?;

    let transcript = parsed["transcript"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string();

    let mut words = Vec::new();
    if let Some(arr) = parsed["words"].as_array() {
        for item in arr {
            let word = item["word"].as_str().unwrap_or("").trim();
            if word.is_empty() {
                continue;
            }
            let start = item["startMs"].as_u64().unwrap_or(0).min(duration_ms);
            let end = item["endMs"]
                .as_u64()
                .unwrap_or(start + 120)
                .max(start + 30)
                .min(duration_ms);
            words.push(WordTimestamp {
                word: word.to_string(),
                start_ms: start,
                end_ms: end,
            });
        }
    }

    Ok((transcript, words))
}

async fn transcribe_with_openai_whisper(
    api_key: &str,
    audio_bytes: Vec<u8>,
    file_name: &str,
    duration_ms: u64,
) -> Result<(String, Vec<WordTimestamp>), String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())?;

    let file_part = reqwest::multipart::Part::bytes(audio_bytes)
        .file_name(file_name.to_string())
        .mime_str("audio/wav")
        .map_err(|e| e.to_string())?;

    let form = reqwest::multipart::Form::new()
        .part("file", file_part)
        .text("model", "whisper-1")
        .text("language", "id")
        .text("response_format", "verbose_json")
        .text("timestamp_granularities[]", "word");

    let res = client
        .post("https://api.openai.com/v1/audio/transcriptions")
        .bearer_auth(api_key)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Gagal menghubungi OpenAI Whisper API: {e}"))?;

    if !res.status().is_success() {
        let status = res.status().as_u16();
        return Err(format!("OpenAI Whisper gagal (HTTP {status})."));
    }

    let data: serde_json::Value = crate::ai::decode_llm_http_body(res).await?;
    let transcript = data["text"].as_str().unwrap_or("").trim().to_string();

    let mut words = Vec::new();
    if let Some(arr) = data["words"].as_array() {
        for item in arr {
            let word = item["word"].as_str().unwrap_or("").trim();
            if word.is_empty() {
                continue;
            }
            let start = ((item["start"].as_f64().unwrap_or(0.0) * 1000.0).round() as u64)
                .min(duration_ms);
            let end = ((item["end"].as_f64().unwrap_or(0.0) * 1000.0).round() as u64)
                .max(start + 30)
                .min(duration_ms);
            words.push(WordTimestamp {
                word: word.to_string(),
                start_ms: start,
                end_ms: end,
            });
        }
    }

    Ok((transcript, words))
}

/// Synthesize TTS with resilient fallback chain:
/// preferred engine -> secondary configured cloud TTS -> guaranteed Windows Offline TTS.
pub async fn synthesize_tts_with_fallback(
    app: &AppHandle,
    text: &str,
    voice_name: &str,
    tone: &str,
    preferred_engine: &str,
    allow_offline_fallback: bool,
) -> Result<ProcessedAudioResult, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("Teks voiceover kosong. Isi script terlebih dahulu.".to_string());
    }

    let mut engines_to_try: Vec<&str> = Vec::new();
    match preferred_engine {
        "gemini" => {
            engines_to_try.push("gemini");
            if allow_offline_fallback {
                if byok::read_stored_key("openai").is_some() {
                    engines_to_try.push("openai");
                }
                engines_to_try.push("windows_offline");
            }
        }
        "openai" => {
            engines_to_try.push("openai");
            if allow_offline_fallback {
                if byok::read_gemini_voice_key().is_some() {
                    engines_to_try.push("gemini");
                }
                engines_to_try.push("windows_offline");
            }
        }
        "auto" => {
            if byok::read_gemini_voice_key().is_some() {
                engines_to_try.push("gemini");
            }
            if byok::read_stored_key("openai").is_some() {
                engines_to_try.push("openai");
            }
            engines_to_try.push("windows_offline");
        }
        _ => {
            engines_to_try.push("windows_offline");
        }
    }

    let mut last_err = String::from("Gagal membuat suara TTS.");
    for eng in engines_to_try {
        let voice_for_eng = if eng == "openai"
            && !matches!(
                voice_name,
                "nova" | "alloy" | "onyx" | "shimmer" | "echo" | "fable" | "ash" | "coral" | "sage"
            ) {
            "nova"
        } else if eng == "gemini" && voice_name.trim().is_empty() {
            "Kore"
        } else {
            voice_name
        };

        match generate_tts_single_engine(app, trimmed, voice_for_eng, tone, eng).await {
            Ok(mut res) => {
                if eng == "windows_offline" && preferred_engine != "windows_offline" && preferred_engine != "auto" {
                    res.provider_used = format!("{} (fallback otomatis)", res.provider_used);
                }
                return Ok(res);
            }
            Err(e) => {
                last_err = e;
            }
        }
    }

    Err(last_err)
}

#[tauri::command]
pub async fn generate_tts_audio(
    app: AppHandle,
    text: String,
    voice_name: String,
    tone: String,
    engine: String,
) -> Result<ProcessedAudioResult, String> {
    synthesize_tts_with_fallback(&app, &text, &voice_name, &tone, &engine, true).await
}

async fn generate_tts_single_engine(
    app: &AppHandle,
    trimmed: &str,
    voice_name: &str,
    tone: &str,
    engine: &str,
) -> Result<ProcessedAudioResult, String> {
    let cache_dir = audio_cache_dir(app)?;
    let stamp = now_millis();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())?;

    let (audio_path, provider_used): (PathBuf, String) = match engine {
        "gemini" => {
            let key = byok::read_gemini_voice_key().ok_or_else(|| {
                "API Key Google Gemini untuk suara belum diatur. Masukkan di Pengaturan AI (BYOK) → Suara Natural Gemini TTS."
                    .to_string()
            })?;

            let style_annotation = match tone {
                "profesional" => "professional, clear, confident Indonesian presenter",
                "persuasif" => "energetic, persuasive short-form Indonesian creator",
                "lucu" => "expressive, warm, playful Indonesian storyteller",
                _ => "natural, conversational Indonesian content creator",
            };

            let selected_voice = if voice_name.trim().is_empty() {
                "Kore"
            } else {
                voice_name.trim()
            };

            // 1. Primary path: Official Gemini 3.8 TTS Interactions API with structured `speech_metadata`
            //    so style instructions are NEVER spoken aloud as part of the voiceover!
            let interactions_models = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
            let mut wav_bytes_opt: Option<Vec<u8>> = None;
            let mut last_err = String::from("Gemini TTS gagal.");

            for tts_model in interactions_models {
                let inter_payload = json!({
                    "model": tts_model,
                    "input": [{
                        "type": "user_input",
                        "content": [{
                            "type": "text",
                            "text": trimmed,
                            "annotations": [{
                                "type": "speech_metadata",
                                "style": style_annotation
                            }]
                        }]
                    }],
                    "response_format": { "type": "audio" },
                    "generation_config": {
                        "speech_config": [{ "voice": selected_voice }]
                    }
                });
                let res = match client
                    .post("https://generativelanguage.googleapis.com/v1beta/interactions")
                    .header("x-goog-api-key", &key)
                    .json(&inter_payload)
                    .send()
                    .await
                {
                    Ok(r) => r,
                    Err(e) => {
                        last_err = format!("Gagal menghubungi Gemini TTS API: {}", e.without_url());
                        continue;
                    }
                };
                if res.status().is_success() {
                    if let Ok(data) = crate::ai::decode_llm_http_body(res).await {
                        let b64_opt = data["outputs"]
                            .as_array()
                            .and_then(|arr| {
                                arr.iter().rev().find_map(|item| {
                                    if item["type"].as_str() == Some("audio") {
                                        item["data"].as_str()
                                    } else {
                                        None
                                    }
                                })
                            })
                            .or_else(|| {
                                data["steps"].as_array().and_then(|steps| {
                                    steps.iter().rev().find_map(|st| {
                                        st["content"].as_array().and_then(|c| {
                                            c.iter().rev().find_map(|part| {
                                                if part["type"].as_str() == Some("audio") {
                                                    part["data"].as_str()
                                                } else {
                                                    None
                                                }
                                            })
                                        })
                                    })
                                })
                            });
                        if let Some(b64) = b64_opt {
                            if let Ok(raw_bytes) = BASE64.decode(b64) {
                                if raw_bytes.len() > 44 {
                                    wav_bytes_opt = Some(if raw_bytes.starts_with(b"RIFF") {
                                        raw_bytes
                                    } else {
                                        pcm24k_to_wav(&raw_bytes)
                                    });
                                    break;
                                }
                            }
                        }
                    }
                    last_err = format!("Gemini TTS ({tts_model}) tidak mengembalikan data audio.");
                    continue;
                }
                let status = res.status().as_u16();
                let err_body = res.text().await.unwrap_or_default();
                last_err = format!(
                    "Gemini TTS ({tts_model}) gagal (HTTP {status}). Detail: {}",
                    err_body.chars().take(180).collect::<String>()
                );
            }

            // 2. Fallback path: Classic generateContent TTS with PURE verbatim script text ONLY
            //    (NEVER prepend Indonesian prompt text that could be spoken aloud!)
            if wav_bytes_opt.is_none() {
                let payload = json!({
                    "contents": [{
                        "role": "user",
                        "parts": [{ "text": trimmed }]
                    }],
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {
                                    "voiceName": selected_voice
                                }
                            }
                        }
                    }
                });

                let tts_models = [
                    "gemini-2.5-flash-preview-tts",
                    "gemini-3.1-flash-tts-preview",
                ];

                for tts_model in tts_models {
                    let url = format!(
                        "https://generativelanguage.googleapis.com/v1beta/models/{tts_model}:generateContent"
                    );
                    let res = match client
                        .post(url)
                        .header("x-goog-api-key", &key)
                        .json(&payload)
                        .send()
                        .await
                    {
                        Ok(r) => r,
                        Err(e) => {
                            last_err = format!("Gagal menghubungi Gemini TTS API: {}", e.without_url());
                            continue;
                        }
                    };

                    if res.status().is_success() {
                        let data: serde_json::Value = crate::ai::decode_llm_http_body(res).await?;
                        if let Some(b64) = data["candidates"][0]["content"]["parts"][0]["inlineData"]["data"].as_str() {
                            let raw_bytes = BASE64
                                .decode(b64)
                                .map_err(|e| format!("Gagal decode audio PCM dari Gemini: {e}"))?;
                            wav_bytes_opt = Some(if raw_bytes.starts_with(b"RIFF") {
                                raw_bytes
                            } else {
                                pcm24k_to_wav(&raw_bytes)
                            });
                            break;
                        }
                        last_err = format!("Gemini TTS ({tts_model}) tidak mengembalikan data audio.");
                        continue;
                    }

                    let status = res.status().as_u16();
                    let err_body = res.text().await.unwrap_or_default();
                    last_err = format!(
                        "Gemini TTS gagal (HTTP {status}). Detail: {}",
                        err_body.chars().take(180).collect::<String>()
                    );
                    if !matches!(status, 404 | 503 | 429 | 400) {
                        return Err(last_err);
                    }
                }
            }

            let wav_bytes = wav_bytes_opt.ok_or(last_err)?;

            let out_file = cache_dir.join(format!("tts_gemini_{stamp}.wav"));
            tokio::fs::write(&out_file, &wav_bytes)
                .await
                .map_err(|e| format!("Gagal menyimpan file TTS: {e}"))?;

            (out_file, format!("Gemini TTS ({selected_voice})"))
        }
        "openai" => {
            let key = byok::read_stored_key("openai").ok_or_else(|| {
                "API Key OpenAI belum diatur. Buka Pengaturan AI (BYOK) terlebih dahulu.".to_string()
            })?;
            let selected_voice = if voice_name.trim().is_empty() {
                "nova"
            } else {
                voice_name.trim()
            };

            let payload = json!({
                "model": "gpt-4o-mini-tts",
                "voice": selected_voice,
                "input": trimmed,
                "response_format": "mp3"
            });

            let res = client
                .post("https://api.openai.com/v1/audio/speech")
                .bearer_auth(&key)
                .json(&payload)
                .send()
                .await
                .map_err(|e| format!("Gagal menghubungi OpenAI TTS API: {e}"))?;

            if !res.status().is_success() {
                let status = res.status().as_u16();
                return Err(format!("OpenAI TTS gagal (HTTP {status})."));
            }

            let bytes = res.bytes().await.map_err(|e| e.to_string())?;
            let out_file = cache_dir.join(format!("tts_openai_{stamp}.mp3"));
            tokio::fs::write(&out_file, &bytes)
                .await
                .map_err(|e| format!("Gagal menyimpan file OpenAI TTS: {e}"))?;

            (out_file, format!("OpenAI TTS ({selected_voice})"))
        }
        _ => {
            let out_file = cache_dir.join(format!("tts_win_{stamp}.wav"));
            synthesize_windows_offline_wav(trimmed, &out_file).await?;
            (out_file, "Windows Offline TTS".to_string())
        }
    };

    let path_str = audio_path.to_string_lossy().to_string();
    let duration_ms = probe_audio_duration_ms(app, &path_str)
        .await
        .unwrap_or_else(|_| ((trimmed.split_whitespace().count() as u64) * 420).max(3000));

    let mut words = align_words_proportionally(trimmed, duration_ms);
    if engine == "gemini" {
        if let Some(key) = byok::read_gemini_voice_key() {
            if let Ok(bytes) = tokio::fs::read(&audio_path).await {
                if bytes.len() <= 8 * 1024 * 1024 {
                    if let Ok((_, mut aligned)) =
                        transcribe_with_gemini(app, &key, &bytes, "audio/wav", Some(trimmed), duration_ms)
                            .await
                    {
                        if aligned.len() >= (trimmed.split_whitespace().count() / 2).max(1) {
                            // Guard against Gemini timestamp compression/drift (e.g. ending at 20s for a 32s clip!)
                            let last_end = aligned.last().map(|w| w.end_ms).unwrap_or(0);
                            if last_end > 0 && duration_ms > 0 {
                                let ratio = (last_end as f64) / (duration_ms as f64);
                                if !(0.85..=1.05).contains(&ratio) {
                                    let scale = (duration_ms as f64) / (last_end as f64);
                                    for w in &mut aligned {
                                        w.start_ms = ((w.start_ms as f64) * scale).round().min(duration_ms as f64) as u64;
                                        w.end_ms = ((w.end_ms as f64) * scale).round().min(duration_ms as f64) as u64;
                                        if w.end_ms < w.start_ms {
                                            w.end_ms = w.start_ms;
                                        }
                                    }
                                    if let Some(last) = aligned.last_mut() {
                                        last.end_ms = duration_ms;
                                    }
                                }
                            }
                            words = aligned;
                        }
                    }
                }
            }
        }
    }

    Ok(ProcessedAudioResult {
        audio_path: path_str,
        duration_ms,
        transcript: trimmed.to_string(),
        words,
        provider_used,
        silence_trimmed: false,
    })
}

#[tauri::command]
pub async fn process_user_audio(
    app: AppHandle,
    input_path: Option<String>,
    recorded_bytes: Option<Vec<u8>>,
    recorded_ext: Option<String>,
    trim_silence: bool,
    known_script: Option<String>,
) -> Result<ProcessedAudioResult, String> {
    let cache_dir = audio_cache_dir(&app)?;
    let stamp = now_millis();

    let is_temp_recording = recorded_bytes.is_some();
    let raw_source_path: PathBuf = if let Some(bytes) = recorded_bytes {
        let raw_ext = recorded_ext
            .unwrap_or_else(|| "webm".to_string())
            .trim()
            .trim_start_matches('.')
            .to_ascii_lowercase();
        let ext = match raw_ext.as_str() {
            "webm" | "wav" | "ogg" | "mp4" | "m4a" | "mp3" => raw_ext.as_str(),
            _ => "webm",
        };
        let p = cache_dir.join(format!("rec_raw_{stamp}.{ext}"));
        tokio::fs::write(&p, &bytes)
            .await
            .map_err(|e| format!("Gagal menyimpan rekaman mic: {e}"))?;
        p
    } else if let Some(p) = input_path {
        let pb = PathBuf::from(p);
        if !pb.is_file() {
            return Err("File audio sumber tidak ditemukan.".to_string());
        }
        pb
    } else {
        return Err("Tidak ada file audio atau rekaman mic yang diberikan.".to_string());
    };

    let processed_wav = cache_dir.join(format!("voice_sync_{stamp}.wav"));
    let src_str = raw_source_path.to_string_lossy().to_string();
    let dst_str = processed_wav.to_string_lossy().to_string();

    // Normalize audio + optional single-pass Auto Trim Silence (no `areverse` full-RAM buffer!)
    let mut ff_args = vec![
        "-y".to_string(),
        "-protocol_whitelist".to_string(),
        "file,pipe".to_string(),
        "-i".to_string(),
        src_str,
        "-t".to_string(),
        "600".to_string(),
        "-ac".to_string(),
        "1".to_string(),
        "-ar".to_string(),
        "24000".to_string(),
    ];

    if trim_silence {
        ff_args.push("-af".to_string());
        ff_args.push(
            "silenceremove=start_periods=1:start_silence=0.1:start_threshold=-40dB:stop_periods=-1:stop_duration=0.4:stop_threshold=-38dB".to_string(),
        );
    }

    ff_args.push(dst_str.clone());

    let ff_cmd = app
        .shell()
        .sidecar("ffmpeg")
        .map_err(|e| format!("Sidecar ffmpeg tidak tersedia: {e}"))?
        .args(&ff_args);
    let ff_out = tokio::time::timeout(std::time::Duration::from_secs(60), ff_cmd.output())
        .await
        .map_err(|_| {
            if is_temp_recording {
                let _ = std::fs::remove_file(&raw_source_path);
            }
            "Proses normalisasi audio melebihi batas waktu 60 detik.".to_string()
        })?
        .map_err(|e| {
            if is_temp_recording {
                let _ = std::fs::remove_file(&raw_source_path);
            }
            format!("Gagal memproses audio dengan FFmpeg: {e}")
        })?;

    if is_temp_recording {
        let _ = tokio::fs::remove_file(&raw_source_path).await;
    }

    if !ff_out.status.success() {
        let stderr = String::from_utf8_lossy(&ff_out.stderr);
        return Err(format!("FFmpeg gagal memproses audio: {stderr}"));
    }

    let duration_ms = probe_audio_duration_ms(&app, &dst_str).await.unwrap_or(5000);
    let wav_bytes = tokio::fs::read(&processed_wav)
        .await
        .map_err(|e| format!("Gagal membaca audio hasil proses: {e}"))?;

    let mut transcript = known_script.clone().unwrap_or_default();
    let mut words = Vec::new();
    let mut provider_used = "Local Proportional Sync".to_string();

    // Prefer BYOK Gemini Audio or OpenAI Whisper for real word-level timestamps
    let status = byok::get_byok_status(app.clone());
    if status.active_provider == "openai" {
        if let Some(key) = byok::read_stored_key("openai") {
            if let Ok((t, w)) =
                transcribe_with_openai_whisper(&key, wav_bytes.clone(), "voice.wav", duration_ms)
                    .await
            {
                if !t.is_empty() {
                    transcript = t;
                }
                if !w.is_empty() {
                    words = w;
                    provider_used = "OpenAI Whisper Auto-Sync".to_string();
                }
            }
        }
    }

    if words.is_empty() {
        if let Some(key) = byok::read_gemini_voice_key() {
            if wav_bytes.len() <= 10 * 1024 * 1024 {
                if let Ok((t, w)) = transcribe_with_gemini(
                    &app,
                    &key,
                    &wav_bytes,
                    "audio/wav",
                    known_script.as_deref(),
                    duration_ms,
                )
                .await
                {
                    if !t.is_empty() {
                        transcript = t;
                    }
                    if !w.is_empty() {
                        words = w;
                        provider_used = "Gemini Audio Auto-Sync".to_string();
                    }
                }
            }
        }
    }

    if words.is_empty() {
        let fallback_text = if transcript.trim().is_empty() {
            "Rekaman suara sendiri siap disinkronkan di Studio".to_string()
        } else {
            transcript.clone()
        };
        transcript = fallback_text.clone();
        words = align_words_proportionally(&fallback_text, duration_ms);
    }

    Ok(ProcessedAudioResult {
        audio_path: dst_str,
        duration_ms,
        transcript,
        words,
        provider_used,
        silence_trimmed: trim_silence,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessedArollResult {
    pub video_path: String,
    pub audio_path: String,
    pub duration_ms: u64,
    pub original_duration_ms: u64,
    pub trimmed_ms: u64,
    pub jump_cut_count: usize,
    pub transcript: String,
    pub words: Vec<WordTimestamp>,
    pub provider_used: String,
    pub silence_trimmed: bool,
}

/// Parses FFmpeg `silencedetect` stderr output into kept speech intervals `[(start_s, end_s)]`
/// with a tiny breathing pad so jump-cuts sound natural and never clip syllables.
pub(crate) fn parse_silencedetect_intervals(
    stderr: &str,
    total_sec: f64,
    pad_sec: f64,
) -> Vec<(f64, f64)> {
    if !total_sec.is_finite() || total_sec <= 0.3 {
        return vec![(0.0, total_sec.max(0.3))];
    }
    let mut silences: Vec<(f64, f64)> = Vec::new();
    let mut current_start: Option<f64> = None;

    for line in stderr.lines() {
        if let Some(pos) = line.find("silence_start:") {
            let num_str = line[pos + "silence_start:".len()..]
                .split_whitespace()
                .next()
                .unwrap_or("");
            if let Ok(v) = num_str.parse::<f64>() {
                current_start = Some(v.clamp(0.0, total_sec));
            }
        } else if let Some(pos) = line.find("silence_end:") {
            let num_str = line[pos + "silence_end:".len()..]
                .split_whitespace()
                .next()
                .unwrap_or("");
            if let Ok(end_v) = num_str.parse::<f64>() {
                let start_v = current_start.take().unwrap_or(0.0);
                let clamped_end = end_v.clamp(start_v, total_sec);
                if clamped_end - start_v >= 0.35 {
                    silences.push((start_v, clamped_end));
                }
            }
        }
    }
    if let Some(open_start) = current_start {
        if total_sec - open_start >= 0.35 {
            silences.push((open_start, total_sec));
        }
    }

    if silences.is_empty() {
        return vec![(0.0, total_sec)];
    }

    // Invert silence windows into speech intervals with breathing padding
    let mut raw_speech: Vec<(f64, f64)> = Vec::new();
    let mut cursor = 0.0_f64;
    for (s_start, s_end) in silences {
        let keep_end = (s_start + pad_sec).min(total_sec);
        if keep_end - cursor >= 0.18 {
            raw_speech.push((cursor, keep_end));
        }
        cursor = (s_end - pad_sec).max(cursor).min(total_sec);
    }
    if total_sec - cursor >= 0.18 {
        raw_speech.push((cursor, total_sec));
    }

    if raw_speech.is_empty() {
        return vec![(0.0, total_sec)];
    }

    // Merge overlapping/adjacent intervals (<0.12s apart)
    let mut merged: Vec<(f64, f64)> = Vec::new();
    for (st, en) in raw_speech {
        if let Some(last) = merged.last_mut() {
            if st <= last.1 + 0.12 {
                last.1 = last.1.max(en);
                continue;
            }
        }
        merged.push((st, en));
    }
    merged
}

pub(crate) async fn run_aroll_jumpcut_ffmpeg(
    ffmpeg_bin: &std::path::Path,
    input_path: &std::path::Path,
    output_mp4: &std::path::Path,
    intervals: &[(f64, f64)],
) -> Result<(), String> {
    use std::process::Stdio;
    use tokio::process::Command;

    if intervals.is_empty() {
        return Err("Interval speech A-Roll kosong.".to_string());
    }

    let codec_name = crate::hyperframes_export::pick_best_h264_encoder_pub(ffmpeg_bin).await;

    let mut filter_parts = Vec::with_capacity(intervals.len() * 2 + 1);
    let mut concat_inputs = String::new();
    for (idx, (st, en)) in intervals.iter().enumerate() {
        filter_parts.push(format!(
            "[0:v]trim=start={st:.3}:end={en:.3},setpts=PTS-STARTPTS[v{idx}]"
        ));
        filter_parts.push(format!(
            "[0:a]atrim=start={st:.3}:end={en:.3},asetpts=PTS-STARTPTS[a{idx}]"
        ));
        concat_inputs.push_str(&format!("[v{idx}][a{idx}]"));
    }
    let n = intervals.len();
    filter_parts.push(format!("{concat_inputs}concat=n={n}:v=1:a=1[vout][aout]"));
    let filter_complex = filter_parts.join(";");

    let mut cmd = Command::new(ffmpeg_bin);
    cmd.args([
        "-y",
        "-i",
        input_path.to_string_lossy().as_ref(),
        "-filter_complex",
        &filter_complex,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        codec_name,
        "-b:v",
        "7000k",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        output_mp4.to_string_lossy().as_ref(),
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000);

    let out = tokio::time::timeout(std::time::Duration::from_secs(180), cmd.output())
        .await
        .map_err(|_| "Proses auto jump-cut video kamera melebihi batas 3 menit.".to_string())?
        .map_err(|e| format!("Gagal menjalankan FFmpeg auto jump-cut: {e}"))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Auto jump-cut A-Roll gagal: {stderr}"));
    }
    Ok(())
}

/// Extracts voice from a raw talking-head A-Roll camera video, performs frame-accurate
/// lip-synced jump-cut silence removal, and transcribes word-by-word timestamps.
#[tauri::command]
pub async fn process_aroll_video(
    app: AppHandle,
    input_path: String,
    trim_silence: bool,
    known_script: Option<String>,
) -> Result<ProcessedArollResult, String> {
    let src_pb = PathBuf::from(&input_path);
    if !src_pb.is_file() {
        return Err("File video kamera A-Roll tidak ditemukan.".to_string());
    }

    let cache_dir = audio_cache_dir(&app)?;
    let stamp = now_millis();
    let original_duration_ms = probe_audio_duration_ms(&app, &input_path)
        .await
        .unwrap_or(5000);
    let total_sec = (original_duration_ms as f64) / 1000.0;

    let mut final_video_path = input_path.clone();
    let mut jump_cut_count: usize = 0;
    let mut did_trim = false;

    if trim_silence && total_sec >= 2.0 {
        let detect_out = app
            .shell()
            .sidecar("ffmpeg")
            .map_err(|e| format!("Sidecar ffmpeg tidak tersedia: {e}"))?
            .args([
                "-i",
                &input_path,
                "-af",
                "silencedetect=noise=-34dB:d=0.45",
                "-f",
                "null",
                "-",
            ])
            .output()
            .await;

        if let Ok(out) = detect_out {
            let stderr = String::from_utf8_lossy(&out.stderr);
            let intervals = parse_silencedetect_intervals(&stderr, total_sec, 0.08);
            let kept_sec: f64 = intervals.iter().map(|(s, e)| (e - s).max(0.0)).sum();
            let removed_sec = (total_sec - kept_sec).max(0.0);

            if removed_sec >= 0.4 && kept_sec >= 1.0 && intervals.len() <= 80 {
                if let Ok(ffmpeg_bin) = crate::hyperframes_export::resolve_ffmpeg_binary_pub() {
                    let cut_mp4 = cache_dir.join(format!("aroll_jumpcut_{stamp}.mp4"));
                    if run_aroll_jumpcut_ffmpeg(&ffmpeg_bin, &src_pb, &cut_mp4, &intervals)
                        .await
                        .is_ok()
                        && cut_mp4.is_file()
                    {
                        final_video_path = cut_mp4.to_string_lossy().to_string();
                        jump_cut_count = intervals.len().saturating_sub(1).max(1);
                        did_trim = true;
                    }
                }
            }
        }
    }

    // Extract clean WAV + word-level transcription from the jump-cut (or original) A-Roll video
    // Note: pass `trim_silence: false` because video+audio were ALREADY jump-cut together in lip-sync!
    let processed_audio = process_user_audio(
        app,
        Some(final_video_path.clone()),
        None,
        None,
        false,
        known_script,
    )
    .await?;

    let trimmed_ms = original_duration_ms.saturating_sub(processed_audio.duration_ms);

    Ok(ProcessedArollResult {
        video_path: final_video_path,
        audio_path: processed_audio.audio_path,
        duration_ms: processed_audio.duration_ms,
        original_duration_ms,
        trimmed_ms,
        jump_cut_count,
        transcript: processed_audio.transcript,
        words: processed_audio.words,
        provider_used: processed_audio.provider_used,
        silence_trimmed: did_trim,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CutAudioResult {
    pub audio_path: String,
    pub duration_ms: u64,
}

/// Non-destructively removes `[start_ms..end_ms]` from an audio file and writes a clean PCM WAV copy
/// with a tiny 12ms anti-click micro-fade so Undo (Ctrl+Z) can always restore the original audio.
pub(crate) async fn cut_audio_segment_ffmpeg(
    ffmpeg_bin: &std::path::Path,
    input_path: &std::path::Path,
    output_path: &std::path::Path,
    start_ms: u64,
    end_ms: u64,
    total_ms: u64,
) -> Result<u64, String> {
    let total_s = (total_ms as f64 / 1000.0).max(0.2);
    let s = (start_ms as f64 / 1000.0).clamp(0.0, total_s);
    let e = (end_ms as f64 / 1000.0).clamp(s, total_s);
    if e - s < 0.04 {
        return Err("Rentang potongan suara terlalu pendek.".to_string());
    }
    let keep_head = s > 0.03;
    let keep_tail = (total_s - e) > 0.03;
    if !keep_head && !keep_tail {
        return Err("Tidak bisa menghapus seluruh durasi suara.".to_string());
    }

    let filter = match (keep_head, keep_tail) {
        (false, true) => {
            format!("[0:a]atrim=start={e:.3},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.015[aout]")
        }
        (true, false) => {
            let fade_st = (s - 0.015).max(0.0);
            format!(
                "[0:a]atrim=start=0:end={s:.3},asetpts=PTS-STARTPTS,afade=t=out:st={fade_st:.3}:d=0.015[aout]"
            )
        }
        (true, true) => {
            if s >= 0.08 && (total_s - e) >= 0.08 {
                format!(
                    "[0:a]atrim=start=0:end={s:.3},asetpts=PTS-STARTPTS[a1];\
                     [0:a]atrim=start={e:.3},asetpts=PTS-STARTPTS[a2];\
                     [a1][a2]acrossfade=d=0.012:c1=tri:c2=tri[aout]"
                )
            } else {
                format!(
                    "[0:a]atrim=start=0:end={s:.3},asetpts=PTS-STARTPTS[a1];\
                     [0:a]atrim=start={e:.3},asetpts=PTS-STARTPTS[a2];\
                     [a1][a2]concat=n=2:v=0:a=1[aout]"
                )
            }
        }
        (false, false) => unreachable!(),
    };

    let mut cmd = tokio::process::Command::new(ffmpeg_bin);
    cmd.args([
        "-y",
        "-i",
        input_path.to_string_lossy().as_ref(),
        "-filter_complex",
        &filter,
        "-map",
        "[aout]",
        "-c:a",
        "pcm_s16le",
        "-ar",
        "24000",
        "-ac",
        "1",
        output_path.to_string_lossy().as_ref(),
    ])
    .stdin(std::process::Stdio::null())
    .stdout(std::process::Stdio::null())
    .stderr(std::process::Stdio::piped());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000);

    let out = cmd
        .output()
        .await
        .map_err(|err| format!("Gagal memotong audio via FFmpeg: {err}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("FFmpeg gagal memotong segmen audio: {stderr}"));
    }

    let expected_ms = total_ms.saturating_sub(end_ms.saturating_sub(start_ms)).max(200);
    Ok(expected_ms)
}

#[tauri::command]
pub async fn cut_audio_segment(
    app: AppHandle,
    audio_path: String,
    start_ms: u64,
    end_ms: u64,
) -> Result<CutAudioResult, String> {
    let trimmed = audio_path.trim();
    if trimmed.is_empty() {
        return Err("Path audio kosong.".to_string());
    }
    let src = std::path::PathBuf::from(trimmed);
    if !src.is_file() {
        return Err("File suara voiceover tidak ditemukan di disk.".to_string());
    }
    let total_ms = probe_audio_duration_ms(&app, trimmed).await.unwrap_or(end_ms);
    let ffmpeg_bin = crate::hyperframes_export::resolve_ffmpeg_binary_pub()?;
    let cache_dir = audio_cache_dir(&app)?;
    let out_path = cache_dir.join(format!("vo_cut_{}.wav", now_millis()));

    let approx_ms =
        cut_audio_segment_ffmpeg(&ffmpeg_bin, &src, &out_path, start_ms, end_ms, total_ms).await?;
    let out_str = out_path.to_string_lossy().to_string();
    let probed_ms = probe_audio_duration_ms(&app, &out_str)
        .await
        .unwrap_or(approx_ms);

    Ok(CutAudioResult {
        audio_path: out_str,
        duration_ms: probed_ms,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pcm24k_to_wav_header() {
        let pcm = vec![0u8; 4800];
        let wav = pcm24k_to_wav(&pcm);
        assert_eq!(wav.len(), 44 + 4800);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        assert_eq!(&wav[36..40], b"data");
    }

    #[test]
    fn test_align_words_proportionally() {
        let words = align_words_proportionally("Halo dunia, ini Synkcut!", 4000);
        assert_eq!(words.len(), 4);
        assert_eq!(words[0].start_ms, 0);
        assert_eq!(words[3].end_ms, 4000);
        assert!(words[1].start_ms >= words[0].end_ms);
    }

    #[test]
    fn test_parse_silencedetect_intervals_removes_middle_silence() {
        let fake_log = "[silencedetect @ 0x0] silence_start: 1.500\n\
                        [silencedetect @ 0x0] silence_end: 3.000 | silence_duration: 1.500\n";
        let intervals = parse_silencedetect_intervals(fake_log, 5.0, 0.08);
        assert_eq!(intervals.len(), 2);
        assert!((intervals[0].0 - 0.0).abs() < 0.01);
        assert!((intervals[0].1 - 1.58).abs() < 0.02);
        assert!((intervals[1].0 - 2.92).abs() < 0.02);
        assert!((intervals[1].1 - 5.0).abs() < 0.01);
    }

    #[test]
    fn test_aroll_silence_detect_and_jumpcut_real_mp4() {
        let bin_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries");
        let ffmpeg = [
            "ffmpeg-x86_64-pc-windows-msvc.exe",
            "ffmpeg-aarch64-apple-darwin",
            "ffmpeg-x86_64-apple-darwin",
            "ffmpeg",
        ]
        .iter()
        .map(|n| bin_dir.join(n))
        .find(|p| p.is_file());
        let Some(ffmpeg) = ffmpeg else {
            return;
        };
        let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
        rt.block_on(async {
            let codec = crate::hyperframes_export::pick_best_h264_encoder_pub(&ffmpeg).await;
            let tmp = std::env::temp_dir().join(format!("synkcut_aroll_test_{}", now_millis()));
            std::fs::create_dir_all(&tmp).unwrap();
            let raw_mp4 = tmp.join("raw_aroll.mp4");
            let cut_mp4 = tmp.join("cut_aroll.mp4");

            // Create a real 4.5s test camera MP4: 1.4s tone + 1.6s silence + 1.5s tone
            let gen = tokio::process::Command::new(&ffmpeg)
                .args([
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "testsrc=duration=4.5:size=360x640:rate=30",
                    "-f",
                    "lavfi",
                    "-i",
                    "aevalsrc=if(lt(t\\,1.4)+gt(t\\,3.0)\\,0.35*sin(2*PI*440*t)\\,0):s=44100:d=4.5",
                    "-c:v",
                    codec,
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    raw_mp4.to_string_lossy().as_ref(),
                ])
                .output()
                .await
                .expect("generate raw_aroll.mp4");
            assert!(
                gen.status.success(),
                "generate raw_aroll failed: {}",
                String::from_utf8_lossy(&gen.stderr)
            );

            // Detect silence via FFmpeg silencedetect
            let det = tokio::process::Command::new(&ffmpeg)
                .args([
                    "-i",
                    raw_mp4.to_string_lossy().as_ref(),
                    "-af",
                    "silencedetect=noise=-34dB:d=0.45",
                    "-f",
                    "null",
                    "-",
                ])
                .output()
                .await
                .expect("silencedetect");
            let intervals =
                parse_silencedetect_intervals(&String::from_utf8_lossy(&det.stderr), 4.5, 0.08);
            assert_eq!(intervals.len(), 2, "must split into 2 spoken segments");

            // Run lip-synced jump-cut
            run_aroll_jumpcut_ffmpeg(&ffmpeg, &raw_mp4, &cut_mp4, &intervals)
                .await
                .expect("run_aroll_jumpcut_ffmpeg");
            assert!(cut_mp4.is_file());

            // Verify 0 decode errors on jump-cut MP4
            let verify = tokio::process::Command::new(&ffmpeg)
                .args([
                    "-v",
                    "error",
                    "-i",
                    cut_mp4.to_string_lossy().as_ref(),
                    "-f",
                    "null",
                    "-",
                ])
                .output()
                .await
                .expect("verify jumpcut mp4");
            assert!(verify.status.success());
            assert!(
                String::from_utf8_lossy(&verify.stderr).trim().is_empty(),
                "jump-cut MP4 must have 0 decode errors"
            );

            let _ = std::fs::remove_dir_all(&tmp);
        });
    }

    #[test]
    fn test_cut_audio_segment_removes_middle_and_shortens_duration() {
        let bin_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries");
        let ffmpeg = [
            "ffmpeg-x86_64-pc-windows-msvc.exe",
            "ffmpeg-aarch64-apple-darwin",
            "ffmpeg-x86_64-apple-darwin",
            "ffmpeg",
        ]
        .iter()
        .map(|n| bin_dir.join(n))
        .find(|p| p.is_file());
        let Some(ffmpeg) = ffmpeg else {
            return;
        };
        let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
        rt.block_on(async {
            let tmp = std::env::temp_dir().join(format!("synkcut_cut_audio_{}", now_millis()));
            std::fs::create_dir_all(&tmp).unwrap();
            let raw_wav = tmp.join("raw_vo.wav");
            let cut_wav = tmp.join("cut_vo.wav");

            // Create a 4.0s mono 24kHz WAV
            let pcm = vec![0u8; 24_000 * 2 * 4];
            std::fs::write(&raw_wav, pcm24k_to_wav(&pcm)).unwrap();

            // Cut out the middle 1.5s scene [1000ms..2500ms] -> expect ~2.5s WAV
            let approx = cut_audio_segment_ffmpeg(&ffmpeg, &raw_wav, &cut_wav, 1000, 2500, 4000)
                .await
                .expect("cut_audio_segment_ffmpeg");
            assert_eq!(approx, 2500);
            assert!(cut_wav.is_file());
            let bytes = std::fs::metadata(&cut_wav).unwrap().len();
            // 2.5s @ 24kHz 16-bit mono = 120,000 bytes + 44 header (minus ~12ms crossfade ~576 bytes)
            assert!(
                bytes > 110_000 && bytes < 126_000,
                "cut wav byte size should be ~120KB for 2.5s, got {bytes}"
            );

            let _ = std::fs::remove_dir_all(&tmp);
        });
    }
}
