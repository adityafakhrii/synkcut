import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Volume2,
  XCircle,
} from "lucide-react";
import type { ByokProvider, ByokStatus, ConnectionTestResult } from "../types/scene";
import {
  completeOnboarding,
  deleteByokKey,
  deleteGeminiVoiceKey,
  fetchProviderModels,
  isTauriRuntime,
  openExternalUrl,
  saveGeminiVoiceKey,
  saveProviderConfig,
  setActiveProvider,
  testByokConnection,
  testGeminiVoiceKey,
} from "../lib/tauriBridge";
import MotionSkillsSettings from "./MotionSkillsSettings";
import BrandKitSettings from "./BrandKitSettings";

interface OnboardingViewProps {
  mode: "onboarding" | "settings";
  byokStatus: ByokStatus;
  onStatusChange: (status: ByokStatus) => void;
  returnLabel?: string;
  onDone: () => void;
}

interface ProviderMeta {
  id: ByokProvider;
  name: string;
  badge?: string;
  summary: string;
  keyPlaceholder: string;
  modelPlaceholder: string;
  defaultModel: string;
  presetModels: Array<{ id: string; label: string }>;
  portalLabel?: string;
  portalUrl?: string;
  steps?: string[];
}

const CUSTOM_ENDPOINT_PRESETS: Array<{
  label: string;
  baseUrl: string;
  model: string;
}> = [
  { label: "Ollama Lokal", baseUrl: "http://localhost:11434/v1", model: "qwen2.5:14b" },
  { label: "LM Studio", baseUrl: "http://localhost:1234/v1", model: "local-model" },
  { label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  { label: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  { label: "Mistral", baseUrl: "https://api.mistral.ai/v1", model: "mistral-small-latest" },
];

const PROVIDER_LIST: ProviderMeta[] = [
  {
    id: "gemini",
    name: "Google Gemini",
    badge: "Disarankan · Kuota Gratis",
    summary:
      "Bisa bikin naskah, suara dubbing, ubah video lewat chat, dan baca gambar referensi (ada kuota gratis harian).",
    keyPlaceholder: "AIzaSy... atau AQ.A...",
    modelPlaceholder: "gemini-3.5-flash-lite",
    defaultModel: "gemini-3.5-flash-lite",
    presetModels: [
      { id: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite (Disarankan · Cepat)" },
      { id: "gemini-3-flash-preview", label: "gemini-3-flash-preview" },
      { id: "gemini-3.1-flash-lite", label: "gemini-3.1-flash-lite" },
      { id: "gemini-flash-lite-latest", label: "gemini-flash-lite-latest" },
      { id: "gemini-3.6-flash", label: "gemini-3.6-flash" },
    ],
    portalLabel: "Buka Google AI Studio",
    portalUrl: "https://aistudio.google.com/apikey",
    steps: [
      "Buka Google AI Studio dan masuk menggunakan akun Google biasa.",
      "Klik tombol Create API Key lalu pilih proyek baru atau yang sudah ada.",
      "Salin key (berawalan AIza... atau AQ.A...), tempel di bawah, lalu klik Tes Koneksi.",
    ],
  },
  {
    id: "openai",
    name: "OpenAI",
    summary:
      "Cocok jika kamu sudah punya saldo API OpenAI untuk bikin naskah, ubah suara jadi teks, dan suara dubbing AI.",
    keyPlaceholder: "sk-proj-...",
    modelPlaceholder: "gpt-4.1-mini",
    defaultModel: "gpt-4.1-mini",
    presetModels: [
      { id: "gpt-4.1-mini", label: "gpt-4.1-mini (Disarankan)" },
      { id: "gpt-4o-mini", label: "gpt-4o-mini" },
      { id: "gpt-4.1", label: "gpt-4.1" },
      { id: "gpt-5-mini", label: "gpt-5-mini" },
    ],
    portalLabel: "Buka OpenAI Platform",
    portalUrl: "https://platform.openai.com/api-keys",
    steps: [
      "Masuk ke dashboard OpenAI Platform pada menu API Keys.",
      "Klik Create new secret key dan beri nama misalnya Synkcut.",
      "Salin secret key berawalan sk-..., tempel di bawah, lalu klik Tes Koneksi.",
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    summary:
      "Satu API key untuk berpindah-pindah model (Gemini, Claude, GPT, atau router gratis openrouter/free).",
    keyPlaceholder: "sk-or-v1-...",
    modelPlaceholder: "google/gemini-3-flash-preview",
    defaultModel: "google/gemini-3-flash-preview",
    presetModels: [
      { id: "google/gemini-3-flash-preview", label: "google/gemini-3-flash-preview" },
      { id: "openai/gpt-4.1-mini", label: "openai/gpt-4.1-mini" },
      { id: "openrouter/free", label: "openrouter/free (Gratis)" },
      { id: "anthropic/claude-sonnet-4", label: "anthropic/claude-sonnet-4" },
    ],
    portalLabel: "Buka OpenRouter Keys",
    portalUrl: "https://openrouter.ai/keys",
    steps: [
      "Login ke OpenRouter lalu buka halaman Keys.",
      "Klik Create Key dan atur batas pemakaian jika perlu.",
      "Salin key berawalan sk-or-..., pilih model (atau openrouter/free), lalu klik Tes Koneksi.",
    ],
  },
  {
    id: "custom",
    name: "Custom Model",
    badge: "OpenAI-Compatible · Lokal / Cloud",
    summary:
      "Pakai model pilihan lo sendiri dari Ollama lokal, LM Studio, DeepSeek, Groq, Mistral, atau proxy API OpenAI-compatible apa pun.",
    keyPlaceholder: "Opsional untuk Ollama/LM Studio lokal (atau sk-...)",
    modelPlaceholder: "Mis. deepseek-chat, llama-3.3-70b-versatile, qwen2.5:14b",
    defaultModel: "",
    presetModels: [],
  },
];

export default function OnboardingView({
  mode,
  byokStatus,
  onStatusChange,
  returnLabel,
  onDone,
}: OnboardingViewProps) {
  const initialProvider: ByokProvider = byokStatus.activeProvider || "gemini";
  const [selected, setSelected] = useState<ByokProvider>(initialProvider);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [modelInput, setModelInput] = useState<string>(() => {
    const info = byokStatus.providers[initialProvider];
    const meta = PROVIDER_LIST.find((p) => p.id === initialProvider);
    return info?.model || meta?.defaultModel || "";
  });
  const [baseUrlInput, setBaseUrlInput] = useState<string>(
    () => byokStatus.providers.custom?.baseUrl || ""
  );
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [settingsTab, setSettingsTab] = useState<"providers" | "brand" | "skills">("providers");

  // Optional Dedicated Gemini Voice (TTS) API Key State
  const [voiceKeyInput, setVoiceKeyInput] = useState("");
  const [showVoiceKey, setShowVoiceKey] = useState(false);
  const [isTestingVoiceKey, setIsTestingVoiceKey] = useState(false);
  const [isSavingVoiceKey, setIsSavingVoiceKey] = useState(false);
  const [voiceTestResult, setVoiceTestResult] = useState<ConnectionTestResult | null>(null);
  const [voiceErrorMsg, setVoiceErrorMsg] = useState<string | null>(null);
  const [voiceSavedNotice, setVoiceSavedNotice] = useState<string | null>(null);

  const activeMeta = PROVIDER_LIST.find((p) => p.id === selected) ?? PROVIDER_LIST[0];
  const currentInfo = byokStatus.providers[selected];
  const isCustom = selected === "custom";

  function handleSelectProvider(provider: ByokProvider) {
    setSelected(provider);
    setApiKeyInput("");
    const meta = PROVIDER_LIST.find((p) => p.id === provider);
    const info = byokStatus.providers[provider];
    setModelInput(info?.model || meta?.defaultModel || "");
    if (provider === "custom") {
      setBaseUrlInput(info?.baseUrl || "");
    }
    setDiscoveredModels([]);
    setTestResult(null);
    setErrorMsg(null);
    setSavedNotice(null);
    // 1-click switch when selecting an already-configured provider!
    if (info?.configured && byokStatus.activeProvider !== provider && isTauriRuntime()) {
      setActiveProvider(provider)
        .then((next) => onStatusChange(next))
        .catch(() => {});
    }
  }

  async function handleFetchLiveModels() {
    setErrorMsg(null);
    setSavedNotice(null);
    setIsFetchingModels(true);
    try {
      const list = await fetchProviderModels({
        provider: selected,
        apiKey: apiKeyInput.trim() || undefined,
        baseUrl: isCustom ? baseUrlInput.trim() || undefined : undefined,
      });
      setDiscoveredModels(list);
      if (list.length > 0 && (!modelInput.trim() || !list.includes(modelInput.trim()))) {
        setModelInput(list[0]);
      }
      if (list.length === 0) {
        setErrorMsg("Belum ada model yang lolos tes koneksi untuk API Key / endpoint ini.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsFetchingModels(false);
    }
  }

  async function handleTestConnection() {
    setErrorMsg(null);
    setSavedNotice(null);
    setTestResult(null);
    setIsTesting(true);
    try {
      const result = await testByokConnection(
        selected,
        apiKeyInput.trim() ? apiKeyInput.trim() : undefined,
        modelInput.trim() ? modelInput.trim() : undefined,
        isCustom && baseUrlInput.trim() ? baseUrlInput.trim() : undefined
      );
      setTestResult(result);
      if (result.ok && result.resolvedModel && result.resolvedModel !== modelInput.trim()) {
        setModelInput(result.resolvedModel);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsTesting(false);
    }
  }

  async function handleSaveConfig() {
    setErrorMsg(null);
    setSavedNotice(null);

    if (isCustom) {
      if (!baseUrlInput.trim()) {
        setErrorMsg("Isi Base URL endpoint terlebih dahulu (mis. https://api.deepseek.com/v1).");
        return;
      }
      if (!modelInput.trim()) {
        setErrorMsg("Isi nama Model ID terlebih dahulu (mis. deepseek-chat atau qwen2.5:14b).");
        return;
      }
    } else if (!apiKeyInput.trim() && !currentInfo?.configured) {
      setErrorMsg("Masukkan API Key yang valid sebelum menyimpan.");
      return;
    } else if (apiKeyInput.trim() && apiKeyInput.trim().length < 8) {
      setErrorMsg("API Key terlalu pendek. Pastikan lo menyalin key secara utuh.");
      return;
    }

    setIsSaving(true);
    try {
      const next = await saveProviderConfig({
        provider: selected,
        apiKey: apiKeyInput.trim() ? apiKeyInput.trim() : null,
        model: modelInput.trim() || activeMeta.defaultModel,
        baseUrl: isCustom ? baseUrlInput.trim() : undefined,
        setActive: true,
      });
      onStatusChange(next);
      setApiKeyInput("");
      if (mode === "onboarding") {
        onDone();
      } else {
        const activeModelLabel = modelInput.trim() || activeMeta.defaultModel;
        setSavedNotice(
          isCustom
            ? `Custom Model (${activeModelLabel}) disimpan & ditetapkan sebagai provider aktif.`
            : `${activeMeta.name} (${activeModelLabel}) tersimpan aman & aktif dipakai.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteKey(provider: ByokProvider) {
    setErrorMsg(null);
    setSavedNotice(null);
    setTestResult(null);
    try {
      const next = await deleteByokKey(provider);
      onStatusChange(next);
      if (provider === "custom") {
        setBaseUrlInput("");
        setModelInput("");
      }
      setSavedNotice(
        provider === "custom"
          ? "Konfigurasi Custom Model berhasil dihapus."
          : "API Key berhasil dihapus dari Windows Credential Manager."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleSkipOnboarding() {
    try {
      const next = await completeOnboarding();
      onStatusChange(next);
    } catch {
      // Allow proceeding even if storage fails in preview
    }
    onDone();
  }

  async function handleTestVoiceKey() {
    setVoiceErrorMsg(null);
    setVoiceSavedNotice(null);
    setVoiceTestResult(null);
    setIsTestingVoiceKey(true);
    try {
      const res = await testGeminiVoiceKey(voiceKeyInput.trim() || undefined);
      setVoiceTestResult(res);
    } catch (err) {
      setVoiceErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsTestingVoiceKey(false);
    }
  }

  async function handleSaveVoiceKey() {
    if (!voiceKeyInput.trim()) return;
    setVoiceErrorMsg(null);
    setVoiceSavedNotice(null);
    setIsSavingVoiceKey(true);
    try {
      const next = await saveGeminiVoiceKey(voiceKeyInput.trim());
      onStatusChange(next);
      setVoiceKeyInput("");
      setVoiceSavedNotice("Kunci khusus suara Gemini TTS tersimpan aman. Semua dubbing otomatis memakai suara natural Gemini.");
    } catch (err) {
      setVoiceErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSavingVoiceKey(false);
    }
  }

  async function handleDeleteVoiceKey() {
    setVoiceErrorMsg(null);
    setVoiceSavedNotice(null);
    setVoiceTestResult(null);
    try {
      const next = await deleteGeminiVoiceKey();
      onStatusChange(next);
      setVoiceSavedNotice("Kunci khusus suara dihapus. Suara akan memakai kunci Gemini utama (jika ada).");
    } catch (err) {
      setVoiceErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  const canTestOrSave = isCustom
    ? Boolean(baseUrlInput.trim() && modelInput.trim())
    : Boolean(apiKeyInput.trim() || currentInfo?.configured);

  const content = (
    <div className={mode === "onboarding" ? "mx-auto w-full max-w-4xl" : "w-full max-w-5xl"}>
      {/* Header (shown in onboarding; settings uses workspace toolbar) */}
      {mode === "onboarding" && (
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Hubungkan Kunci AI Kamu (BYOK)</h1>
            <p
              className="mt-1.5 max-w-2xl text-sm leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              Synkcut tidak memakai sistem kuota kredit — cukup masukkan kunci API AI milikmu
              sendiri (bisa pakai Google Gemini gratis). Kunci disimpan aman di komputer kamu dan
              tidak pernah dikirim ke server pihak ketiga.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSkipOnboarding}
            className="ui-btn-secondary shrink-0 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            Lewati dulu
          </button>
        </div>
      )}

      {/* Main 2-Column Configuration Surface */}
      <div
        className="grid grid-cols-1 overflow-hidden rounded-lg md:grid-cols-12"
        style={{
          backgroundColor: "var(--bg-panel)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        {/* Left: Provider Selector List */}
        <div
          className="border-b md:col-span-4 md:border-r md:border-b-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div
            className="border-b px-4 py-3 text-xs font-semibold"
            style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
          >
            AI Utama (Naskah, Desain &amp; Video)
          </div>

          <div>
            {PROVIDER_LIST.map((provider, idx) => {
              const info = byokStatus.providers[provider.id];
              const isSelected = selected === provider.id;
              const isActiveProvider = byokStatus.activeProvider === provider.id;

              return (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => handleSelectProvider(provider.id)}
                  className="ui-row flex w-full flex-col items-start gap-1.5 px-4 py-3.5 text-left cursor-pointer"
                  style={{
                    backgroundColor: isSelected ? "var(--accent-soft)" : "transparent",
                    borderBottom:
                      idx < PROVIDER_LIST.length - 1 ? "1px solid var(--border-subtle)" : "none",
                  }}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{provider.name}</span>
                    {info?.configured ? (
                      <span
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: "var(--success-soft)",
                          color: "var(--success)",
                        }}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {isActiveProvider ? "Aktif" : "Siap"}
                      </span>
                    ) : (
                      <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                        Belum diatur
                      </span>
                    )}
                  </div>

                  {provider.badge && (
                    <span className="text-[11px] font-medium" style={{ color: "var(--accent)" }}>
                      {provider.badge}
                    </span>
                  )}

                  {info?.configured && (
                    <span
                      className="max-w-full truncate font-mono-num text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {provider.id === "custom"
                        ? info.model || info.baseUrl
                        : `${info.model || provider.defaultModel}${info.maskedKey ? ` · ${info.maskedKey}` : ""}`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Provider Guide, Model Selector & Credentials Form */}
        <div className="p-6 md:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-md">
              <h2 className="text-base font-bold">{activeMeta.name}</h2>
              <p
                className="mt-1 text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                {activeMeta.summary}
              </p>
            </div>

            {activeMeta.portalUrl && activeMeta.portalLabel && (
              <button
                type="button"
                onClick={() => openExternalUrl(activeMeta.portalUrl!)}
                className="ui-btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                {activeMeta.portalLabel}
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Preset Quick-Fill Bar for Custom Model OR 3-Step Guide for Cloud Providers */}
          {isCustom ? (
            <div
              className="mt-5 rounded-md p-4 space-y-2.5"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div className="text-xs font-semibold">Preset Cepat Endpoint OpenAI-Compatible</div>
              <div className="flex flex-wrap gap-1.5">
                {CUSTOM_ENDPOINT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBaseUrlInput(preset.baseUrl);
                      setModelInput(preset.model);
                      setErrorMsg(null);
                      setTestResult(null);
                    }}
                    className="ui-btn-secondary rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Klik preset di atas untuk isi otomatis, atau ketik Base URL &amp; Model ID dari
                server/proxy OpenAI-compatible pilihan lo.
              </p>
            </div>
          ) : (
            activeMeta.steps && (
              <div
                className="mt-5 rounded-md p-4"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="mb-2.5 text-xs font-semibold">
                  Cara ambil API Key (kurang dari 1 menit)
                </div>
                <ol
                  className="m-0 list-decimal space-y-2 pl-5 text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {activeMeta.steps.map((step, i) => (
                    <li key={i} className="pl-1">
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            )
          )}

          {/* Custom Model: Base URL Input */}
          {isCustom && (
            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="synkcut-custom-url" className="text-xs font-semibold">
                  Base URL Endpoint
                </label>
                {currentInfo?.configured && (
                  <button
                    type="button"
                    onClick={() => handleDeleteKey("custom")}
                    className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                    style={{ color: "var(--danger)" }}
                  >
                    <Trash2 className="h-3 w-3" />
                    Reset Custom Model
                  </button>
                )}
              </div>
              <div className="relative flex items-center">
                <Globe
                  className="pointer-events-none absolute left-3 h-4 w-4"
                  style={{ color: "var(--text-muted)" }}
                />
                <input
                  id="synkcut-custom-url"
                  type="url"
                  value={baseUrlInput}
                  onChange={(e) => {
                    setBaseUrlInput(e.target.value);
                    setErrorMsg(null);
                    setSavedNotice(null);
                  }}
                  placeholder="https://api.deepseek.com/v1 atau http://localhost:11434/v1"
                  className="ui-input w-full rounded-md py-2.5 pr-3 pl-9 font-mono-num text-xs"
                />
              </div>
            </div>
          )}

          {/* API Key Input */}
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="synkcut-api-key" className="text-xs font-semibold">
                {isCustom ? "API Key (Opsional untuk Ollama / LM Studio)" : `API Key ${activeMeta.name}`}
              </label>
              {!isCustom && currentInfo?.configured && (
                <button
                  type="button"
                  onClick={() => handleDeleteKey(selected)}
                  className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                  style={{ color: "var(--danger)" }}
                >
                  <Trash2 className="h-3 w-3" />
                  Hapus Key Tersimpan
                </button>
              )}
            </div>

            <div className="relative flex items-center">
              <KeyRound
                className="pointer-events-none absolute left-3 h-4 w-4"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                id="synkcut-api-key"
                type={showKey ? "text" : "password"}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setErrorMsg(null);
                  setSavedNotice(null);
                }}
                placeholder={
                  currentInfo?.maskedKey
                    ? `Tersimpan (${currentInfo.maskedKey}) — isi untuk mengganti`
                    : isCustom
                      ? activeMeta.keyPlaceholder
                      : `Tempel key di sini (${activeMeta.keyPlaceholder})`
                }
                className="ui-input w-full rounded-md py-2.5 pr-10 pl-9 font-mono-num text-xs"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 p-1 cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
                aria-label={showKey ? "Sembunyikan API Key" : "Tampilkan API Key"}
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Model ID Selector (Preset + Custom Input + Live Discovery) */}
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="synkcut-model-id" className="text-xs font-semibold">
                Model AI {isCustom ? "(Wajib)" : "(Bisa pilih atau ketik custom)"}
              </label>
              <button
                type="button"
                disabled={
                  isFetchingModels ||
                  (isCustom ? !baseUrlInput.trim() : !apiKeyInput.trim() && !currentInfo?.configured)
                }
                onClick={handleFetchLiveModels}
                className="inline-flex items-center gap-1 text-xs font-medium hover:underline disabled:opacity-45 cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                {isFetchingModels ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                {isFetchingModels ? "Mengetes koneksi model..." : "Tes & Ambil Model Aktif"}
              </button>
            </div>

            <div className="relative flex items-center">
              <Cpu
                className="pointer-events-none absolute left-3 h-4 w-4"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                id="synkcut-model-id"
                type="text"
                value={modelInput}
                onChange={(e) => {
                  setModelInput(e.target.value);
                  setErrorMsg(null);
                  setSavedNotice(null);
                }}
                placeholder={activeMeta.modelPlaceholder}
                className="ui-input w-full rounded-md py-2.5 pr-3 pl-9 font-mono-num text-xs"
              />
            </div>

            {activeMeta.presetModels.length > 0 && discoveredModels.length === 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {activeMeta.presetModels.map((preset) => {
                  const active = modelInput.trim() === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setModelInput(preset.id);
                        setTestResult(null);
                        setSavedNotice(null);
                      }}
                      className="rounded-md px-2 py-1 font-mono-num text-[11px] font-medium transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                        color: active ? "var(--accent)" : "var(--text-secondary)",
                        border: active
                          ? "1px solid var(--accent)"
                          : "1px solid var(--border-subtle)",
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}

            {discoveredModels.length > 0 && (
              <div
                className="rounded-md p-2.5 space-y-1.5"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="text-[11px] font-semibold" style={{ color: "var(--success)" }}>
                  {selected === "gemini"
                    ? `Model lolos tes koneksi 200 OK (${discoveredModels.length}):`
                    : `Model aktif terdeteksi (${discoveredModels.length}):`}
                </div>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {discoveredModels.map((id) => {
                    const active = modelInput.trim() === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setModelInput(id);
                          setTestResult(null);
                        }}
                        className="rounded px-2 py-0.5 font-mono-num text-[11px] cursor-pointer"
                        style={{
                          backgroundColor: active ? "var(--accent-soft)" : "var(--bg-panel)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                          border: active
                            ? "1px solid var(--accent)"
                            : "1px solid var(--border-subtle)",
                        }}
                      >
                        {id}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {testResult && (
            <div
              className="mt-4 flex items-start gap-2.5 rounded-md p-3 text-xs"
              style={{
                backgroundColor: testResult.ok ? "var(--success-soft)" : "var(--danger-soft)",
                border: `1px solid ${testResult.ok ? "var(--success)" : "var(--danger)"}`,
                color: testResult.ok ? "var(--success)" : "var(--danger)",
              }}
            >
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                <div className="font-semibold">{testResult.message}</div>
                {testResult.detail && <div className="mt-0.5 opacity-85">{testResult.detail}</div>}
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              className="mt-4 rounded-md p-3 text-xs font-medium"
              style={{
                backgroundColor: "var(--danger-soft)",
                border: "1px solid var(--danger)",
                color: "var(--danger)",
              }}
            >
              {errorMsg}
            </div>
          )}

          {savedNotice && (
            <div
              className="mt-4 flex items-center gap-2 rounded-md p-3 text-xs font-medium"
              style={{
                backgroundColor: "var(--success-soft)",
                border: "1px solid var(--success)",
                color: "var(--success)",
              }}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div
            className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Terenkripsi lokal di Windows Credential Manager</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isTesting || !canTestOrSave}
                onClick={handleTestConnection}
                className="ui-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {isTesting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Tes Koneksi
              </button>

              <button
                type="button"
                disabled={isSaving || !canTestOrSave}
                onClick={handleSaveConfig}
                className="ui-btn-primary inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {mode === "onboarding" ? (
                  <>
                    Simpan &amp; Mulai
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                ) : (
                  "Simpan Pengaturan"
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Optional Gemini Voice (TTS) API Key Card */}
      <div
        className="mt-5 overflow-hidden rounded-lg p-5 space-y-3.5"
        style={{
          backgroundColor: "var(--bg-panel)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Volume2 className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
              <h2 className="text-sm font-bold">
                Kunci Khusus Suara Natural — Google Gemini TTS
              </h2>
              <span
                className="rounded px-1.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: byokStatus.geminiTtsConfigured
                    ? "var(--success-soft)"
                    : "var(--bg-elevated)",
                  color: byokStatus.geminiTtsConfigured
                    ? "var(--success)"
                    : "var(--text-muted)",
                }}
              >
                {byokStatus.geminiTtsConfigured
                  ? `Aktif · ${byokStatus.geminiTtsMaskedKey ?? "Tersimpan"}`
                  : "Opsional"}
              </span>
            </div>
            <p className="max-w-3xl text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Pisahkan API Key suara dari AI pembuat video. Isi API Key Google Gemini (gratis di Google AI Studio) agar suara dubbing selalu natural dan sinkron kata — tidak jatuh ke suara sintesis bawaan OS meskipun AI Utama kamu memakai Custom Model, OpenRouter, atau OpenAI.
            </p>
          </div>

          <button
            type="button"
            onClick={() => openExternalUrl("https://aistudio.google.com/apikey")}
            className="ui-btn-secondary inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-medium cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Ambil Key Gratis
          </button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <KeyRound
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type={showVoiceKey ? "text" : "password"}
              value={voiceKeyInput}
              onChange={(e) => setVoiceKeyInput(e.target.value)}
              placeholder={
                byokStatus.geminiTtsConfigured
                  ? `Tersimpan (${byokStatus.geminiTtsMaskedKey}) — tempel key baru untuk mengganti`
                  : "AIza... (Opsional — khusus suara dubbing Gemini TTS)"
              }
              className="ui-input h-9 w-full rounded-md pr-9 pl-9 font-mono-num text-xs"
            />
            <button
              type="button"
              onClick={() => setShowVoiceKey((v) => !v)}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer"
              style={{ color: "var(--text-muted)" }}
              aria-label={showVoiceKey ? "Sembunyikan kunci suara" : "Tampilkan kunci suara"}
            >
              {showVoiceKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isTestingVoiceKey || (!voiceKeyInput.trim() && !byokStatus.geminiTtsConfigured)}
              onClick={handleTestVoiceKey}
              className="ui-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {isTestingVoiceKey && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Tes Kunci
            </button>
            <button
              type="button"
              disabled={isSavingVoiceKey || !voiceKeyInput.trim()}
              onClick={handleSaveVoiceKey}
              className="ui-btn-primary inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {isSavingVoiceKey && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan Kunci Suara
            </button>
            {byokStatus.geminiTtsConfigured && (
              <button
                type="button"
                onClick={handleDeleteVoiceKey}
                className="ui-btn-secondary flex h-9 w-9 items-center justify-center rounded-md cursor-pointer"
                style={{ color: "var(--danger)" }}
                title="Hapus kunci khusus suara"
                aria-label="Hapus kunci khusus suara"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {voiceTestResult && (
          <div
            className="flex items-start gap-2 rounded-md p-2.5 text-xs"
            style={{
              backgroundColor: voiceTestResult.ok ? "var(--success-soft)" : "var(--danger-soft)",
              border: `1px solid ${voiceTestResult.ok ? "var(--success)" : "var(--danger)"}`,
              color: voiceTestResult.ok ? "var(--success)" : "var(--danger)",
            }}
          >
            {voiceTestResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <div className="min-w-0">
              <span className="font-semibold">{voiceTestResult.message}</span>
              <span className="ml-1.5 font-mono-num text-[11px] opacity-80">
                ({voiceTestResult.latencyMs} ms)
              </span>
            </div>
          </div>
        )}

        {voiceErrorMsg && (
          <div
            className="rounded-md p-2.5 text-xs"
            style={{
              backgroundColor: "var(--danger-soft)",
              border: "1px solid var(--danger)",
              color: "var(--danger)",
            }}
          >
            {voiceErrorMsg}
          </div>
        )}

        {voiceSavedNotice && (
          <div
            className="rounded-md p-2.5 text-xs"
            style={{
              backgroundColor: "var(--success-soft)",
              border: "1px solid var(--success)",
              color: "var(--success)",
            }}
          >
            {voiceSavedNotice}
          </div>
        )}
      </div>
    </div>
  );

  if (mode === "onboarding") {
    return (
      <div className="ui-ambient-surface flex min-h-0 flex-1 overflow-y-auto px-6 py-10">
        {content}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        className="flex h-14 shrink-0 items-center justify-between gap-4 border-b px-6"
        style={{ backgroundColor: "var(--bg-panel)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2.5">
          {returnLabel && (
            <button
              type="button"
              onClick={onDone}
              className="ui-btn-secondary inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold cursor-pointer"
              style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {returnLabel}
            </button>
          )}
          <h1 className="text-base font-bold tracking-tight">Pengaturan Studio &amp; AI</h1>
          <span className="hidden text-xs sm:inline" style={{ color: "var(--text-muted)" }}>
            · Penyimpanan aman lokal
          </span>
        </div>

        <div
          className="flex items-center gap-1 rounded-lg p-0.5"
          style={{
            backgroundColor: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <button
            type="button"
            onClick={() => setSettingsTab("providers")}
            className="rounded-md px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: settingsTab === "providers" ? "var(--bg-panel)" : "transparent",
              color: settingsTab === "providers" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            Provider AI (BYOK)
          </button>
          <button
            type="button"
            onClick={() => setSettingsTab("brand")}
            className="rounded-md px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: settingsTab === "brand" ? "var(--bg-panel)" : "transparent",
              color: settingsTab === "brand" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            Brand Kit
          </button>
          <button
            type="button"
            onClick={() => setSettingsTab("skills")}
            className="rounded-md px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: settingsTab === "skills" ? "var(--bg-panel)" : "transparent",
              color: settingsTab === "skills" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            Gaya Animasi
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        {settingsTab === "skills" ? (
          <div className="w-full max-w-5xl">
            <MotionSkillsSettings />
          </div>
        ) : settingsTab === "brand" ? (
          <div className="w-full max-w-5xl">
            <BrandKitSettings />
          </div>
        ) : (
          content
        )}
      </div>
    </div>
  );
}
