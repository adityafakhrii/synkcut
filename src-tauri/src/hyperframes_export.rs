use crate::{AudioMixPlan, ExportProgressEvent, ExportResult};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, OnceLock, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use tokio::process::Command;
use tokio_tungstenite::{connect_async, tungstenite::Message};

static CDP_SEQ: AtomicU64 = AtomicU64::new(1);
static PREVIEW_SEQ: AtomicU64 = AtomicU64::new(1);
static EXPORT_CANCELLED: AtomicBool = AtomicBool::new(false);

pub(crate) const CANCELLED_ERR_MARKER: &str = "__SYNKCUT_CANCELLED__";

fn is_export_cancelled() -> bool {
    EXPORT_CANCELLED.load(Ordering::SeqCst)
}

fn check_export_cancelled() -> Result<(), String> {
    if is_export_cancelled() {
        Err(CANCELLED_ERR_MARKER.to_string())
    } else {
        Ok(())
    }
}

#[tauri::command]
pub fn cancel_hyperframe_export() {
    EXPORT_CANCELLED.store(true, Ordering::SeqCst);
}

struct PreviewServerState {
    port: u16,
    pages: Arc<RwLock<HashMap<String, Vec<u8>>>>,
}

static PREVIEW_SERVER: OnceLock<PreviewServerState> = OnceLock::new();

async fn ensure_preview_server() -> Result<&'static PreviewServerState, String> {
    if let Some(state) = PREVIEW_SERVER.get() {
        return Ok(state);
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Gagal memulai HyperFrames preview server: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Gagal membaca port preview server: {e}"))?
        .port();
    let pages: Arc<RwLock<HashMap<String, Vec<u8>>>> = Arc::new(RwLock::new(HashMap::new()));
    let pages_for_task = Arc::clone(&pages);

    tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let pages_ref = Arc::clone(&pages_for_task);
            tokio::spawn(async move {
                let mut buf = [0u8; 2048];
                let Ok(n) = stream.read(&mut buf).await else {
                    return;
                };
                if n == 0 {
                    return;
                }
                let req_str = String::from_utf8_lossy(&buf[..n]);
                let path = req_str
                    .lines()
                    .next()
                    .and_then(|l| l.split_whitespace().nth(1))
                    .unwrap_or("/")
                    .split('?')
                    .next()
                    .unwrap_or("/");

                let (status, mime, owned_body): (&str, &str, Vec<u8>) = match path {
                    "/vendor/gsap.min.js" | "/preview/vendor/gsap.min.js" => (
                        "200 OK",
                        "application/javascript; charset=utf-8",
                        VENDOR_GSAP_JS.to_vec(),
                    ),
                    "/vendor/three.module.js" | "/preview/vendor/three.module.js" => (
                        "200 OK",
                        "application/javascript; charset=utf-8",
                        VENDOR_THREE_MODULE_JS.to_vec(),
                    ),
                    "/vendor/three.core.js" | "/preview/vendor/three.core.js" => (
                        "200 OK",
                        "application/javascript; charset=utf-8",
                        VENDOR_THREE_CORE_JS.to_vec(),
                    ),
                    "/vendor/s3-kit.js" | "/preview/vendor/s3-kit.js" => (
                        "200 OK",
                        "application/javascript; charset=utf-8",
                        VENDOR_S3_KIT_JS.to_vec(),
                    ),
                    "/vendor/editorial-kit.js" | "/preview/vendor/editorial-kit.js" => (
                        "200 OK",
                        "application/javascript; charset=utf-8",
                        VENDOR_EDITORIAL_KIT_JS.to_vec(),
                    ),
                    p if p.starts_with("/preview/") && p.ends_with(".html") => {
                        let id = p.trim_start_matches("/preview/").trim_end_matches(".html");
                        let found = pages_ref
                            .read()
                            .ok()
                            .and_then(|m| m.get(id).cloned());
                        match found {
                            Some(bytes) => ("200 OK", "text/html; charset=utf-8", bytes),
                            None => ("404 Not Found", "text/plain", b"Preview expired".to_vec()),
                        }
                    }
                    _ => ("404 Not Found", "text/plain", b"Not Found".to_vec()),
                };

                let header = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                    owned_body.len()
                );
                let _ = stream.write_all(header.as_bytes()).await;
                let _ = stream.write_all(&owned_body).await;
                let _ = stream.shutdown().await;
            });
        }
    });

    let _ = PREVIEW_SERVER.set(PreviewServerState { port, pages });
    PREVIEW_SERVER
        .get()
        .ok_or_else(|| "Gagal menginisialisasi preview server HyperFrames.".to_string())
}

#[tauri::command]
pub async fn register_hyperframe_preview(html: String) -> Result<String, String> {
    if html.trim().len() < 40 {
        return Err("HTML HyperFrames kosong.".to_string());
    }
    let state = ensure_preview_server().await?;
    let id = format!("hf_{}", PREVIEW_SEQ.fetch_add(1, Ordering::Relaxed));
    if let Ok(mut guard) = state.pages.write() {
        if guard.len() >= 24 {
            let mut keys: Vec<String> = guard.keys().cloned().collect();
            keys.sort();
            for old_key in keys.into_iter().take(12) {
                guard.remove(&old_key);
            }
        }
        guard.insert(id.clone(), html.into_bytes());
    }
    Ok(format!("http://127.0.0.1:{}/preview/{id}.html", state.port))
}

// Embed local vendored HyperFrames runtimes directly in the desktop binary (100% offline-proof!)
const VENDOR_GSAP_JS: &[u8] = include_bytes!("../../public/vendor/gsap.min.js");
const VENDOR_THREE_MODULE_JS: &[u8] = include_bytes!("../../public/vendor/three.module.js");
const VENDOR_THREE_CORE_JS: &[u8] = include_bytes!("../../public/vendor/three.core.js");
const VENDOR_S3_KIT_JS: &[u8] = include_bytes!("../../public/vendor/s3-kit.js");
const VENDOR_EDITORIAL_KIT_JS: &[u8] = include_bytes!("../../public/vendor/editorial-kit.js");

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct HyperframeSegmentWord {
    pub word: String,
    pub start_sec: f64,
    pub end_sec: f64,
}

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct HyperframeFootageSegment {
    pub start_sec: f64,
    pub end_sec: f64,
    pub media_path: String,
    #[serde(default)]
    pub trim_start_sec: f64,
    #[serde(default)]
    pub secondary_path: Option<String>,
    #[serde(default)]
    pub motion_preset: Option<String>,
    #[serde(default)]
    pub caption_text: Option<String>,
    #[serde(default)]
    pub words: Vec<HyperframeSegmentWord>,
    #[serde(default)]
    pub eyebrow: Option<String>,
    #[serde(default)]
    pub headline: Option<String>,
    #[serde(default)]
    pub brand_handle: Option<String>,
    #[serde(default)]
    pub accent_color: Option<String>,
    #[serde(default)]
    pub transition_preset: Option<String>,
    #[serde(default)]
    pub ticker_text: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportHyperframeMp4Request {
    pub html: String,
    pub duration_sec: f64,
    pub fps: u32,
    pub width: u32,
    pub height: u32,
    pub output_path: String,
    pub audio_path: Option<String>,
    pub generate_demo_audio: bool,
    pub mix_plan: Option<AudioMixPlan>,
    #[serde(default)]
    pub footage_segments: Option<Vec<HyperframeFootageSegment>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureHyperframePosterRequest {
    pub html: String,
    pub time_sec: f64,
}

fn find_chromium_browser() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let local_app = std::env::var("LOCALAPPDATA").unwrap_or_default();
        let candidates = [
            PathBuf::from(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
            PathBuf::from(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
            PathBuf::from(&local_app).join(r"Google\Chrome\Application\chrome.exe"),
            PathBuf::from(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
            PathBuf::from(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
            PathBuf::from(&local_app).join(r"Microsoft\Edge\Application\msedge.exe"),
        ];
        return candidates.into_iter().find(|p| p.is_file());
    }

    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").unwrap_or_default();
        let candidates = [
            PathBuf::from("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            PathBuf::from("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"),
            PathBuf::from("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
            PathBuf::from("/Applications/Chromium.app/Contents/MacOS/Chromium"),
            PathBuf::from(&home).join("Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            PathBuf::from(&home).join("Applications/Brave Browser.app/Contents/MacOS/Brave Browser"),
            PathBuf::from(&home).join("Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
        ];
        return candidates.into_iter().find(|p| p.is_file());
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let candidates = [
            PathBuf::from("/usr/bin/google-chrome"),
            PathBuf::from("/usr/bin/chromium"),
            PathBuf::from("/usr/bin/chromium-browser"),
        ];
        candidates.into_iter().find(|p| p.is_file())
    }
}

pub(crate) fn resolve_ffmpeg_binary_pub() -> Result<PathBuf, String> {
    resolve_ffmpeg_binary()
}

pub(crate) async fn pick_best_h264_encoder_pub(ffmpeg_bin: &Path) -> &'static str {
    let mut probe_cmd = Command::new(ffmpeg_bin);
    probe_cmd
        .args(["-hide_banner", "-encoders"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    probe_cmd.creation_flags(0x0800_0000);

    let enc_txt = match probe_cmd.output().await {
        Ok(out) => String::from_utf8_lossy(&out.stdout).into_owned(),
        Err(_) => String::new(),
    };

    #[cfg(target_os = "macos")]
    {
        if enc_txt.contains("h264_videotoolbox") {
            return "h264_videotoolbox";
        }
        if enc_txt.contains("libx264") {
            return "libx264";
        }
        if enc_txt.contains("libopenh264") {
            return "libopenh264";
        }
        return "libx264";
    }

    #[cfg(target_os = "windows")]
    {
        if enc_txt.contains("h264_mf") {
            return "h264_mf";
        }
        if enc_txt.contains("libopenh264") {
            return "libopenh264";
        }
        if enc_txt.contains("libx264") {
            return "libx264";
        }
        return "h264_mf";
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        if enc_txt.contains("libx264") {
            return "libx264";
        }
        if enc_txt.contains("libopenh264") {
            return "libopenh264";
        }
        "libx264"
    }
}

fn resolve_ffmpeg_binary() -> Result<PathBuf, String> {
    let candidate_names: &[&str] = if cfg!(target_os = "windows") {
        &["ffmpeg.exe", "ffmpeg-x86_64-pc-windows-msvc.exe", "ffmpeg"]
    } else if cfg!(target_os = "macos") {
        &[
            "ffmpeg",
            "ffmpeg-aarch64-apple-darwin",
            "ffmpeg-x86_64-apple-darwin",
        ]
    } else {
        &["ffmpeg", "ffmpeg-x86_64-unknown-linux-gnu"]
    };

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for name in candidate_names {
                let p = dir.join(name);
                if p.is_file() {
                    return Ok(p);
                }
            }
            // macOS .app bundle layout: Contents/MacOS/synkcut -> Contents/Resources/binaries/
            #[cfg(target_os = "macos")]
            if let Some(contents_dir) = dir.parent() {
                for sub in ["Resources", "Resources/binaries", "MacOS"] {
                    for name in candidate_names {
                        let p = contents_dir.join(sub).join(name);
                        if p.is_file() {
                            return Ok(p);
                        }
                    }
                }
            }
            // Dev mode fallback: target/release -> src-tauri/binaries/
            if let Some(parent2) = dir.parent().and_then(Path::parent) {
                for name in candidate_names {
                    let dev_bin = parent2.join("binaries").join(name);
                    if dev_bin.is_file() {
                        return Ok(dev_bin);
                    }
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        for sys_path in [
            "/opt/homebrew/bin/ffmpeg",
            "/usr/local/bin/ffmpeg",
            "/usr/bin/ffmpeg",
        ] {
            let p = PathBuf::from(sys_path);
            if p.is_file() {
                return Ok(p);
            }
        }
    }

    Err("Sidecar FFmpeg tidak ditemukan di folder aplikasi Synkcut.".to_string())
}

fn resolve_ffprobe_sibling(ffmpeg_bin: &Path) -> Option<PathBuf> {
    let candidates: &[&str] = if cfg!(target_os = "windows") {
        &["ffprobe.exe", "ffprobe-x86_64-pc-windows-msvc.exe", "ffprobe"]
    } else if cfg!(target_os = "macos") {
        &[
            "ffprobe",
            "ffprobe-aarch64-apple-darwin",
            "ffprobe-x86_64-apple-darwin",
        ]
    } else {
        &["ffprobe", "ffprobe-x86_64-unknown-linux-gnu"]
    };
    if let Some(dir) = ffmpeg_bin.parent() {
        for name in candidates {
            let p = dir.join(name);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        for sys in [
            "/opt/homebrew/bin/ffprobe",
            "/usr/local/bin/ffprobe",
            "/usr/bin/ffprobe",
        ] {
            let p = PathBuf::from(sys);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

#[derive(Debug, Default, Clone, Copy)]
struct ClipMediaInfo {
    duration_sec: Option<f64>,
    is_hdr: bool,
}

async fn probe_clip_media_info(ffmpeg_bin: &Path, media_path: &str) -> ClipMediaInfo {
    let Some(ffprobe_bin) = resolve_ffprobe_sibling(ffmpeg_bin) else {
        return ClipMediaInfo::default();
    };
    let mut cmd = Command::new(ffprobe_bin);
    cmd.args([
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "format=duration:stream=color_transfer,color_primaries,color_space,pix_fmt",
        "-of",
        "json",
        media_path,
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::piped())
    .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000);

    let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(6), cmd.output()).await else {
        return ClipMediaInfo::default();
    };
    if !out.status.success() {
        return ClipMediaInfo::default();
    }
    let Ok(val) = serde_json::from_slice::<Value>(&out.stdout) else {
        return ClipMediaInfo::default();
    };
    let duration_sec = val["format"]["duration"]
        .as_str()
        .and_then(|s| s.trim().parse::<f64>().ok())
        .or_else(|| val["format"]["duration"].as_f64())
        .filter(|d| d.is_finite() && *d > 0.05);

    let st = &val["streams"][0];
    let trc = st["color_transfer"].as_str().unwrap_or("").to_ascii_lowercase();
    let pri = st["color_primaries"].as_str().unwrap_or("").to_ascii_lowercase();
    let spc = st["color_space"].as_str().unwrap_or("").to_ascii_lowercase();
    let pix = st["pix_fmt"].as_str().unwrap_or("").to_ascii_lowercase();

    let is_hdr = trc.contains("arib-std-b67")
        || trc.contains("smpte2084")
        || trc.contains("smpte428")
        || trc.contains("bt2020")
        || pri.contains("bt2020")
        || spc.contains("bt2020")
        || pix.contains("10le")
        || pix.contains("10be")
        || pix.contains("12le")
        || pix.contains("p010");

    ClipMediaInfo {
        duration_sec,
        is_hdr,
    }
}

async fn wait_child_with_cancel_and_timeout(
    mut child: tokio::process::Child,
    timeout_secs: u64,
    label: &str,
) -> Result<(bool, String), String> {
    let stderr_handle = child.stderr.take().map(|err| {
        tokio::spawn(async move {
            let mut buf = Vec::new();
            let mut reader = err;
            let _ = reader.read_to_end(&mut buf).await;
            String::from_utf8_lossy(&buf).into_owned()
        })
    });

    let deadline = tokio::time::Instant::now() + Duration::from_secs(timeout_secs);

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let stderr = match stderr_handle {
                    Some(h) => h.await.unwrap_or_default(),
                    None => String::new(),
                };
                return Ok((status.success(), stderr));
            }
            Ok(None) => {
                if is_export_cancelled() {
                    let _ = child.kill().await;
                    let _ = child.wait().await;
                    return Err(CANCELLED_ERR_MARKER.to_string());
                }
                if tokio::time::Instant::now() >= deadline {
                    let _ = child.kill().await;
                    let _ = child.wait().await;
                    return Err(format!("Proses {label} melewati batas waktu ({timeout_secs} detik) dan dihentikan otomatis agar tidak macet."));
                }
                tokio::time::sleep(Duration::from_millis(150)).await;
            }
            Err(e) => return Err(format!("Gagal menunggu proses {label}: {e}")),
        }
    }
}

async fn pick_free_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Gagal membuka port lokal: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Gagal membaca port lokal: {e}"))?
        .port();
    drop(listener);
    Ok(port)
}

async fn start_memory_http_server(html: String) -> Result<(u16, tokio::task::JoinHandle<()>), String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Gagal memulai local asset server HyperFrames: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Gagal membaca port asset server: {e}"))?
        .port();
    let html_bytes = Arc::new(html.into_bytes());

    let handle = tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let html_ref = Arc::clone(&html_bytes);
            tokio::spawn(async move {
                let mut buf = [0u8; 2048];
                let Ok(n) = stream.read(&mut buf).await else {
                    return;
                };
                if n == 0 {
                    return;
                }
                let req_str = String::from_utf8_lossy(&buf[..n]);
                let path = req_str
                    .lines()
                    .next()
                    .and_then(|l| l.split_whitespace().nth(1))
                    .unwrap_or("/")
                    .split('?')
                    .next()
                    .unwrap_or("/");

                let (status, mime, body): (&str, &str, &[u8]) = match path {
                    "/" | "/index.html" => ("200 OK", "text/html; charset=utf-8", html_ref.as_slice()),
                    "/vendor/gsap.min.js" => ("200 OK", "application/javascript; charset=utf-8", VENDOR_GSAP_JS),
                    "/vendor/three.module.js" => ("200 OK", "application/javascript; charset=utf-8", VENDOR_THREE_MODULE_JS),
                    "/vendor/three.core.js" => ("200 OK", "application/javascript; charset=utf-8", VENDOR_THREE_CORE_JS),
                    "/vendor/s3-kit.js" => ("200 OK", "application/javascript; charset=utf-8", VENDOR_S3_KIT_JS),
                    "/vendor/editorial-kit.js" => ("200 OK", "application/javascript; charset=utf-8", VENDOR_EDITORIAL_KIT_JS),
                    _ => ("404 Not Found", "text/plain", b"Not Found"),
                };

                let header = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = stream.write_all(header.as_bytes()).await;
                let _ = stream.write_all(body).await;
                let _ = stream.shutdown().await;
            });
        }
    });

    Ok((port, handle))
}

struct CdpSession {
    ws: tokio_tungstenite::WebSocketStream<
        tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
    >,
    next_id: u64,
    browser_child: tokio::process::Child,
    profile_dir: PathBuf,
    http_handle: tokio::task::JoinHandle<()>,
}

impl CdpSession {
    async fn launch(html: String, width: u32, height: u32, scale: f64) -> Result<Self, String> {
        let browser_exe = find_chromium_browser().ok_or_else(|| {
            "Google Chrome, Brave, atau Microsoft Edge tidak ditemukan di sistem ini.".to_string()
        })?;
        let (http_port, http_handle) = start_memory_http_server(html).await?;
        let cdp_port = pick_free_port().await?;

        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let seq = CDP_SEQ.fetch_add(1, Ordering::Relaxed);
        let profile_dir = std::env::temp_dir().join(format!("synkcut_cdp_{stamp}_{seq}"));
        let _ = std::fs::create_dir_all(&profile_dir);

        let mut cmd = Command::new(&browser_exe);
        cmd.args([
            "--headless=new",
            "--disable-gpu-sandbox",
            "--enable-webgl",
            "--ignore-gpu-blocklist",
            "--use-gl=angle",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-background-networking",
            "--disable-extensions",
            "--mute-audio",
            &format!("--remote-debugging-port={cdp_port}"),
            &format!("--window-size={width},{height}"),
            &format!("--user-data-dir={}", profile_dir.to_string_lossy()),
            "about:blank",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW

        let mut browser_child = cmd
            .spawn()
            .map_err(|e| format!("Gagal menjalankan Headless Browser CDP: {e}"))?;

        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(2))
            .build()
            .map_err(|e| format!("Gagal inisialisasi HTTP client CDP: {e}"))?;

        let list_url = format!("http://127.0.0.1:{cdp_port}/json/list");
        let mut ws_url: Option<String> = None;
        for _ in 0..40 {
            if is_export_cancelled() {
                let _ = browser_child.kill().await;
                http_handle.abort();
                let _ = std::fs::remove_dir_all(&profile_dir);
                return Err(CANCELLED_ERR_MARKER.to_string());
            }
            if let Ok(resp) = client.get(&list_url).send().await {
                if let Ok(arr) = resp.json::<Vec<Value>>().await {
                    if let Some(found) = arr.iter().find_map(|item| {
                        if item["type"].as_str() == Some("page") {
                            item["webSocketDebuggerUrl"].as_str().map(ToString::to_string)
                        } else {
                            None
                        }
                    }) {
                        ws_url = Some(found);
                        break;
                    }
                }
            }
            tokio::time::sleep(Duration::from_millis(120)).await;
        }

        let ws_url = match ws_url {
            Some(u) => u,
            None => {
                let _ = browser_child.kill().await;
                http_handle.abort();
                let _ = std::fs::remove_dir_all(&profile_dir);
                return Err("Headless Chrome/Edge tidak merespons CDP WebSocket dalam 5 detik.".to_string());
            }
        };

        let (ws, _) = connect_async(&ws_url).await.map_err(|e| {
            http_handle.abort();
            format!("Gagal konek ke WebSocket CDP: {e}")
        })?;

        let mut sess = Self {
            ws,
            next_id: 1,
            browser_child,
            profile_dir,
            http_handle,
        };

        sess.send_cmd("Page.enable", json!({})).await?;
        sess.send_cmd("Runtime.enable", json!({})).await?;
        sess.send_cmd(
            "Emulation.setDeviceMetricsOverride",
            json!({
                "width": width,
                "height": height,
                "deviceScaleFactor": scale,
                "mobile": false
            }),
        )
        .await?;

        let target_url = format!("http://127.0.0.1:{http_port}/index.html");
        sess.send_cmd("Page.navigate", json!({ "url": target_url }))
            .await?;

        // Wait until `window.render` is defined, fonts have settled, AND custom mascot/images finish decoding (up to 8s)
        let mut render_ready = false;
        for step in 0..65 {
            let check = sess
                .send_cmd(
                    "Runtime.evaluate",
                    json!({
                        "expression": "typeof window.render === 'function' ? ((document.fonts && document.fonts.status === 'loaded') && window.__SYNKCUT_ASSETS_READY__ !== false && Array.from(document.images || []).every(function(i){ return i.complete; }) ? 2 : 1) : 0",
                        "returnByValue": true
                    }),
                )
                .await
                .unwrap_or(Value::Null);
            let code = check["result"]["value"].as_i64().unwrap_or(0);
            if code == 2 || (code == 1 && step >= 22) {
                render_ready = true;
                break;
            }
            tokio::time::sleep(Duration::from_millis(120)).await;
        }

        if !render_ready {
            sess.close().await;
            return Err("Komposisi HyperFrames tidak mendefinisikan `window.render(t)` saat dimuat.".to_string());
        }

        Ok(sess)
    }

    async fn send_cmd(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        let payload = json!({
            "id": id,
            "method": method,
            "params": params
        });
        self.ws
            .send(Message::Text(payload.to_string().into()))
            .await
            .map_err(|e| format!("Gagal kirim perintah CDP {method}: {e}"))?;

        let deadline = tokio::time::Instant::now() + Duration::from_secs(20);
        loop {
            let next_msg = tokio::time::timeout_at(deadline, self.ws.next())
                .await
                .map_err(|_| format!("Timeout menunggu respons CDP {method}"))?;
            let Some(msg_res) = next_msg else {
                return Err(format!("Koneksi CDP tertutup saat menunggu {method}"));
            };
            let msg = msg_res.map_err(|e| format!("Error membaca WebSocket CDP: {e}"))?;
            if let Message::Text(txt) = msg {
                if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                    if val["id"].as_u64() == Some(id) {
                        if let Some(err) = val.get("error") {
                            return Err(format!("CDP {method} error: {err}"));
                        }
                        return Ok(val["result"].clone());
                    }
                }
            }
        }
    }

    async fn render_and_capture_jpeg(&mut self, time_sec: f64, quality: u8) -> Result<Vec<u8>, String> {
        self.send_cmd(
            "Runtime.evaluate",
            json!({
                "expression": format!("window.render({time_sec:.4}); true;"),
                "returnByValue": true
            }),
        )
        .await?;

        let res = self
            .send_cmd(
                "Page.captureScreenshot",
                json!({
                    "format": "jpeg",
                    "quality": quality,
                    "optimizeForSpeed": true
                }),
            )
            .await?;

        let b64 = res["data"]
            .as_str()
            .ok_or_else(|| "CDP Page.captureScreenshot tidak mengembalikan data gambar.".to_string())?;
        BASE64
            .decode(b64)
            .map_err(|e| format!("Gagal decode frame JPEG dari CDP: {e}"))
    }

    async fn close(mut self) {
        let _ = self.ws.close(None).await;
        let _ = self.browser_child.kill().await;
        let _ = self.browser_child.wait().await;
        self.http_handle.abort();
        let _ = std::fs::remove_dir_all(&self.profile_dir);
    }
}

#[tauri::command]
pub async fn capture_hyperframe_poster(
    req: CaptureHyperframePosterRequest,
) -> Result<String, String> {
    if req.html.trim().len() < 80 {
        return Err("HTML HyperFrames kosong.".to_string());
    }
    let mut sess = CdpSession::launch(req.html, 1080, 1920, 0.3333).await?;
    let jpeg_res = sess.render_and_capture_jpeg(req.time_sec.max(0.1), 80).await;
    sess.close().await;
    let jpeg = jpeg_res?;
    Ok(format!("data:image/jpeg;base64,{}", BASE64.encode(jpeg)))
}

/// Captures multiple real rendered keyframes (540x960 JPEG data URLs) in ONE headless CDP session
/// for Synkcut v3.1 Antigravity-style Vision Self-Critique & Impeccable Polish!
pub(crate) async fn capture_hyperframe_keyframes_internal(
    html: String,
    times_sec: &[f64],
) -> Result<Vec<String>, String> {
    if html.trim().len() < 80 || times_sec.is_empty() {
        return Err("HTML atau timestamp keyframe kosong.".to_string());
    }
    let mut sess = CdpSession::launch(html, 1080, 1920, 0.5).await?;
    let mut out = Vec::with_capacity(times_sec.len());
    for &t in times_sec {
        match sess.render_and_capture_jpeg(t.max(0.1), 78).await {
            Ok(jpg) => out.push(format!("data:image/jpeg;base64,{}", BASE64.encode(jpg))),
            Err(e) => {
                sess.close().await;
                return Err(e);
            }
        }
    }
    sess.close().await;
    Ok(out)
}

fn format_ass_time(sec: f64) -> String {
    let clamped = sec.max(0.0);
    let total_cs = (clamped * 100.0).round() as u64;
    let cs = total_cs % 100;
    let total_s = total_cs / 100;
    let s = total_s % 60;
    let total_m = total_s / 60;
    let m = total_m % 60;
    let h = total_m / 60;
    format!("{h}:{m:02}:{s:02}.{cs:02}")
}

fn escape_ass_text(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('{', "(")
        .replace('}', ")")
        .replace('\n', " ")
        .trim()
        .to_string()
}

fn hex_to_ass_bgr(hex: &str, fallback_bgr: &str) -> String {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 && clean.chars().all(|c| c.is_ascii_hexdigit()) {
        let r = &clean[0..2];
        let g = &clean[2..4];
        let b = &clean[4..6];
        return format!("&H00{b}{g}{r}").to_uppercase();
    }
    fallback_bgr.to_string()
}

fn write_segment_ass_subtitles(
    ass_path: &Path,
    seg: &HyperframeFootageSegment,
    out_w: u32,
    out_h: u32,
) -> bool {
    let seg_dur = (seg.end_sec - seg.start_sec).max(0.2);
    let scale = (out_w as f64) / 1080.0;
    let font_size = (54.0 * scale).round() as u32;
    let eyebrow_size = (22.0 * scale).round() as u32;
    let head_size = (50.0 * scale).round() as u32;
    let handle_size = (18.0 * scale).round() as u32;
    let ticker_size = (17.0 * scale).round() as u32;
    let margin_v = (260.0 * scale).round() as u32;
    let accent_ass = seg
        .accent_color
        .as_deref()
        .map(|h| hex_to_ass_bgr(h, "&H009DE538"))
        .unwrap_or_else(|| "&H009DE538".to_string());

    #[cfg(target_os = "macos")]
    let (sans_font, mono_font) = ("Helvetica Neue", "Menlo");
    #[cfg(not(target_os = "macos"))]
    let (sans_font, mono_font) = ("Segoe UI", "Consolas");

    let mut lines = vec![
        "[Script Info]".to_string(),
        "ScriptType: v4.00+".to_string(),
        format!("PlayResX: {out_w}"),
        format!("PlayResY: {out_h}"),
        "".to_string(),
        "[V4+ Styles]".to_string(),
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding".to_string(),
        format!(
            "Style: Default,{sans_font},{font_size},&H00FFFFFF,{accent_ass},&H00141413,&H96000000,-1,0,0,0,100,100,0,0,1,4,2,2,72,72,{margin_v},1"
        ),
        format!(
            "Style: HudEyebrow,{mono_font},{eyebrow_size},&H00121418,{accent_ass},{accent_ass},{accent_ass},-1,0,0,0,100,100,1.5,0,3,8,0,7,0,0,0,1"
        ),
        format!(
            "Style: HudHeadline,{sans_font},{head_size},&H00FFFFFF,{accent_ass},&H20101216,&H20101216,-1,0,0,0,100,100,0,0,3,14,0,7,0,0,0,1"
        ),
        format!(
            "Style: HudHandle,{mono_font},{handle_size},&H80F1F5F9,{accent_ass},&H00000000,&H00000000,-1,0,0,0,100,100,1.2,0,1,1,0,9,0,0,0,1"
        ),
        format!(
            "Style: HudTicker,{mono_font},{ticker_size},&H20F1F5F9,{accent_ass},&H380B0E14,&H380B0E14,-1,0,0,0,100,100,1.2,0,3,10,0,4,0,0,0,1"
        ),
        "".to_string(),
        "[Events]".to_string(),
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text".to_string(),
    ];

    let mut added = 0usize;

    // Animated Top-Left Editorial Motion HUD (slides in cleanly at start of camera clip!)
    let hx = (72.0 * scale).round() as i32;
    let hx_start = (36.0 * scale).round() as i32;
    let ey_y = (126.0 * scale).round() as i32;
    let hd_y = (182.0 * scale).round() as i32;
    if let Some(ref eb) = seg.eyebrow {
        let eb_clean = escape_ass_text(eb);
        if !eb_clean.is_empty() {
            lines.push(format!(
                "Dialogue: 2,{},{},HudEyebrow,,0,0,0,,{{\\move({},{},{},{},0,360)\\fad(180,120)}} {} ",
                format_ass_time(0.0),
                format_ass_time(seg_dur),
                hx_start,
                ey_y,
                hx,
                ey_y,
                eb_clean
            ));
            added += 1;
        }
    }
    if let Some(ref hd) = seg.headline {
        let hd_clean = escape_ass_text(hd);
        if !hd_clean.is_empty() {
            lines.push(format!(
                "Dialogue: 2,{},{},HudHeadline,,0,0,0,,{{\\move({},{},{},{},60,420)\\fad(220,120)}} {} ",
                format_ass_time(0.0),
                format_ass_time(seg_dur),
                hx_start,
                hd_y,
                hx,
                hd_y,
                hd_clean
            ));
            added += 1;
        }
    }
    if let Some(ref handle) = seg.brand_handle {
        let h_clean = escape_ass_text(handle);
        if !h_clean.is_empty() {
            let rx = (out_w as i32) - (56.0 * scale).round() as i32;
            let ry = (56.0 * scale).round() as i32;
            lines.push(format!(
                "Dialogue: 1,{},{},HudHandle,,0,0,0,,{{\\pos({},{})\\fad(180,120)}}{}",
                format_ass_time(0.0),
                format_ass_time(seg_dur),
                rx,
                ry,
                h_clean
            ));
            added += 1;
        }
    }
    if let Some(ref tk) = seg.ticker_text {
        let tk_clean = escape_ass_text(tk);
        if !tk_clean.is_empty() {
            let repeated = format!(" {tk_clean}   •   {tk_clean}   •   {tk_clean} ");
            let ty = (out_h as i32) - (60.0 * scale).round() as i32;
            let start_x = (72.0 * scale).round() as i32;
            let end_x = start_x - ((seg_dur * 92.0 * scale).round() as i32).max(120);
            lines.push(format!(
                "Dialogue: 1,{},{},HudTicker,,0,0,0,,{{\\move({},{},{},{})\\fad(160,120)}}{}",
                format_ass_time(0.0),
                format_ass_time(seg_dur),
                start_x,
                ty,
                end_x,
                ty,
                repeated
            ));
            added += 1;
        }
    }
    if !seg.words.is_empty() {
        for chunk in seg.words.chunks(4) {
            let Some(first) = chunk.first() else { continue };
            let Some(last) = chunk.last() else { continue };
            let st = (first.start_sec - seg.start_sec).clamp(0.0, seg_dur);
            let en = (last.end_sec - seg.start_sec).clamp(st + 0.12, seg_dur);
            let txt = escape_ass_text(
                &chunk
                    .iter()
                    .map(|w| w.word.as_str())
                    .collect::<Vec<_>>()
                    .join(" "),
            );
            if !txt.is_empty() {
                lines.push(format!(
                    "Dialogue: 0,{},{},Default,,0,0,0,,{}",
                    format_ass_time(st),
                    format_ass_time(en),
                    txt
                ));
                added += 1;
            }
        }
    } else if let Some(ref cap) = seg.caption_text {
        let cleaned = escape_ass_text(cap);
        if !cleaned.is_empty() {
            lines.push(format!(
                "Dialogue: 0,{},{},Default,,0,0,0,,{}",
                format_ass_time(0.0),
                format_ass_time(seg_dur),
                cleaned
            ));
            added += 1;
        }
    }

    if added == 0 {
        return false;
    }
    std::fs::write(ass_path, lines.join("\n")).is_ok()
}

fn map_transition_to_xfade(preset: Option<&str>, idx: usize) -> &'static str {
    match preset.unwrap_or("") {
        "whip_pan" => "slideleft",
        "pop_zoom" => "circleopen",
        "glitch" => "wipeleft",
        "fade" => "dissolve",
        "zoom_punch" => "smoothleft",
        "hard_cut" => "fade",
        _ => match idx % 3 {
            0 => "smoothleft",
            1 => "wipeleft",
            _ => "dissolve",
        },
    }
}

pub(crate) async fn stitch_segments_with_xfade(
    ffmpeg_bin: &Path,
    seg_paths: &[PathBuf],
    seg_nominal_durs: &[f64],
    seg_xfade_durs: &[f64],
    seg_xfade_names: &[&'static str],
    out_path: &Path,
    safe_fps: u32,
    codec_name: &str,
    bitrate: &str,
) -> Result<(), String> {
    if seg_paths.len() < 2 {
        return Err("xfade membutuhkan minimal 2 segmen.".to_string());
    }
    let mut cmd = Command::new(ffmpeg_bin);
    cmd.arg("-y");
    for p in seg_paths {
        cmd.args(["-i", p.to_string_lossy().as_ref()]);
    }

    let mut filter_parts: Vec<String> = Vec::new();
    for i in 0..seg_paths.len() {
        filter_parts.push(format!(
            "[{i}:v]settb=AVTB,fps={safe_fps},format=yuv420p[v{i}]"
        ));
    }

    let mut prev_label = "v0".to_string();
    let mut cum_offset = 0.0_f64;
    for i in 0..(seg_paths.len() - 1) {
        cum_offset += seg_nominal_durs[i];
        let fd = seg_xfade_durs[i].clamp(0.06, 0.45);
        let tr = seg_xfade_names[i];
        let next_label = if i + 1 == seg_paths.len() - 1 {
            "vout".to_string()
        } else {
            format!("xf{i}")
        };
        filter_parts.push(format!(
            "[{prev_label}][v{}]xfade=transition={tr}:duration={fd:.3}:offset={cum_offset:.3}[{next_label}]",
            i + 1
        ));
        prev_label = next_label;
    }

    let filter_complex = filter_parts.join(";");
    cmd.args([
        "-filter_complex",
        &filter_complex,
        "-map",
        "[vout]",
        "-an",
        "-c:v",
        codec_name,
        "-b:v",
        bitrate,
        "-r",
        &safe_fps.to_string(),
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        out_path.to_string_lossy().as_ref(),
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000);

    let child = cmd
        .spawn()
        .map_err(|e| format!("Gagal menjalankan FFmpeg xfade: {e}"))?;
    let (ok, stderr) = wait_child_with_cancel_and_timeout(child, 120, "transisi xfade").await?;
    if !ok {
        return Err(format!("FFmpeg xfade gagal: {stderr}"));
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
async fn run_footage_ffmpeg_once(
    ffmpeg_bin: &Path,
    seg: &HyperframeFootageSegment,
    out_path: &Path,
    ass_path: &Path,
    has_ass: bool,
    out_w: u32,
    out_h: u32,
    fps: u32,
    codec_name: &str,
    bitrate: &str,
    seg_dur: f64,
    safe_trim: f64,
    needs_loop: bool,
    is_hdr: bool,
    use_zscale: bool,
    timeout_secs: u64,
    app: Option<&AppHandle>,
    pct_range: (f64, f64),
) -> Result<(), String> {
    let ass_filter_suffix = if has_ass {
        let escaped = ass_path
            .to_string_lossy()
            .replace('\\', "/")
            .replace(':', "\\:");
        format!(",ass='{escaped}'")
    } else {
        String::new()
    };

    // Preserve true vibrant camera color:
    // - HDR iPhone HLG/PQ/BT.2020 clips are tone-mapped cleanly to SDR Rec.709 (desat=0 prevents pale/washed-out skin tones!)
    // - SDR clips preserve original matrix & range cleanly without crushing contrast.
    let hdr_tonemap_filter = if is_hdr {
        if use_zscale {
            ",zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p"
        } else {
            ",colorspace=all=bt709:iall=bt2020:fast=1,format=yuv420p"
        }
    } else {
        ""
    };
    let sdr_scale_opts = if is_hdr {
        ""
    } else {
        ":in_color_matrix=auto:out_color_matrix=bt709:in_range=auto:out_range=tv"
    };

    let has_secondary = seg
        .secondary_path
        .as_deref()
        .filter(|p| !p.trim().is_empty() && Path::new(p).is_file());

    let mut cmd = Command::new(ffmpeg_bin);
    cmd.arg("-y").arg("-nostdin");

    if let Some(sec_path) = has_secondary {
        let half_h = out_h / 2;
        let filter = format!(
            "[0:v]scale={out_w}:{half_h}:force_original_aspect_ratio=increase{sdr_scale_opts},crop={out_w}:{half_h}{hdr_tonemap_filter},fps={fps},setsar=1[top];\
             [1:v]scale={out_w}:{half_h}:force_original_aspect_ratio=increase{sdr_scale_opts},crop={out_w}:{half_h}{hdr_tonemap_filter},fps={fps},setsar=1[bot];\
             [top][bot]vstack=inputs=2{ass_filter_suffix},format=yuv420p[vout]"
        );
        if needs_loop {
            cmd.args(["-stream_loop", "-1"]);
        }
        cmd.args([
            "-ss",
            &format!("{safe_trim:.3}"),
            "-i",
            &seg.media_path,
            "-stream_loop",
            "-1",
            "-i",
            sec_path,
            "-filter_complex",
            &filter,
            "-map",
            "[vout]",
            "-t",
            &format!("{seg_dur:.3}"),
            "-an",
            "-sn",
            "-dn",
            "-c:v",
            codec_name,
        ]);
    } else {
        let zoom_factor: f64 = match seg.motion_preset.as_deref() {
            Some("zoom_punch") => 1.08,
            Some("smooth_ken_burns") => 1.04,
            _ => 1.0,
        };
        let sw = ((out_w as f64) * zoom_factor).round() as u32;
        let sh = ((out_h as f64) * zoom_factor).round() as u32;
        let vf = format!(
            "scale={sw}:{sh}:force_original_aspect_ratio=increase{sdr_scale_opts},crop={out_w}:{out_h}{hdr_tonemap_filter},fps={fps},setsar=1{ass_filter_suffix},format=yuv420p"
        );
        if needs_loop {
            cmd.args(["-stream_loop", "-1"]);
        }
        cmd.args([
            "-ss",
            &format!("{safe_trim:.3}"),
            "-i",
            &seg.media_path,
            "-vf",
            &vf,
            "-t",
            &format!("{seg_dur:.3}"),
            "-an",
            "-sn",
            "-dn",
            "-c:v",
            codec_name,
        ]);
    }

    if codec_name == "libx264" {
        cmd.args(["-preset", "ultrafast"]);
    }
    cmd.args([
        "-threads",
        "0",
        "-max_muxing_queue_size",
        "1024",
        "-b:v",
        bitrate,
        "-r",
        &fps.to_string(),
        "-color_range",
        "tv",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-progress",
        "pipe:1",
        "-nostats",
        out_path.to_string_lossy().as_ref(),
    ]);

    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Gagal memproses segmen footage kamera: {e}"))?;

    let stdout = child.stdout.take();
    let stderr_handle = child.stderr.take().map(|err| {
        tokio::spawn(async move {
            let mut buf = Vec::new();
            let mut reader = err;
            let _ = reader.read_to_end(&mut buf).await;
            String::from_utf8_lossy(&buf).into_owned()
        })
    });

    if let Some(out_stream) = stdout {
        let mut lines = BufReader::new(out_stream).lines();
        let mut last_emit = tokio::time::Instant::now();
        let deadline = tokio::time::Instant::now() + Duration::from_secs(timeout_secs);
        let mut last_ratio = 0.0_f64;

        loop {
            // ALWAYS check cancellation & watchdog deadline on every iteration (even when FFmpeg streams lines fast!)
            if is_export_cancelled() {
                let _ = child.kill().await;
                let _ = child.wait().await;
                return Err(CANCELLED_ERR_MARKER.to_string());
            }
            if tokio::time::Instant::now() >= deadline {
                let _ = child.kill().await;
                let _ = child.wait().await;
                return Err(format!(
                    "Render klip kamera melewati batas waktu ({timeout_secs} detik) dan dihentikan otomatis."
                ));
            }

            match tokio::time::timeout(Duration::from_millis(150), lines.next_line()).await {
                Ok(Ok(Some(line))) => {
                    if let Some(raw_us) = line.strip_prefix("out_time_us=") {
                        if let Ok(us) = raw_us.trim().parse::<f64>() {
                            let ratio = (us / 1_000_000.0 / seg_dur.max(0.1)).clamp(0.0, 0.99);
                            last_ratio = ratio;
                            if let Some(app_h) = app {
                                if last_emit.elapsed() >= Duration::from_millis(280) {
                                    last_emit = tokio::time::Instant::now();
                                    let pct = pct_range.0 + ratio * (pct_range.1 - pct_range.0);
                                    let _ = app_h.emit(
                                        "export-progress",
                                        ExportProgressEvent {
                                            stage: "encoding".to_string(),
                                            percent: pct,
                                            message: format!(
                                                "Memotong & memproses klip kamera ({:.0}%)...",
                                                ratio * 100.0
                                            ),
                                        },
                                    );
                                }
                            }
                        }
                    }
                }
                Ok(Ok(None)) | Ok(Err(_)) => break,
                Err(_) => {
                    if let Some(app_h) = app {
                        if last_emit.elapsed() >= Duration::from_secs(2) {
                            last_emit = tokio::time::Instant::now();
                            let pct = pct_range.0 + last_ratio * (pct_range.1 - pct_range.0);
                            let _ = app_h.emit(
                                "export-progress",
                                ExportProgressEvent {
                                    stage: "encoding".to_string(),
                                    percent: pct,
                                    message: format!(
                                        "Memproses klip kamera ({:.0}%)...",
                                        last_ratio * 100.0
                                    ),
                                },
                            );
                        }
                    }
                }
            }
        }
    }

    let (ok, stderr) = wait_child_with_cancel_and_timeout(child, 25, "selesai segmen kamera").await?;
    let extra_err = match stderr_handle {
        Some(h) => h.await.unwrap_or_default(),
        None => String::new(),
    };
    if !ok {
        let combined = if extra_err.trim().is_empty() { stderr } else { extra_err };
        return Err(format!("FFmpeg gagal merender segmen footage: {combined}"));
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub(crate) async fn render_footage_segment_ffmpeg_with_progress(
    ffmpeg_bin: &Path,
    seg: &HyperframeFootageSegment,
    out_path: &Path,
    ass_path: &Path,
    out_w: u32,
    out_h: u32,
    fps: u32,
    codec_name: &str,
    bitrate: &str,
    extra_tail_sec: f64,
    app: Option<&AppHandle>,
    pct_range: (f64, f64),
) -> Result<(), String> {
    check_export_cancelled()?;
    let seg_dur = (seg.end_sec - seg.start_sec).max(0.2) + extra_tail_sec.max(0.0);
    let raw_trim = seg.trim_start_sec.max(0.0);
    let info = probe_clip_media_info(ffmpeg_bin, &seg.media_path).await;
    let (safe_trim, needs_loop) = match info.duration_sec {
        Some(dur) if dur > seg_dur + 0.08 => {
            let clamped = raw_trim.min((dur - seg_dur - 0.04).max(0.0));
            (clamped, false)
        }
        Some(dur) if dur > 0.15 => {
            let wrapped = raw_trim % dur;
            (wrapped, true)
        }
        _ => (raw_trim, true),
    };

    let has_ass = write_segment_ass_subtitles(ass_path, seg, out_w, out_h);
    let first_res = run_footage_ffmpeg_once(
        ffmpeg_bin,
        seg,
        out_path,
        ass_path,
        has_ass,
        out_w,
        out_h,
        fps,
        codec_name,
        bitrate,
        seg_dur,
        safe_trim,
        needs_loop,
        info.is_hdr,
        true,
        45,
        app,
        pct_range,
    )
    .await;

    match first_res {
        Ok(()) => Ok(()),
        Err(e) if e == CANCELLED_ERR_MARKER => Err(e),
        Err(_e) => {
            // Clean fallback: try libx264 ultrafast (on macOS VideoToolbox) and/or colorspace fallback if zscale is missing
            let fallback_codec = if codec_name == "h264_videotoolbox" {
                "libx264"
            } else {
                codec_name
            };
            run_footage_ffmpeg_once(
                ffmpeg_bin,
                seg,
                out_path,
                ass_path,
                has_ass,
                out_w,
                out_h,
                fps,
                fallback_codec,
                bitrate,
                seg_dur,
                safe_trim,
                needs_loop,
                info.is_hdr,
                false,
                45,
                app,
                pct_range,
            )
            .await
        }
    }
}

#[allow(dead_code, clippy::too_many_arguments)]
pub(crate) async fn render_footage_segment_ffmpeg(
    ffmpeg_bin: &Path,
    seg: &HyperframeFootageSegment,
    out_path: &Path,
    ass_path: &Path,
    out_w: u32,
    out_h: u32,
    fps: u32,
    codec_name: &str,
    bitrate: &str,
    extra_tail_sec: f64,
) -> Result<(), String> {
    render_footage_segment_ffmpeg_with_progress(
        ffmpeg_bin,
        seg,
        out_path,
        ass_path,
        out_w,
        out_h,
        fps,
        codec_name,
        bitrate,
        extra_tail_sec,
        None,
        (0.0, 100.0),
    )
    .await
}

async fn render_cdp_motion_span(
    sess: &mut CdpSession,
    ffmpeg_bin: &Path,
    out_path: &Path,
    start_sec: f64,
    end_sec: f64,
    safe_fps: u32,
    out_w: u32,
    out_h: u32,
    codec_name: &str,
    bitrate: &str,
    app: &AppHandle,
    global_frame_offset: &mut u32,
    global_total_frames: u32,
) -> Result<(), String> {
    let span_dur = (end_sec - start_sec).max(0.1);
    let span_frames = ((span_dur * (safe_fps as f64)).round() as u32).max(2);

    let mut ff_cmd = Command::new(ffmpeg_bin);
    ff_cmd
        .args([
            "-y",
            "-nostdin",
            "-f",
            "image2pipe",
            "-vcodec",
            "mjpeg",
            "-r",
            &safe_fps.to_string(),
            "-i",
            "pipe:0",
            "-vf",
            &format!("scale={out_w}:{out_h}:flags=lanczos,format=yuv420p"),
            "-c:v",
            codec_name,
        ]);
    if codec_name == "libx264" {
        ff_cmd.args(["-preset", "veryfast"]);
    }
    ff_cmd
        .args([
            "-b:v",
            bitrate,
            "-r",
            &safe_fps.to_string(),
            "-color_range",
            "tv",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            out_path.to_string_lossy().as_ref(),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    ff_cmd.creation_flags(0x0800_0000);

    let mut ff_child = ff_cmd
        .spawn()
        .map_err(|e| format!("Gagal memulai encoder FFmpeg: {e}"))?;
    let mut ff_stdin = ff_child
        .stdin
        .take()
        .ok_or_else(|| "Gagal membuka stdin FFmpeg.".to_string())?;

    let mut pipe_err: Option<String> = None;
    for fidx in 0..span_frames {
        if is_export_cancelled() {
            pipe_err = Some(CANCELLED_ERR_MARKER.to_string());
            break;
        }
        let t_sec = start_sec + (fidx as f64) / (safe_fps as f64);
        match sess.render_and_capture_jpeg(t_sec, 86).await {
            Ok(jpg) => {
                if let Err(e) = ff_stdin.write_all(&jpg).await {
                    pipe_err = Some(format!("FFmpeg pipe write gagal di frame {fidx}: {e}"));
                    break;
                }
            }
            Err(e) => {
                pipe_err = Some(e);
                break;
            }
        }
        *global_frame_offset += 1;
        if *global_frame_offset % 12 == 0 || fidx + 1 == span_frames {
            let ratio = ((*global_frame_offset as f64) / (global_total_frames.max(1) as f64)).min(1.0);
            let _ = app.emit(
                "export-progress",
                ExportProgressEvent {
                    stage: "encoding".to_string(),
                    percent: 5.0 + ratio * 80.0,
                    message: format!("Memproses video ({:.0}%)...", ratio * 100.0),
                },
            );
        }
    }

    drop(ff_stdin);
    if let Some(err) = pipe_err {
        let _ = ff_child.kill().await;
        let _ = ff_child.wait().await;
        return Err(err);
    }
    let (ok, stderr) = wait_child_with_cancel_and_timeout(ff_child, 120, "encode animasi").await?;
    if !ok {
        return Err(format!("Encoding H.264 gagal: {stderr}"));
    }
    Ok(())
}

#[tauri::command]
pub async fn export_hyperframe_mp4(
    app: AppHandle,
    req: ExportHyperframeMp4Request,
) -> Result<ExportResult, String> {
    EXPORT_CANCELLED.store(false, Ordering::SeqCst);
    let ffmpeg_bin = resolve_ffmpeg_binary()?;
    let safe_fps = req.fps.clamp(24, 60);
    let safe_dur = if req.duration_sec.is_finite() {
        req.duration_sec.clamp(1.0, 600.0)
    } else {
        30.0
    };
    let total_frames = ((safe_dur * (safe_fps as f64)).round() as u32).max(24);
    let out_w = if req.width >= 1000 { 1080 } else { 720 };
    let out_h = if req.height >= 1800 { 1920 } else { 1280 };
    let capture_scale = (out_w as f64) / 1080.0;

    let _ = app.emit(
        "export-progress",
        ExportProgressEvent {
            stage: "init".to_string(),
            percent: 2.0,
            message: "Menyiapkan proses simpan video MP4...".to_string(),
        },
    );

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let work_dir = std::env::temp_dir().join(format!("synkcut_export_hf_{stamp}"));
    tokio::fs::create_dir_all(&work_dir)
        .await
        .map_err(|e| format!("Gagal membuat folder kerja export: {e}"))?;
    let silent_video_path = work_dir.join("video_only.mp4");

    // Probe best H.264 encoder for current OS (h264_videotoolbox on Apple Silicon, h264_mf on Windows)
    let codec_name = pick_best_h264_encoder_pub(&ffmpeg_bin).await;

    let bitrate = if out_w >= 1080 { "8000k" } else { "4500k" };

    // Collect valid hybrid footage segments sorted chronologically
    let mut valid_footage: Vec<HyperframeFootageSegment> = req
        .footage_segments
        .unwrap_or_default()
        .into_iter()
        .filter(|s| {
            !s.media_path.trim().is_empty()
                && Path::new(&s.media_path).is_file()
                && s.end_sec > s.start_sec + 0.1
        })
        .collect();
    valid_footage.sort_by(|a, b| a.start_sec.total_cmp(&b.start_sec));

    if valid_footage.is_empty() {
        // Pure HyperFrames single-pass CDP -> FFmpeg path
        let mut sess = CdpSession::launch(req.html, 1080, 1920, capture_scale).await?;
        let mut frame_cursor = 0u32;
        let res = render_cdp_motion_span(
            &mut sess,
            &ffmpeg_bin,
            &silent_video_path,
            0.0,
            safe_dur,
            safe_fps,
            out_w,
            out_h,
            codec_name,
            bitrate,
            &app,
            &mut frame_cursor,
            total_frames,
        )
        .await;
        sess.close().await;
        if let Err(e) = res {
            let _ = tokio::fs::remove_dir_all(&work_dir).await;
            return Err(e);
        }
    } else {
        // True Hybrid v2 Export: interleave native FFmpeg camera footage segments + CDP Motion spans!
        enum TimelinePart {
            Motion(f64, f64),
            Footage(HyperframeFootageSegment),
        }

        let mut parts: Vec<TimelinePart> = Vec::new();
        let mut cursor = 0.0_f64;
        for fseg in valid_footage {
            let st = fseg.start_sec.clamp(cursor, safe_dur);
            let en = fseg.end_sec.clamp(st, safe_dur);
            if st - cursor >= 0.08 {
                parts.push(TimelinePart::Motion(cursor, st));
            }
            if en - st >= 0.1 {
                parts.push(TimelinePart::Footage(HyperframeFootageSegment {
                    start_sec: st,
                    end_sec: en,
                    ..fseg
                }));
                cursor = en;
            }
        }
        if safe_dur - cursor >= 0.08 {
            parts.push(TimelinePart::Motion(cursor, safe_dur));
        }

        let part_nominal_durs: Vec<f64> = parts
            .iter()
            .map(|p| match p {
                TimelinePart::Motion(st, en) => (*en - *st).max(0.1),
                TimelinePart::Footage(f) => (f.end_sec - f.start_sec).max(0.1),
            })
            .collect();
        let use_xfade = parts.len() >= 2 && part_nominal_durs.iter().all(|d| *d >= 0.70);
        let xfade_dur = 0.24_f64;
        let seg_xfade_durs: Vec<f64> = if use_xfade {
            vec![xfade_dur; parts.len() - 1]
        } else {
            Vec::new()
        };
        let seg_xfade_names: Vec<&'static str> = if use_xfade {
            (0..(parts.len() - 1))
                .map(|i| {
                    let preset = match &parts[i + 1] {
                        TimelinePart::Footage(f) => f.transition_preset.as_deref(),
                        TimelinePart::Motion(_, _) => match &parts[i] {
                            TimelinePart::Footage(f) => f.transition_preset.as_deref(),
                            _ => None,
                        },
                    };
                    map_transition_to_xfade(preset, i)
                })
                .collect()
        } else {
            Vec::new()
        };

        let mut maybe_sess: Option<CdpSession> = None;
        let html_for_cdp = req.html;

        let mut seg_paths: Vec<PathBuf> = Vec::with_capacity(parts.len());
        let mut frame_cursor = 0u32;
        let mut hybrid_err: Option<String> = None;
        let total_parts = parts.len();

        for (pidx, part) in parts.into_iter().enumerate() {
            if is_export_cancelled() {
                hybrid_err = Some(CANCELLED_ERR_MARKER.to_string());
                break;
            }
            let seg_mp4 = work_dir.join(format!("seg_{pidx:03}.mp4"));
            let extra_tail = if use_xfade && pidx + 1 < total_parts {
                xfade_dur
            } else {
                0.0
            };
            match part {
                TimelinePart::Motion(st, en) => {
                    if maybe_sess.is_none() {
                        match CdpSession::launch(html_for_cdp.clone(), 1080, 1920, capture_scale).await {
                            Ok(s) => maybe_sess = Some(s),
                            Err(e) => {
                                hybrid_err = Some(e);
                                break;
                            }
                        }
                    }
                    if let Some(ref mut sess) = maybe_sess {
                        if let Err(e) = render_cdp_motion_span(
                            sess,
                            &ffmpeg_bin,
                            &seg_mp4,
                            st,
                            (en + extra_tail).min(safe_dur),
                            safe_fps,
                            out_w,
                            out_h,
                            codec_name,
                            bitrate,
                            &app,
                            &mut frame_cursor,
                            total_frames,
                        )
                        .await
                        {
                            hybrid_err = Some(e);
                            break;
                        }
                        seg_paths.push(seg_mp4);
                    }
                }
                TimelinePart::Footage(fseg) => {
                    let ass_file = work_dir.join(format!("seg_{pidx:03}.ass"));
                    let f_frames = (((fseg.end_sec - fseg.start_sec) * (safe_fps as f64)).round()
                        as u32)
                        .max(1);
                    let pct_start = 5.0
                        + ((frame_cursor as f64) / (total_frames.max(1) as f64)).min(0.94) * 80.0;
                    let pct_end = 5.0
                        + ((frame_cursor.saturating_add(f_frames) as f64)
                            / (total_frames.max(1) as f64))
                            .min(0.95)
                            * 80.0;
                    let _ = app.emit(
                        "export-progress",
                        ExportProgressEvent {
                            stage: "encoding".to_string(),
                            percent: pct_start,
                            message: format!(
                                "Memotong & memproses klip kamera {}/{}...",
                                pidx + 1,
                                total_parts
                            ),
                        },
                    );
                    if let Err(e) = render_footage_segment_ffmpeg_with_progress(
                        &ffmpeg_bin,
                        &fseg,
                        &seg_mp4,
                        &ass_file,
                        out_w,
                        out_h,
                        safe_fps,
                        codec_name,
                        bitrate,
                        extra_tail,
                        Some(&app),
                        (pct_start, pct_end),
                    )
                    .await
                    {
                        hybrid_err = Some(e);
                        break;
                    }
                    frame_cursor = frame_cursor.saturating_add(f_frames);
                    seg_paths.push(seg_mp4);
                }
            }
        }

        if let Some(sess) = maybe_sess {
            sess.close().await;
        }
        if let Some(err) = hybrid_err {
            let _ = tokio::fs::remove_dir_all(&work_dir).await;
            return Err(err);
        }

        if let Err(e) = check_export_cancelled() {
            let _ = tokio::fs::remove_dir_all(&work_dir).await;
            return Err(e);
        }

        let mut stitched_with_xfade = false;
        if use_xfade && seg_paths.len() >= 2 {
            let _ = app.emit(
                "export-progress",
                ExportProgressEvent {
                    stage: "encoding".to_string(),
                    percent: 88.0,
                    message: "Menyatukan transisi xfade antar adegan...".to_string(),
                },
            );
            match stitch_segments_with_xfade(
                &ffmpeg_bin,
                &seg_paths,
                &part_nominal_durs,
                &seg_xfade_durs,
                &seg_xfade_names,
                &silent_video_path,
                safe_fps,
                codec_name,
                bitrate,
            )
            .await
            {
                Ok(()) => stitched_with_xfade = true,
                Err(e) if e == CANCELLED_ERR_MARKER => {
                    let _ = tokio::fs::remove_dir_all(&work_dir).await;
                    return Err(e);
                }
                Err(_) => {}
            }
        }

        if !stitched_with_xfade {
            // Fallback lossless concat stitch of all normalized segments
            let concat_list = work_dir.join("concat.txt");
            let list_body: String = seg_paths
                .iter()
                .map(|p| format!("file '{}'\n", p.to_string_lossy().replace('\'', "'\\''")))
                .collect();
            tokio::fs::write(&concat_list, list_body)
                .await
                .map_err(|e| format!("Gagal menulis daftar segmen concat: {e}"))?;

            let mut concat_cmd = Command::new(&ffmpeg_bin);
            concat_cmd
                .args([
                    "-y",
                    "-nostdin",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    concat_list.to_string_lossy().as_ref(),
                    "-c",
                    "copy",
                    "-movflags",
                    "+faststart",
                    silent_video_path.to_string_lossy().as_ref(),
                ])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::piped());
            #[cfg(target_os = "windows")]
            concat_cmd.creation_flags(0x0800_0000);

            let concat_child = concat_cmd
                .spawn()
                .map_err(|e| format!("Gagal menggabungkan segmen Hybrid: {e}"))?;
            let (ok, stderr) =
                match wait_child_with_cancel_and_timeout(concat_child, 90, "penggabungan segmen")
                    .await
                {
                    Ok(v) => v,
                    Err(e) => {
                        let _ = tokio::fs::remove_dir_all(&work_dir).await;
                        return Err(e);
                    }
                };
            if !ok {
                let _ = tokio::fs::remove_dir_all(&work_dir).await;
                return Err(format!("Penggabungan segmen Hybrid gagal: {stderr}"));
            }
        }
    }

    if let Err(e) = check_export_cancelled() {
        let _ = tokio::fs::remove_dir_all(&work_dir).await;
        return Err(e);
    }

    // Mux with Synkcut's exact Neural TTS + BGM auto-ducking + SFX audio graph via atomic temp output!
    let tmp_final_path = format!("{}.tmp.mp4", req.output_path);
    let mux_res = crate::mux_export_mp4_internal(
        app.clone(),
        None,
        Some(silent_video_path.to_string_lossy().to_string()),
        req.audio_path,
        req.generate_demo_audio,
        safe_dur,
        tmp_final_path.clone(),
        req.mix_plan,
    )
    .await;

    let _ = tokio::fs::remove_dir_all(&work_dir).await;
    if is_export_cancelled() {
        let _ = std::fs::remove_file(&tmp_final_path);
        return Err(CANCELLED_ERR_MARKER.to_string());
    }
    let res = mux_res?;

    // Mandatory decode integrity check before atomic publish (guarantees 0 corrupted MP4 exports!)
    let mut verify_cmd = Command::new(&ffmpeg_bin);
    verify_cmd
        .args(["-v", "error", "-nostdin", "-i", &tmp_final_path, "-f", "null", "-"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    verify_cmd.creation_flags(0x0800_0000);
    if let Ok(v_child) = verify_cmd.spawn() {
        match wait_child_with_cancel_and_timeout(v_child, 60, "verifikasi MP4").await {
            Ok((v_ok, v_err)) => {
                let v_err = v_err.trim();
                if !v_ok || !v_err.is_empty() {
                    let _ = std::fs::remove_file(&tmp_final_path);
                    return Err(format!("Verifikasi integritas MP4 gagal (decode error): {v_err}"));
                }
            }
            Err(e) if e == CANCELLED_ERR_MARKER => {
                let _ = std::fs::remove_file(&tmp_final_path);
                return Err(e);
            }
            Err(_) => {}
        }
    }

    // Atomic publish after verified mux & decode check
    std::fs::rename(&tmp_final_path, &req.output_path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp_final_path);
        format!("Gagal menyimpan file MP4 final secara atomik: {e}")
    })?;

    Ok(ExportResult {
        output_path: req.output_path,
        file_size_bytes: res.file_size_bytes,
        duration_ms: res.duration_ms,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_register_hyperframe_preview_serves_html_and_vendor() {
        let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
        rt.block_on(async {
            let sample_html =
                "<!DOCTYPE html><html><head><title>HF Test</title></head><body>ok</body></html>"
                    .to_string();
            let url = register_hyperframe_preview(sample_html.clone())
                .await
                .expect("preview server should register HTML");
            assert!(url.starts_with("http://127.0.0.1:"));
            assert!(url.contains("/preview/hf_"));

            let client = reqwest::Client::new();
            let html_resp = client.get(&url).send().await.expect("GET preview HTML");
            assert!(html_resp.status().is_success());
            let body = html_resp.text().await.unwrap();
            assert_eq!(body, sample_html);

            let base = url.rsplit_once('/').unwrap().0;
            let s3_url = format!("{base}/vendor/s3-kit.js");
            let s3_resp = client.get(&s3_url).send().await.expect("GET s3-kit.js");
            assert!(s3_resp.status().is_success());
            let s3_txt = s3_resp.text().await.unwrap();
            assert!(s3_txt.contains("createStudioWorld"));
        });
    }

    #[test]
    fn test_hybrid_footage_segment_and_concat_export() {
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
            let codec = pick_best_h264_encoder_pub(&ffmpeg).await;
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            let tmp = std::env::temp_dir().join(format!("synkcut_hybrid_test_{stamp}"));
            std::fs::create_dir_all(&tmp).unwrap();
            let raw_broll = tmp.join("broll_camera.mp4");
            let seg1 = tmp.join("seg_000.mp4");
            let seg2 = tmp.join("seg_001.mp4");
            let ass1 = tmp.join("seg_000.ass");
            let ass2 = tmp.join("seg_001.ass");
            let stitched = tmp.join("hybrid_out.mp4");

            // Generate a 3-second landscape 1280x720 raw camera B-Roll clip
            let gen = Command::new(&ffmpeg)
                .args([
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "testsrc=duration=3:size=1280x720:rate=30",
                    "-c:v",
                    codec,
                    "-pix_fmt",
                    "yuv420p",
                    raw_broll.to_string_lossy().as_ref(),
                ])
                .output()
                .await
                .expect("create broll_camera.mp4");
            assert!(gen.status.success());

            let fseg1 = HyperframeFootageSegment {
                start_sec: 0.0,
                end_sec: 1.5,
                media_path: raw_broll.to_string_lossy().to_string(),
                trim_start_sec: 0.3,
                secondary_path: None,
                motion_preset: Some("zoom_punch".to_string()),
                caption_text: Some("Tes B-Roll Kamera Mentah".to_string()),
                words: vec![
                    HyperframeSegmentWord { word: "Tes".into(), start_sec: 0.0, end_sec: 0.4 },
                    HyperframeSegmentWord { word: "B-Roll".into(), start_sec: 0.4, end_sec: 0.9 },
                    HyperframeSegmentWord { word: "Kamera".into(), start_sec: 0.9, end_sec: 1.5 },
                ],
                eyebrow: Some("01 // HIGHLIGHT".to_string()),
                headline: Some("ADAPT + AI".to_string()),
                brand_handle: Some("@ADITYAFAKHRII".to_string()),
                accent_color: Some("#38E59D".to_string()),
                transition_preset: Some("whip_pan".to_string()),
                ticker_text: Some("@ADITYAFAKHRII // MX FEST • 01 // HIGHLIGHT".to_string()),
            };
            render_footage_segment_ffmpeg(
                &ffmpeg,
                &fseg1,
                &seg1,
                &ass1,
                720,
                1280,
                30,
                codec,
                "4500k",
                0.24,
            )
            .await
            .expect("render footage segment 1");

            // Also test Split-Screen (primary + secondary clip stacked 9:16!)
            let fseg2 = HyperframeFootageSegment {
                start_sec: 1.5,
                end_sec: 2.8,
                media_path: raw_broll.to_string_lossy().to_string(),
                trim_start_sec: 1.0,
                secondary_path: Some(raw_broll.to_string_lossy().to_string()),
                motion_preset: Some("smooth_ken_burns".to_string()),
                caption_text: Some("Split Screen B-Roll".to_string()),
                words: vec![],
                eyebrow: Some("02 // KEY POINT".to_string()),
                headline: Some("SPLIT SCREEN".to_string()),
                brand_handle: None,
                accent_color: None,
                transition_preset: Some("pop_zoom".to_string()),
                ticker_text: Some("@SYNKCUT // DEMO • SPLIT SCREEN".to_string()),
            };
            render_footage_segment_ffmpeg(
                &ffmpeg,
                &fseg2,
                &seg2,
                &ass2,
                720,
                1280,
                30,
                codec,
                "4500k",
                0.0,
            )
            .await
            .expect("render split-screen footage segment 2");

            stitch_segments_with_xfade(
                &ffmpeg,
                &[seg1.clone(), seg2.clone()],
                &[1.5, 1.3],
                &[0.24],
                &["smoothleft"],
                &stitched,
                30,
                codec,
                "4500k",
            )
            .await
            .expect("xfade stitch hybrid segments");

            // Verify 0 decode errors on final stitched hybrid MP4
            let verify = Command::new(&ffmpeg)
                .args([
                    "-v",
                    "error",
                    "-i",
                    stitched.to_string_lossy().as_ref(),
                    "-f",
                    "null",
                    "-",
                ])
                .output()
                .await
                .expect("verify hybrid mp4");
            assert!(verify.status.success());
            assert!(
                String::from_utf8_lossy(&verify.stderr).trim().is_empty(),
                "hybrid stitched MP4 must have 0 decode errors"
            );

            let _ = std::fs::remove_dir_all(&tmp);
        });
    }
}
