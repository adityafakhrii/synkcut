import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Film,
  FolderOpen,
  HelpCircle,
  Layers,
  Loader2,
  Maximize2,
  Merge,
  Minimize2,
  Minus,
  Moon,
  Music,
  Palette,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Scissors,
  Shapes,
  Shield,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  AiMotionEngine,
  AiMotionSpec,
  AiMotionTheme,
  ByokStatus,
  CaptionPreset,
  FootageHudConfig,
  MotionPreset,
  SceneOverlay,
  SceneRole,
  SceneVisualSource,
  SynkcutProject,
  TransitionPreset,
} from "../types/scene";
import {
  AI_MOTION_ENGINES,
  createBreakdown3DPreset,
  createDefaultAiMotion,
} from "../engine/aiMotionPresets";
import { getProjectDurationMs, rebuildWordsFromScenes } from "../engine/sampleProject";
import {
  addSceneAfter,
  deleteScene,
  duplicateScene,
  mergeSceneWithNeighbor,
  normalizeProject,
  reorderScenes,
  resolveFootageHudDisplay,
  splitSceneAtTime,
  summarizeProjectDiff,
  updateSceneDuration,
  updateSceneRole,
} from "../engine/sceneOps";
import { renderProjectFrame } from "../engine/canvasRenderer";
import { clearDiorama3DCache } from "../engine/diorama3dRenderer";
import {
  ExportCancelledError,
  checkWebCodecsSupport,
  estimateExportSizeBytes,
  exportProjectToMp4,
} from "../engine/exportEngine";
import { verifyAndRepairProjectBeats } from "../engine/freeformPipeline";
import { buildRemotionProjectFiles } from "../engine/remotionExporter";
import {
  aiCopilotPatch,
  aiGenerate3dDiorama,
  aiGenerateBeatCodes,
  aiGenerateHyperframeVideo,
  aiPatchHyperframeVideo,
  aiPlanStoryboard,
  captureHyperframePoster,
  cancelHyperframeExport,
  checkSidecars,
  cutAudioSegment,
  ensureAudioPackAsset,
  exportRemotionProject,
  extractThumbnails,
  generateTtsAudio,
  getAudioPackCatalog,
  isTauriRuntime,
  listenExportProgress,
  listenGenerationProgress,
  pickExportSavePath,
  pickLocalAudio,
  pickLocalVideo,
  pickLocalVideos,
  pickRemotionExportFolder,
  probeMedia,
  resolveAutoRenderMedium,
  saveCoverPngFile,
  revealInExplorer,
  saveProject,
  toAssetUrl,
  type AudioPackCatalog,
  type ExportResult,
  type FootageInputItem,
  type MediaProbeInfo,
  type SidecarStatus,
  type StyleReferenceResult,
} from "../lib/tauriBridge";
import {
  loadBrandKit,
  readMascotFileAsDataUrl,
  saveBrandKit,
  type MascotMode,
} from "../lib/brandKit";
import AiMotionEditor from "./AiMotionEditor";
import AudioWaveformBar from "./AudioWaveformBar";
import DesignReferencePanel from "./DesignReferencePanel";
import HyperframeCanvas from "./HyperframeCanvas";
import { captureProjectPosterDataUrl } from "./ProjectPosterCanvas";
import { buildPlayableHyperframeHtml, isHyperframeProject } from "../engine/hyperframeRuntime";
import { formatGenerationDuration } from "../lib/friendlyError";

export type ManualDrawerTab = "visual" | "media" | "style" | "audio";

interface StudioViewProps {
  initialProject: SynkcutProject;
  byokStatus: ByokStatus;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onBackHome: () => void;
  onProjectSaved: () => void;
  initialManualOpen?: boolean;
  initialManualTab?: ManualDrawerTab;
  initialTimeMs?: number;
  generationDurationMs?: number;
}

interface DirectorLogItem {
  id: string;
  role: "user" | "assistant";
  text: string;
  changes?: string[];
  snapshotBefore?: SynkcutProject;
  reverted?: boolean;
  needsVoiceSync?: boolean;
}

const CAPTION_PRESETS: Array<{ id: CaptionPreset; label: string; sample: string }> = [
  { id: "bold_pop", label: "Bold Pop", sample: "KATA AKTIF TEBAL" },
  { id: "clean_minimal", label: "Clean Minimal", sample: "Bersih & rapi" },
  { id: "kinetic_punch", label: "Kinetic Punch", sample: "2 KATA BESAR" },
  { id: "luxury_editorial", label: "Luxury Editorial", sample: "Serif elegan" },
  { id: "neon_tech", label: "Neon Tech", sample: "Modern glow tipis" },
];

const MOTION_PRESETS: Array<{ id: MotionPreset; label: string }> = [
  { id: "zoom_punch", label: "Zoom Punch" },
  { id: "smooth_ken_burns", label: "Smooth Ken Burns" },
  { id: "shake_impact", label: "Shake Impact" },
  { id: "slide_reveal", label: "Slide Reveal" },
  { id: "static_clean", label: "Static Clean" },
];

const TRANSITION_PRESETS: Array<{ id: TransitionPreset; label: string }> = [
  { id: "hard_cut", label: "Hard Cut" },
  { id: "whip_pan", label: "Whip Pan" },
  { id: "pop_zoom", label: "Pop Zoom" },
  { id: "glitch_flash", label: "Glitch Flash" },
  { id: "smooth_crossfade", label: "Smooth Crossfade" },
];

const OVERLAY_PRESETS: Array<{ id: "none" | SceneOverlay["type"]; label: string }> = [
  { id: "none", label: "Tanpa Overlay" },
  { id: "hook_headline", label: "Hook Headline Card" },
  { id: "notification_banner", label: "Native Notification Banner" },
  { id: "promo_badge", label: "Promo / Callout Badge" },
  { id: "doodle_highlight", label: "Doodle Marker Highlight" },
  { id: "split_screen", label: "Split-Screen / B-Roll" },
];

const BGM_PRESETS = [
  { id: "upbeat_promo", label: "Upbeat Promo" },
  { id: "lofi_education", label: "Lo-Fi Edukasi" },
  { id: "cinematic_story", label: "Cinematic Story" },
  { id: "tech_modern", label: "Tech Modern" },
  { id: "trendy_funk", label: "Trendy Funk" },
  { id: "chill_aesthetic", label: "Chill Aesthetic" },
];

const ACCENT_SWATCHES = ["#38E59D", "#F59E0B", "#38BDF8", "#F43F5E", "#FFFFFF"];

function formatTimecode(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((ms % 1000) / 100);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatEta(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "Menghitung...";
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  if (totalSec < 60) return `${totalSec} dtk`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${secs}d`;
}

export default function StudioView({
  initialProject,
  byokStatus,
  theme,
  onToggleTheme,
  onBackHome,
  onProjectSaved,
  initialManualOpen = false,
  initialManualTab = "visual",
  initialTimeMs = 0,
  generationDurationMs,
}: StudioViewProps) {
  const [showGenBadge, setShowGenBadge] = useState(
    Boolean(generationDurationMs && generationDurationMs > 0)
  );
  const [project, setProject] = useState<SynkcutProject>(() => normalizeProject(initialProject));
  const [pastHistory, setPastHistory] = useState<SynkcutProject[]>([]);
  const [futureHistory, setFutureHistory] = useState<SynkcutProject[]>([]);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved");

  // Clean 2-Column Lovable Workspace State
  const [showManualDrawer, setShowManualDrawer] = useState(initialManualOpen);
  const [manualTab, setManualTab] = useState<ManualDrawerTab>(initialManualTab);

  // 1-Click Regenerate Modal State (supports Single Scene OR Full Video while keeping voiceover & footage!)
  const [showRegenModal, setShowRegenModal] = useState(false);
  const [regenScope, setRegenScope] = useState<"single" | "all">("single");
  const [regenMedium, setRegenMedium] = useState<
    "auto" | "interactive_editorial" | "hyperframe" | "3d_diorama" | "2d_freeform"
  >("auto");
  const [regenNote, setRegenNote] = useState("");
  const [isRegeneratingAll, setIsRegeneratingAll] = useState(false);
  const [regenStatusText, setRegenStatusText] = useState("");
  const [regenError, setRegenError] = useState<string | null>(null);
  const regenRunIdRef = useRef(0);
  const [studioStyleRef, setStudioStyleRef] = useState<StyleReferenceResult | null>(null);
  const [showStudioDesignEditor, setShowStudioDesignEditor] = useState(false);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(() => {
    const matched = initialProject.scenes.find(
      (s) => initialTimeMs >= s.startMs && initialTimeMs < s.endMs
    );
    return matched?.id || initialProject.scenes[0]?.id || "";
  });
  const [targetAllScenes, setTargetAllScenes] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false); // OFF by default for clean canvas hero
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  // Playback & Pro Studio UI state
  const [currentTimeMs, setCurrentTimeMs] = useState(initialTimeMs);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreenStage, setIsFullscreenStage] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [isSavingCover, setIsSavingCover] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  function showToast(msg: string) {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }

  // AI Director interactive feed (Hero Left Column)
  const [promptInput, setPromptInput] = useState("");
  const [isPatchingAi, setIsPatchingAi] = useState(false);
  const [directorLog, setDirectorLog] = useState<DirectorLogItem[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const directorPromptRef = useRef<HTMLTextAreaElement | null>(null);
  const footageHudHeadlineInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = directorPromptRef.current;
    if (!el) return;
    el.style.height = "auto";
    const minH = 52;
    const maxH = 190;
    const nextH = Math.min(maxH, Math.max(minH, el.scrollHeight));
    el.style.height = `${nextH}px`;
    el.style.overflowY = el.scrollHeight > maxH ? "auto" : "hidden";
  }, [promptInput]);

  // Diagnostics (surfaced quietly inside Export Modal)
  const [webCodecs, setWebCodecs] = useState({ supported: false, avcSupported: false });
  const [sidecarStatus, setSidecarStatus] = useState<SidecarStatus | null>(null);

  // Local media state
  const [footagePath, setFootagePath] = useState<string | null>(
    initialProject.scenes.find((s) => s.media.path)?.media.path ?? null
  );
  const [footageProbe, setFootageProbe] = useState<MediaProbeInfo | null>(null);
  const [clipProbes, setClipProbes] = useState<Record<string, MediaProbeInfo>>({});
  const [footageThumbs, setFootageThumbs] = useState<string[]>([]);
  const [audioPath, setAudioPath] = useState<string | null>(initialProject.voiceover.audioPath);
  const [generateDemoAudio, setGenerateDemoAudio] = useState(false);
  const [isGeneratingTts, setIsGeneratingTts] = useState(false);
  const [isCuttingSceneAudio, setIsCuttingSceneAudio] = useState(false);
  const [lastSplitPair, setLastSplitPair] = useState<[string, string] | null>(null);
  const [seekTick, setSeekTick] = useState(0);

  // Keep studio audio player & waveform in sync whenever voiceover.audioPath changes (e.g. ripple-delete cut or Ctrl+Z Undo)
  useEffect(() => {
    setAudioPath(project.voiceover.audioPath ?? null);
  }, [project.voiceover.audioPath]);

  // Bottom Scene Strip drag-drop
  const [draggedSceneIdx, setDraggedSceneIdx] = useState<number | null>(null);
  const [dragOverSceneIdx, setDragOverSceneIdx] = useState<number | null>(null);

  // Audio Pack (12 SFX & 6 BGM)
  const [audioCatalog, setAudioCatalog] = useState<AudioPackCatalog>({ sfx: [], bgm: [] });
  const [bgmAssetUrl, setBgmAssetUrl] = useState<string | null>(null);
  const [isAuditioningBgm, setIsAuditioningBgm] = useState(false);
  const [auditioningSfxId, setAuditioningSfxId] = useState<string | null>(null);

  // Export state
  const [resolution, setResolution] = useState<"1080p" | "720p">("1080p");
  const [exportFps, setExportFps] = useState<30 | 60>(30);
  const [isExporting, setIsExporting] = useState(false);
  const [isCancellingExport, setIsCancellingExport] = useState(false);
  const [exportStage, setExportStage] = useState<"idle" | "init" | "encoding" | "muxing" | "done">(
    "idle"
  );
  const [exportPct, setExportPct] = useState(0);
  const [exportMessage, setExportMessage] = useState("");
  const [exportElapsedMs, setExportElapsedMs] = useState(0);
  const [exportEtaMs, setExportEtaMs] = useState<number | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [isExportingRemotion, setIsExportingRemotion] = useState(false);
  const [remotionExportDir, setRemotionExportDir] = useState<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const exportRunIdRef = useRef(0);
  const exportStartedAtRef = useRef(0);
  const exportPctRef = useRef(0);
  exportPctRef.current = exportPct;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoPoolRef = useRef<Record<string, HTMLVideoElement | null>>({});
  const lastPlaySceneIdRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);
  const sfxCacheRef = useRef<Record<string, string>>({});
  const lastTriggeredSceneIdRef = useRef<string | null>(null);
  const scrubBarRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number>(0);
  const isFirstRenderRef = useRef(true);
  const isScrubbingRef = useRef(false);

  const totalDurationMs = useMemo(() => Math.max(1000, getProjectDurationMs(project)), [project]);

  const activeScene = useMemo(() => {
    const byId = project.scenes.find((s) => s.id === selectedSceneId);
    return byId ?? project.scenes[0] ?? null;
  }, [project.scenes, selectedSceneId]);

  // Keep selectedSceneId & audioPath synced cleanly whenever project structure updates
  useEffect(() => {
    if (project.scenes.length > 0 && !project.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(project.scenes[0].id);
    }
  }, [project.scenes, selectedSceneId]);

  useEffect(() => {
    const nextAudio = project.voiceover?.audioPath ?? null;
    if (nextAudio !== audioPath) {
      setAudioPath(nextAudio);
      if (nextAudio) setGenerateDemoAudio(false);
    }
  }, [project.voiceover?.audioPath, audioPath]);

  const activeSceneIndex = useMemo(() => {
    if (!activeScene) return 0;
    const idx = project.scenes.findIndex((s) => s.id === activeScene.id);
    return idx >= 0 ? idx : 0;
  }, [project.scenes, activeScene]);

  const projectClipPaths = useMemo(() => {
    const set = new Set<string>();
    for (const lib of project.footageLibrary ?? []) {
      if (lib.path) set.add(lib.path);
    }
    for (const s of project.scenes) {
      if (s.media?.path) set.add(s.media.path);
      if (s.media?.secondaryPath) set.add(s.media.secondaryPath);
    }
    if (footagePath) set.add(footagePath);
    return Array.from(set);
  }, [project.scenes, project.footageLibrary, footagePath]);

  const hasAnyFootage = projectClipPaths.length > 0;
  const hasAnyMotion = project.scenes.some((s) => s.visualSource === "motion");

  const activeProviderInfo = byokStatus.providers[byokStatus.activeProvider];
  const activeByokOk = activeProviderInfo?.configured;
  const providerName =
    byokStatus.activeProvider === "gemini"
      ? "Gemini"
      : byokStatus.activeProvider === "openai"
        ? "OpenAI"
        : byokStatus.activeProvider === "openrouter"
          ? "OpenRouter"
          : "Custom";
  const activeModelShort = activeProviderInfo?.model
    ? activeProviderInfo.model.split("/").pop() || activeProviderInfo.model
    : "";
  const providerLabel = activeModelShort ? `${providerName} · ${activeModelShort}` : providerName;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [directorLog, isPatchingAi]);

  function commitProjectChange(
    updater: (prev: SynkcutProject) => SynkcutProject,
    recordHistory = true
  ) {
    setProject((prev) => {
      const rawNext = updater(prev);
      const next = normalizeProject(rawNext, prev);
      if (recordHistory) {
        setPastHistory((h) => [...h.slice(-24), prev]);
        setFutureHistory([]);
      }
      return next;
    });
  }

  function handleUndo() {
    if (pastHistory.length === 0) return;
    const previous = pastHistory[pastHistory.length - 1];
    setPastHistory((h) => h.slice(0, -1));
    setFutureHistory((f) => [project, ...f.slice(0, 24)]);
    setLastSplitPair(null);
    setProject(previous);
  }

  function handleRedo() {
    if (futureHistory.length === 0) return;
    const next = futureHistory[0];
    setFutureHistory((f) => f.slice(1));
    setPastHistory((h) => [...h.slice(-24), project]);
    setLastSplitPair(null);
    setProject(next);
  }

  // Native desktop keyboard shortcuts (Space, Ctrl+Z, Ctrl+Y, Left/Right, Ctrl+Shift+J for JSON)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setShowJsonModal((v) => !v);
        return;
      }

      if (isEditingText || showExportModal || showJsonModal) return;

      if (e.key === "Escape" && (isFullscreenStage || showShortcutsModal)) {
        setIsFullscreenStage(false);
        setShowShortcutsModal(false);
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === "?") {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
      } else if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setIsMuted((m) => !m);
      } else if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        handleStepScene(-1);
      } else if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        handleStepScene(1);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))
      ) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentTimeMs((t) => Math.max(0, t - 250));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentTimeMs((t) => Math.min(totalDurationMs, t + 250));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showExportModal,
    showJsonModal,
    isFullscreenStage,
    showShortcutsModal,
    totalDurationMs,
    pastHistory.length,
    futureHistory.length,
    currentTimeMs,
    project,
  ]);

  useEffect(() => {
    return () => {
      clearDiorama3DCache();
    };
  }, []);

  // Debounced auto-save
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    setSaveState("dirty");
    const timer = window.setTimeout(async () => {
      setSaveState("saving");
      try {
        let toSave = project;
        if (!isHyperframeProject(project)) {
          const poster = captureProjectPosterDataUrl(project, 1000);
          if (poster) {
            toSave = { ...project, meta: { ...project.meta, posterDataUrl: poster } };
          }
        }
        await saveProject(toSave);
        setSaveState("saved");
        onProjectSaved();
      } catch (err) {
        console.error("Gagal menyimpan proyek otomatis:", err);
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [project, onProjectSaved]);

  // Diagnostics, Audio Pack catalog & export listener
  useEffect(() => {
    checkWebCodecsSupport().then(setWebCodecs);
    checkSidecars().then(setSidecarStatus);
    getAudioPackCatalog().then(setAudioCatalog).catch(() => {});

    let unlisten: (() => void) | null = null;
    listenExportProgress((ev) => {
      setExportPct(ev.percent);
      setExportMessage(ev.message);
      if (
        ev.stage === "init" ||
        ev.stage === "encoding" ||
        ev.stage === "muxing" ||
        ev.stage === "done"
      ) {
        setExportStage(ev.stage);
      }
      if (exportStartedAtRef.current > 0 && ev.percent > 3 && ev.percent < 99.5) {
        const elapsed = Date.now() - exportStartedAtRef.current;
        setExportElapsedMs(elapsed);
        const estTotal = elapsed / (ev.percent / 100);
        setExportEtaMs(Math.max(500, Math.round(estTotal - elapsed)));
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
      if (auditionAudioRef.current) {
        auditionAudioRef.current.pause();
        auditionAudioRef.current = null;
      }
    };
  }, []);

  // Keep elapsed & ETA live during native HyperFrames/FFmpeg export so UI never looks frozen
  useEffect(() => {
    if (!isExporting) return;
    const timer = window.setInterval(() => {
      if (exportStartedAtRef.current <= 0) return;
      const elapsed = Date.now() - exportStartedAtRef.current;
      setExportElapsedMs(elapsed);
      const pct = exportPctRef.current;
      if (pct >= 4 && pct < 99.5) {
        const estTotal = elapsed / (pct / 100);
        setExportEtaMs(Math.max(500, Math.round(estTotal - elapsed)));
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [isExporting]);

  // Resolve cached BGM WAV asset whenever preset changes
  useEffect(() => {
    let cancelled = false;
    const preset = project.globalStyle.bgm.preset;
    if (auditionAudioRef.current) {
      auditionAudioRef.current.pause();
      auditionAudioRef.current = null;
      setIsAuditioningBgm(false);
    }
    if (!preset || preset === "none" || !isTauriRuntime()) {
      setBgmAssetUrl(null);
      return;
    }
    ensureAudioPackAsset("bgm", preset)
      .then((path) => {
        if (!cancelled) {
          setBgmAssetUrl(path ? toAssetUrl(path) : null);
        }
      })
      .catch(() => {
        if (!cancelled) setBgmAssetUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [project.globalStyle.bgm.preset]);

  // Live BGM volume with Auto-Ducking under voiceover
  useEffect(() => {
    const bgmEl = bgmAudioRef.current;
    if (!bgmEl) return;
    const rawVol = project.globalStyle.bgm.volume ?? 0.24;
    const ducked = audioPath && project.globalStyle.bgm.autoDucking ? rawVol * 0.35 : rawVol;
    bgmEl.volume = Math.max(0, Math.min(1, ducked));
  }, [project.globalStyle.bgm.volume, project.globalStyle.bgm.autoDucking, audioPath, bgmAssetUrl]);

  const currentPlayScene = useMemo(() => {
    return (
      project.scenes.find((s) => currentTimeMs >= s.startMs && currentTimeMs < s.endMs) ??
      project.scenes[project.scenes.length - 1] ??
      null
    );
  }, [project.scenes, currentTimeMs]);

  // Keep selected scene synced with the playhead so top badge, Atur Manual, and AI Director always match what's on screen!
  useEffect(() => {
    if (currentPlayScene?.id && currentPlayScene.id !== selectedSceneId) {
      setSelectedSceneId(currentPlayScene.id);
    }
  }, [currentPlayScene?.id]);

  const activeMediaPath =
    currentPlayScene?.visualSource === "motion"
      ? null
      : currentPlayScene?.media?.path || footagePath;
  const activeSecondaryPath = currentPlayScene?.media?.secondaryPath || null;

  // Seamless Multi-Clip Pool Sync + Render 9:16 preview frame (supports Hybrid HyperFrames + B-Roll!)
  useEffect(() => {
    const isHf = isHyperframeProject(project);
    const isFootageNow = currentPlayScene?.visualSource !== "motion" && Boolean(activeMediaPath);
    if (isHf && !isFootageNow) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const videoEl = activeMediaPath ? (videoPoolRef.current[activeMediaPath] ?? null) : null;
    const secVideoEl = activeSecondaryPath
      ? (videoPoolRef.current[activeSecondaryPath] ?? null)
      : null;

    const sceneChanged = currentPlayScene?.id !== lastPlaySceneIdRef.current;

    if (isPlaying && sceneChanged) {
      lastPlaySceneIdRef.current = currentPlayScene?.id ?? null;

      // Pause any inactive pool videos so audio/decoder resources stay clean
      for (const [p, el] of Object.entries(videoPoolRef.current)) {
        if (!el) continue;
        if (p !== activeMediaPath && p !== activeSecondaryPath) {
          if (!el.paused) el.pause();
        }
      }

      if (videoEl && currentPlayScene && videoEl.readyState >= 1 && videoEl.duration > 0) {
        const keepClipAud = Boolean(currentPlayScene.media?.keepAudio);
        videoEl.muted = !keepClipAud;
        videoEl.volume = keepClipAud
          ? Math.max(0, Math.min(1, currentPlayScene.media?.audioVolume ?? 0.35))
          : 0;
        const localSec =
          Math.max(
            0,
            currentTimeMs - currentPlayScene.startMs + (currentPlayScene.media?.trimStartMs ?? 0)
          ) / 1000;
        const targetSec = localSec % videoEl.duration;
        if (Math.abs(videoEl.currentTime - targetSec) > 0.08) {
          videoEl.currentTime = targetSec;
        }
        videoEl.play().catch(() => {});
      }

      if (secVideoEl && currentPlayScene && secVideoEl.readyState >= 1 && secVideoEl.duration > 0) {
        const localSec = Math.max(0, currentTimeMs - currentPlayScene.startMs) / 1000;
        const targetSec = localSec % secVideoEl.duration;
        if (Math.abs(secVideoEl.currentTime - targetSec) > 0.08) {
          secVideoEl.currentTime = targetSec;
        }
        secVideoEl.play().catch(() => {});
      }
    } else if (!isPlaying) {
      lastPlaySceneIdRef.current = null;
      if (videoEl && activeMediaPath && videoEl.readyState >= 2 && videoEl.duration > 0) {
        const localSec =
          Math.max(
            0,
            currentTimeMs -
              (currentPlayScene?.startMs ?? 0) +
              (currentPlayScene?.media?.trimStartMs ?? 0)
          ) / 1000;
        const targetSec = localSec % videoEl.duration;
        if (Math.abs(videoEl.currentTime - targetSec) > 0.04) {
          videoEl.currentTime = targetSec;
        }
      }
      if (secVideoEl && activeSecondaryPath && secVideoEl.readyState >= 2 && secVideoEl.duration > 0) {
        const localSec = Math.max(0, currentTimeMs - (currentPlayScene?.startMs ?? 0)) / 1000;
        const targetSec = localSec % secVideoEl.duration;
        if (Math.abs(secVideoEl.currentTime - targetSec) > 0.04) {
          secVideoEl.currentTime = targetSec;
        }
      }
    }

    renderProjectFrame(ctx, project, currentTimeMs, {
      videoElement: videoEl,
      secondaryVideoElement: secVideoEl,
      showSafeZone,
      isPreviewPaused: !isPlaying,
    });
  }, [
    project,
    currentTimeMs,
    showSafeZone,
    activeMediaPath,
    activeSecondaryPath,
    isPlaying,
    currentPlayScene,
    seekTick,
  ]);

  // Playback loop + audio-master clock lock (zero drift, throttled ~30fps UI updates, clean loop restart!)
  useEffect(() => {
    const audioEl = audioRef.current;
    const bgmEl = bgmAudioRef.current;
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      for (const el of Object.values(videoPoolRef.current)) {
        el?.pause();
      }
      audioEl?.pause();
      bgmEl?.pause();
      lastTriggeredSceneIdRef.current = null;
      lastPlaySceneIdRef.current = null;
      return;
    }

    if (auditionAudioRef.current) {
      auditionAudioRef.current.pause();
      auditionAudioRef.current = null;
      setIsAuditioningBgm(false);
    }

    const activeVideoEl = activeMediaPath ? (videoPoolRef.current[activeMediaPath] ?? null) : null;
    const secVideoEl = activeSecondaryPath
      ? (videoPoolRef.current[activeSecondaryPath] ?? null)
      : null;

    if (activeVideoEl && currentPlayScene) {
      if (activeVideoEl.duration > 0) {
        const localSec =
          Math.max(
            0,
            currentTimeMs - currentPlayScene.startMs + (currentPlayScene.media?.trimStartMs ?? 0)
          ) / 1000;
        activeVideoEl.currentTime = localSec % activeVideoEl.duration;
      }
      activeVideoEl.play().catch(() => {});
      lastPlaySceneIdRef.current = currentPlayScene.id;
    }
    if (secVideoEl) {
      secVideoEl.play().catch(() => {});
    }
    if (audioEl && audioPath) {
      audioEl.playbackRate = playbackRate;
      audioEl.muted = isMuted;
      const targetAudioSec = currentTimeMs / 1000;
      if (Math.abs(audioEl.currentTime - targetAudioSec) > 0.12) {
        audioEl.currentTime = Math.min(targetAudioSec, audioEl.duration || targetAudioSec);
      }
      audioEl.play().catch(() => {});
    }
    if (bgmEl && bgmAssetUrl) {
      bgmEl.playbackRate = playbackRate;
      bgmEl.muted = isMuted;
      const targetBgmSec = (currentTimeMs / 1000) % (bgmEl.duration || 8);
      if (Math.abs(bgmEl.currentTime - targetBgmSec) > 0.25) {
        bgmEl.currentTime = targetBgmSec;
      }
      bgmEl.play().catch(() => {});
    }

    let playheadMs = currentTimeMs;
    lastFrameTsRef.current = performance.now();
    let lastReactCommitTs = 0;

    const tick = (now: number) => {
      const delta = Math.min(100, Math.max(0, now - lastFrameTsRef.current)) * playbackRate;
      lastFrameTsRef.current = now;

      // Lock directly to real <audio> hardware clock whenever voiceover is actively playing!
      if (audioEl && audioPath && !audioEl.paused && !audioEl.ended && audioEl.currentTime > 0) {
        const audioMs = audioEl.currentTime * 1000;
        if (Math.abs(audioMs - playheadMs) > 45) {
          playheadMs = audioMs;
        } else {
          playheadMs += delta;
        }
      } else {
        playheadMs += delta;
      }

      if (playheadMs >= totalDurationMs) {
        playheadMs = 0;
        for (const el of Object.values(videoPoolRef.current)) {
          if (el) el.currentTime = 0;
        }
        if (audioEl && audioPath) {
          audioEl.currentTime = 0;
          audioEl.play().catch(() => {});
        }
        if (bgmEl && bgmAssetUrl) {
          bgmEl.currentTime = 0;
          bgmEl.play().catch(() => {});
        }
        lastTriggeredSceneIdRef.current = null;
        lastPlaySceneIdRef.current = null;
        setCurrentTimeMs(0);
        lastReactCommitTs = now;
      } else if (now - lastReactCommitTs >= 31) {
        // Throttle full React tree updates to ~32fps (avoids 144Hz main-thread thrashing!)
        lastReactCommitTs = now;
        setCurrentTimeMs(playheadMs);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, totalDurationMs, audioPath, bgmAssetUrl, playbackRate, isMuted]);

  // Keep live audio/video playbackRate & mute state synced immediately while playing
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.muted = isMuted;
    }
    if (bgmAudioRef.current) {
      bgmAudioRef.current.playbackRate = playbackRate;
      bgmAudioRef.current.muted = isMuted;
    }
    for (const el of Object.values(videoPoolRef.current)) {
      if (el) {
        el.playbackRate = playbackRate;
      }
    }
  }, [playbackRate, isMuted]);

  // Timed SFX trigger during live preview
  useEffect(() => {
    if (!isPlaying || isMuted || !currentPlayScene || !isTauriRuntime()) return;
    if (lastTriggeredSceneIdRef.current === currentPlayScene.id) return;
    lastTriggeredSceneIdRef.current = currentPlayScene.id;

    const sfx = currentPlayScene.sfx[0];
    if (!sfx?.preset || sfx.preset === "none") return;

    const cached = sfxCacheRef.current[sfx.preset];
    const playUrl = (url: string) => {
      const a = new Audio(url);
      a.volume = Math.max(0.05, Math.min(1, sfx.volume ?? 0.65));
      a.play().catch(() => {});
    };

    if (cached) {
      playUrl(cached);
    } else {
      ensureAudioPackAsset("sfx", sfx.preset)
        .then((path) => {
          if (!path) return;
          const url = toAssetUrl(path);
          sfxCacheRef.current[sfx.preset] = url;
          playUrl(url);
        })
        .catch(() => {});
    }
  }, [isPlaying, currentPlayScene]);

  // Scrub bar pointer handlers
  function updateTimeFromClientX(clientX: number) {
    const el = scrubBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const nextMs = Math.round(ratio * totalDurationMs);
    setCurrentTimeMs(nextMs);
    const matching = project.scenes.find((s) => nextMs >= s.startMs && nextMs < s.endMs);
    if (matching) setSelectedSceneId(matching.id);
  }

  function handleScrubPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    setIsPlaying(false);
    isScrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateTimeFromClientX(e.clientX);
  }

  function handleScrubPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!isScrubbingRef.current) return;
    updateTimeFromClientX(e.clientX);
  }

  function handleScrubPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    isScrubbingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  }

  /* ---------------- Scene & Media Actions ---------------- */

  async function handlePickFootage(scope: "active" | "all" = "active", logToChat = false) {
    if (isTauriRuntime()) {
      const picked = await pickLocalVideo();
      if (!picked) return;
      const before = project;
      setFootagePath(picked);
      const nextProj: SynkcutProject = {
        ...before,
        scenes: before.scenes.map((s) =>
          scope === "all" || s.id === activeScene?.id
            ? {
                ...s,
                visualSource: "footage",
                media: {
                  ...s.media,
                  path: picked,
                  trimStartMs: scope === "active" ? 0 : s.media.trimStartMs,
                },
              }
            : s
        ),
      };
      commitProjectChange(() => nextProj);
      if (logToChat) {
        const name = picked.split(/[\\/]/).pop() || "video";
        pushDirectorMessage(
          "assistant",
          `Klip "${name}" dipasang ke ${scope === "all" ? "semua scene" : `Scene ${activeSceneIndex + 1}`}.`,
          {
            changes: [`Visual → ${name}`],
            snapshotBefore: before,
          }
        );
      }
      try {
        const info = await probeMedia(picked);
        setFootageProbe(info);
        setClipProbes((prev) => ({ ...prev, [picked]: info }));
        const thumbs = await extractThumbnails(picked, 2);
        setFootageThumbs(thumbs);
        const clipName = picked.split(/[\\/]/).pop() || "clip.mp4";
        commitProjectChange((prev) => {
          const existing = prev.footageLibrary ?? [];
          if (existing.some((c) => c.path === picked)) return prev;
          return {
            ...prev,
            footageLibrary: [
              ...existing,
              {
                path: picked,
                fileName: clipName,
                durationMs: info.durationMs,
                width: info.width,
                height: info.height,
              },
            ],
          };
        }, false);
      } catch (err) {
        console.error(err);
      }
    } else {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "video/mp4,video/webm,video/quicktime";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        const url = URL.createObjectURL(file);
        const before = project;
        setFootagePath(url);
        const nextProj: SynkcutProject = {
          ...before,
          scenes: before.scenes.map((s) =>
            scope === "all" || s.id === activeScene?.id
              ? { ...s, visualSource: "footage", media: { ...s.media, path: url, trimStartMs: 0 } }
              : s
          ),
        };
        commitProjectChange(() => nextProj);
        if (logToChat) {
          pushDirectorMessage("assistant", `Klip "${file.name}" dipasang ke scene aktif.`, {
            changes: [`Visual → ${file.name}`],
            snapshotBefore: before,
          });
        }
      };
      input.click();
    }
  }

  function assignClipToActiveScene(clipPath: string) {
    if (!activeScene) return;
    commitProjectChange((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === activeScene.id
          ? { ...s, visualSource: "footage", media: { ...s.media, path: clipPath, trimStartMs: 0 } }
          : s
      ),
    }));
  }

  function updateActiveSceneTrimStart(trimMs: number) {
    if (!activeScene) return;
    commitProjectChange(
      (prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.id === activeScene.id
            ? { ...s, media: { ...s.media, trimStartMs: Math.max(0, Math.round(trimMs)) } }
            : s
        ),
      }),
      false
    );
  }

  function setActiveSceneVisualSource(source: SceneVisualSource) {
    if (!activeScene) return;
    commitProjectChange((prev) => ({
      ...prev,
      version: source === "motion" ? "1.1" : prev.version,
      scenes: prev.scenes.map((s) => {
        if (s.id !== activeScene.id) return s;
        if (source === "motion") {
          return {
            ...s,
            visualSource: "motion",
            aiMotion: s.aiMotion ?? createDefaultAiMotion("flow_diagram", "carbon", s.text),
          };
        }
        return { ...s, visualSource: "footage" };
      }),
    }));
  }

  function updateActiveSceneAiMotion(nextSpec: AiMotionSpec, recordHistory = false) {
    if (!activeScene) return;
    commitProjectChange(
      (prev) => ({
        ...prev,
        version: "1.1",
        scenes: prev.scenes.map((s) =>
          s.id === activeScene.id ? { ...s, visualSource: "motion", aiMotion: nextSpec } : s
        ),
      }),
      recordHistory
    );
  }

  function applyAiMotionThemeToAll(themeOverride?: AiMotionTheme) {
    const activeTheme = themeOverride ?? activeScene?.aiMotion?.theme;
    if (!activeTheme) return;
    commitProjectChange((prev) => ({
      ...prev,
      version: "1.1",
      scenes: prev.scenes.map((s) =>
        s.visualSource === "motion" && s.aiMotion
          ? { ...s, aiMotion: { ...s.aiMotion, theme: activeTheme } }
          : s
      ),
    }));
  }

  function fillAllScenesWithSmartAiMotion(themeChoice: AiMotionTheme = "carbon") {
    const before = project;
    const cycleEngines: AiMotionEngine[] = [
      "flow_diagram",
      "motion_chart",
      "tech_cards",
      "stick_figure",
    ];
    const next: SynkcutProject = {
      ...before,
      version: "1.1",
      scenes: before.scenes.map((s, idx) => {
        const lower = s.text.toLowerCase();
        const eng: AiMotionEngine =
          lower.includes("3d") || lower.includes("smartphone") || lower.includes("laptop")
            ? "breakdown_3d"
            : lower.includes("%") || lower.includes("angka") || lower.includes("grafik")
              ? "motion_chart"
              : lower.includes("analogi") || lower.includes("cerita") || lower.includes("seperti")
                ? "stick_figure"
                : cycleEngines[idx % cycleEngines.length];
        return {
          ...s,
          visualSource: "motion",
          aiMotion: createDefaultAiMotion(eng, themeChoice, s.text),
          motion: { preset: "static_clean", intensity: 0.4 },
          overlays: [],
        };
      }),
    };
    commitProjectChange(() => next);
    setCurrentTimeMs(Math.min(next.scenes[0]?.endMs ? next.scenes[0].endMs * 0.65 : 1800, totalDurationMs));
    pushDirectorMessage(
      "assistant",
      `Semua ${next.scenes.length} scene diisi AI Motion otomatis (Diagram, Chart, Kartu & Stick-Figure) — 0 token.`,
      {
        changes: summarizeProjectDiff(before, next),
        snapshotBefore: before,
      }
    );
  }

  function handleReorderScene(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx) return;
    const movedId = project.scenes[fromIdx]?.id;
    const next = reorderScenes(project, fromIdx, toIdx);
    commitProjectChange(() => next);
    if (movedId) {
      setSelectedSceneId(movedId);
      const relocated = next.scenes.find((s) => s.id === movedId);
      if (relocated) setCurrentTimeMs(relocated.startMs);
    }
  }

  function handleAddScene(role: SceneRole = "body") {
    const { project: next, newSceneId } = addSceneAfter(project, activeScene?.id, role);
    commitProjectChange(() => next);
    setSelectedSceneId(newSceneId);
    const created = next.scenes.find((s) => s.id === newSceneId);
    if (created) setCurrentTimeMs(created.startMs);
    showToast("Bagian baru ditambahkan");
  }

  function handleSplitAtPlayhead() {
    const { project: next, firstSceneId, newSceneId } = splitSceneAtTime(project, currentTimeMs);
    if (!newSceneId || !firstSceneId) {
      showToast("Geser playhead ke tengah bagian (>1,6 detik) untuk memotong");
      return;
    }
    commitProjectChange(() => next);
    setSelectedSceneId(newSceneId);
    setLastSplitPair([firstSceneId, newSceneId]);
    showToast(`Bagian dipotong di ${formatTimecode(currentTimeMs)} · klik Batal Split untuk gabung lagi`);
  }

  function handleCancelLastSplit() {
    if (!lastSplitPair) return;
    const [firstId, secondId] = lastSplitPair;
    const hasBoth =
      project.scenes.some((s) => s.id === firstId) &&
      project.scenes.some((s) => s.id === secondId);
    if (!hasBoth) {
      setLastSplitPair(null);
      handleUndo();
      return;
    }
    const { project: merged, mergedSceneId } = mergeSceneWithNeighbor(project, secondId, "prev");
    if (!mergedSceneId) {
      setLastSplitPair(null);
      return;
    }
    commitProjectChange(() => merged);
    setSelectedSceneId(mergedSceneId);
    setLastSplitPair(null);
    showToast("Potongan dibatalkan dan adegan digabung kembali");
  }

  function handleMergeScene(sceneId: string) {
    if (project.scenes.length <= 1) return;
    const idx = project.scenes.findIndex((s) => s.id === sceneId);
    const dir: "prev" | "next" = idx > 0 ? "prev" : "next";
    const { project: merged, mergedSceneId } = mergeSceneWithNeighbor(project, sceneId, dir);
    if (!mergedSceneId) return;
    commitProjectChange(() => merged);
    setSelectedSceneId(mergedSceneId);
    setLastSplitPair(null);
    showToast("Adegan berhasil digabungkan kembali");
  }

  function handleStepScene(dir: -1 | 1) {
    if (project.scenes.length === 0) return;
    const nextIdx = Math.max(0, Math.min(project.scenes.length - 1, activeSceneIndex + dir));
    const target = project.scenes[nextIdx];
    if (!target) return;
    setSelectedSceneId(target.id);
    setCurrentTimeMs(target.startMs);
    if (audioRef.current && audioPath) {
      audioRef.current.currentTime = Math.min(
        target.startMs / 1000,
        audioRef.current.duration || target.startMs / 1000
      );
    }
  }

  async function handleBatchAddBroll() {
    if (!isTauriRuntime()) return;
    const paths = await pickLocalVideos();
    if (paths.length === 0) return;
    const added: Array<{ path: string; fileName: string; durationMs: number }> = [];
    for (const p of paths) {
      if ((project.footageLibrary ?? []).some((c) => c.path === p)) continue;
      const info = await probeMedia(p).catch(() => ({ durationMs: 10000 }));
      added.push({
        path: p,
        fileName: p.split(/[\\/]/).pop() || "broll.mp4",
        durationMs: info.durationMs || 10000,
      });
    }
    if (added.length > 0) {
      commitProjectChange((prev) => ({
        ...prev,
        footageLibrary: [...(prev.footageLibrary ?? []), ...added],
      }));
      showToast(`${added.length} klip B-Roll ditambahkan ke Rak Media`);
    }
  }

  async function handleSaveCoverPng() {
    if (isSavingCover) return;
    setIsSavingCover(true);
    try {
      let dataUrl: string | null = null;
      const isFootageShowing =
        currentPlayScene?.visualSource !== "motion" && Boolean(activeMediaPath);
      if (isHyperframeProject(project) && !isFootageShowing && isTauriRuntime()) {
        const html = buildPlayableHyperframeHtml(project, "./vendor/");
        dataUrl = await captureHyperframePoster({
          html,
          timeSec: Math.max(0.1, currentTimeMs / 1000),
        });
      } else if (canvasRef.current) {
        dataUrl = canvasRef.current.toDataURL("image/png");
      }
      if (!dataUrl) {
        showToast("Belum bisa mengambil gambar cover saat ini");
        return;
      }
      const safeName = (project.meta.name || "synkcut")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 40);
      const savedPath = await saveCoverPngFile(dataUrl, `${safeName}_cover.png`);
      if (!savedPath) return;
      showToast("Cover PNG berhasil disimpan");
    } catch {
      showToast("Gagal menyimpan cover thumbnail");
    } finally {
      setIsSavingCover(false);
    }
  }

  function handleDuplicateScene(sceneId: string) {
    const { project: next, newSceneId } = duplicateScene(project, sceneId);
    commitProjectChange(() => next);
    setSelectedSceneId(newSceneId);
    const created = next.scenes.find((s) => s.id === newSceneId);
    if (created) setCurrentTimeMs(created.startMs);
  }

  async function handleDeleteScene(sceneId: string) {
    if (project.scenes.length <= 1 || isCuttingSceneAudio) return;
    const idx = project.scenes.findIndex((s) => s.id === sceneId);
    if (idx < 0) return;
    const target = project.scenes[idx];
    const currentAudio = project.voiceover?.audioPath || audioPath;

    setIsPlaying(false);
    let nextAudioPath: string | null | undefined = undefined;
    let audioWasCut = false;

    if (currentAudio && isTauriRuntime()) {
      setIsCuttingSceneAudio(true);
      try {
        const cutRes = await cutAudioSegment({
          audioPath: currentAudio,
          startMs: target.startMs,
          endMs: target.endMs,
        });
        nextAudioPath = cutRes.audioPath;
        audioWasCut = true;
      } catch (err) {
        console.warn("[Synkcut] Gagal memotong audio scene, menghapus scene visual saja:", err);
      } finally {
        setIsCuttingSceneAudio(false);
      }
    }

    const next = deleteScene(
      project,
      sceneId,
      audioWasCut ? { newAudioPath: nextAudioPath } : undefined
    );
    commitProjectChange(() => next);
    setLastSplitPair(null);
    const fallback = next.scenes[Math.max(0, Math.min(idx, next.scenes.length - 1))];
    if (fallback) {
      setSelectedSceneId(fallback.id);
      setCurrentTimeMs(fallback.startMs);
      if (audioRef.current) {
        audioRef.current.currentTime = fallback.startMs / 1000;
      }
    }
    showToast(
      audioWasCut
        ? "Scene beserta suaranya dihapus (Ctrl+Z untuk batalkan)"
        : "Scene dihapus (Ctrl+Z untuk batalkan)"
    );
  }

  function handleAdjustSceneDuration(sceneId: string, deltaMs: number) {
    const scene = project.scenes.find((s) => s.id === sceneId);
    if (!scene) return;
    const nextDur = Math.max(1000, Math.min(15000, scene.endMs - scene.startMs + deltaMs));
    const next = updateSceneDuration(project, sceneId, nextDur);
    commitProjectChange(() => next);
  }

  function handleChangeSceneRole(sceneId: string, role: SceneRole) {
    commitProjectChange((prev) => updateSceneRole(prev, sceneId, role));
  }

  async function handlePickAudio(logToChat = false) {
    const picked = await pickLocalAudio();
    if (!picked) return;
    const before = project;
    setAudioPath(picked);
    setGenerateDemoAudio(false);
    const next: SynkcutProject = {
      ...before,
      voiceover: { ...before.voiceover, source: "recorded", audioPath: picked },
    };
    commitProjectChange(() => next);
    if (logToChat) {
      const name = picked.split(/[\\/]/).pop() || "audio";
      pushDirectorMessage("assistant", `Voiceover "${name}" dipasang ke proyek.`, {
        changes: [`Voiceover → ${name}`],
        snapshotBefore: before,
      });
    }
  }

  async function handleQuickGenerateTts(logToChat = false, overrideProject?: SynkcutProject) {
    if (!isTauriRuntime() || isGeneratingTts) return;
    const baseProj = overrideProject ?? project;
    const fullText = baseProj.scenes.map((s) => (s.text || "").trim()).filter(Boolean).join(" ");
    if (!fullText) return;
    setIsGeneratingTts(true);
    const before = baseProj;
    try {
      const engine =
        byokStatus.geminiTtsConfigured || byokStatus.providers.gemini?.configured
          ? "gemini"
          : byokStatus.providers.openai?.configured
            ? "openai"
            : "windows_offline";
      const voiceName = engine === "openai" ? "nova" : "Kore";
      const res = await generateTtsAudio({
        text: fullText,
        voiceName,
        tone: "santai",
        engine,
      });
      setAudioPath(res.audioPath);
      setGenerateDemoAudio(false);

      // Lock every scene's startMs/endMs proportionally to the real newly generated audio duration
      const safeTotal = Math.max(2000, res.durationMs || 4000);
      const wordCounts = before.scenes.map((s) =>
        Math.max(1, (s.text || "").trim().split(/\s+/).filter(Boolean).length)
      );
      const sumWords = Math.max(1, wordCounts.reduce((a, b) => a + b, 0));
      let cursor = 0;
      const syncedScenes = before.scenes.map((sc, idx) => {
        const span = Math.max(800, Math.round((wordCounts[idx] / sumWords) * safeTotal));
        const startMs = cursor;
        const endMs =
          idx === before.scenes.length - 1
            ? Math.max(startMs + 800, safeTotal)
            : Math.min(safeTotal - 400, startMs + span);
        cursor = endMs;
        return { ...sc, startMs, endMs };
      });

      const next: SynkcutProject = {
        ...before,
        scenes: syncedScenes,
        voiceover: {
          ...before.voiceover,
          source: "tts",
          audioPath: res.audioPath,
          words: res.words.length > 0 ? res.words : before.voiceover.words,
        },
      };
      commitProjectChange(() => next);
      showToast(
        `Voiceover TTS selesai (${res.providerUsed}, ${(res.durationMs / 1000).toFixed(1)} dtk)`
      );
      if (logToChat) {
        pushDirectorMessage(
          "assistant",
          `Voiceover TTS selesai dibuat (${res.providerUsed}, ${(res.durationMs / 1000).toFixed(1)} dtk) dan seluruh durasi cut + subtitle sudah disinkronkan.`,
          {
            changes: [`Voiceover TTS (${res.providerUsed})`, `Durasi → ${(res.durationMs / 1000).toFixed(1)}s`],
            snapshotBefore: before,
          }
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Gagal membuat TTS: ${msg}`);
      if (logToChat) {
        pushDirectorMessage("assistant", `Gagal membuat TTS: ${msg}`);
      }
    } finally {
      setIsGeneratingTts(false);
    }
  }

  function handleSceneTextChange(sceneId: string, newText: string) {
    commitProjectChange((prev) => {
      const updated: SynkcutProject = {
        ...prev,
        scenes: prev.scenes.map((s) => (s.id === sceneId ? { ...s, text: newText } : s)),
      };
      return {
        ...updated,
        voiceover: { ...updated.voiceover, words: rebuildWordsFromScenes(updated) },
      };
    }, false);
  }

  function updateActiveSceneMotion(motionPreset: MotionPreset) {
    if (!activeScene) return;
    commitProjectChange((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === activeScene.id ? { ...s, motion: { ...s.motion, preset: motionPreset } } : s
      ),
    }));
  }

  function updateActiveSceneTransition(transitionPreset: TransitionPreset) {
    if (!activeScene) return;
    commitProjectChange((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === activeScene.id
          ? {
              ...s,
              transitionIn: {
                preset: transitionPreset,
                durationMs: transitionPreset === "hard_cut" ? 0 : 240,
              },
            }
          : s
      ),
    }));
  }

  function setActiveSceneOverlay(type: "none" | SceneOverlay["type"]) {
    if (!activeScene) return;
    let nextOverlays: SceneOverlay[] = [];
    if (type === "hook_headline") {
      nextOverlays = [
        {
          id: `ov_${Date.now()}`,
          type: "hook_headline",
          text: activeScene.text.slice(0, 48) || "3 Detik Pertama Penentu Views!",
          position: "top",
        },
      ];
    } else if (type === "notification_banner") {
      nextOverlays = [
        {
          id: `ov_${Date.now()}`,
          type: "notification_banner",
          title: "Synkcut · Baru saja",
          text: "Konten siap tayang dalam hitungan menit",
          position: "top",
        },
      ];
    } else if (type === "promo_badge") {
      nextOverlays = [
        {
          id: `ov_${Date.now()}`,
          type: "promo_badge",
          text: "PROMO SPESIAL HARI INI",
          position: "top",
        },
      ];
    } else if (type === "doodle_highlight") {
      nextOverlays = [
        {
          id: `ov_${Date.now()}`,
          type: "doodle_highlight",
          text: "WAJIB TAHU INI!",
          position: "top",
        },
      ];
    } else if (type === "split_screen") {
      nextOverlays = [
        {
          id: `ov_${Date.now()}`,
          type: "split_screen",
          text: "DETAIL B-ROLL",
          position: "center",
        },
      ];
    }

    commitProjectChange((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === activeScene.id ? { ...s, overlays: nextOverlays } : s
      ),
    }));
  }

  function updateActiveSceneOverlayField(field: "title" | "text", value: string) {
    if (!activeScene || activeScene.overlays.length === 0) return;
    commitProjectChange(
      (prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.id === activeScene.id
            ? {
                ...s,
                overlays: s.overlays.map((ov, idx) =>
                  idx === 0 ? { ...ov, [field]: value } : ov
                ),
              }
            : s
        ),
      }),
      false
    );
  }

  async function handlePickSecondaryFootage() {
    if (!activeScene) return;
    const picked = await pickLocalVideo();
    if (!picked) return;
    commitProjectChange((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === activeScene.id ? { ...s, media: { ...s.media, secondaryPath: picked } } : s
      ),
    }));
  }

  function clearSecondaryFootage() {
    if (!activeScene) return;
    commitProjectChange((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === activeScene.id ? { ...s, media: { ...s.media, secondaryPath: null } } : s
      ),
    }));
  }

  function updateActiveSceneSfx(preset: string, volume?: number) {
    if (!activeScene) return;
    const curVol = activeScene.sfx[0]?.volume ?? 0.65;
    const nextSfx =
      !preset || preset === "none" ? [] : [{ preset, offsetMs: 0, volume: volume ?? curVol }];
    commitProjectChange((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === activeScene.id ? { ...s, sfx: nextSfx } : s)),
    }));
  }

  async function handleAuditionSfx(presetId: string) {
    if (!presetId || presetId === "none" || !isTauriRuntime()) return;
    try {
      setAuditioningSfxId(presetId);
      let url = sfxCacheRef.current[presetId];
      if (!url) {
        const path = await ensureAudioPackAsset("sfx", presetId);
        if (!path) return;
        url = toAssetUrl(path);
        sfxCacheRef.current[presetId] = url;
      }
      const audio = new Audio(url);
      audio.volume = Math.max(0.1, Math.min(1, activeScene?.sfx[0]?.volume ?? 0.65));
      audio.onended = () => setAuditioningSfxId((cur) => (cur === presetId ? null : cur));
      await audio.play();
    } catch {
      setAuditioningSfxId(null);
    }
  }

  async function handleToggleAuditionBgm() {
    const preset = project.globalStyle.bgm.preset;
    if (isAuditioningBgm && auditionAudioRef.current) {
      auditionAudioRef.current.pause();
      auditionAudioRef.current = null;
      setIsAuditioningBgm(false);
      return;
    }
    if (!preset || preset === "none" || !isTauriRuntime()) return;
    try {
      setIsPlaying(false);
      const path = await ensureAudioPackAsset("bgm", preset);
      if (!path) return;
      const audio = new Audio(toAssetUrl(path));
      audio.loop = true;
      audio.volume = Math.max(0.05, Math.min(1, project.globalStyle.bgm.volume ?? 0.24));
      auditionAudioRef.current = audio;
      setIsAuditioningBgm(true);
      await audio.play();
    } catch {
      setIsAuditioningBgm(false);
    }
  }

  /* ---------------- Supercharged AI Director Prompt Engine ---------------- */

  function pushDirectorMessage(
    role: "user" | "assistant",
    text: string,
    extra?: { changes?: string[]; snapshotBefore?: SynkcutProject; needsVoiceSync?: boolean }
  ) {
    setDirectorLog((prev) => [
      ...prev.slice(-16),
      {
        id: `${Date.now()}_${Math.random()}`,
        role,
        text,
        changes: extra?.changes,
        snapshotBefore: extra?.snapshotBefore,
        needsVoiceSync: extra?.needsVoiceSync,
      },
    ]);
  }

  function handleRevertDirectorPatch(logId: string) {
    const item = directorLog.find((m) => m.id === logId);
    if (!item?.snapshotBefore || item.reverted) return;
    const restored = item.snapshotBefore;
    commitProjectChange(() => restored);
    setDirectorLog((prev) => prev.map((m) => (m.id === logId ? { ...m, reverted: true } : m)));
  }

  async function runDirectorInstruction(rawText: string) {
    const raw = rawText.trim();
    if (!raw || isPatchingAi) return;
    setPromptInput("");
    pushDirectorMessage("user", raw);

    const before = project;
    const lower = raw.toLowerCase();

    // Direct voiceover TTS trigger from chat (works in Tauri!)
    if (
      isTauriRuntime() &&
      (lower.includes("buat suara") ||
        lower.includes("generate suara") ||
        lower.includes("buatkan suara") ||
        lower.includes("generate tts") ||
        lower.includes("voiceover tts"))
    ) {
      await handleQuickGenerateTts(true);
      return;
    }

    // Direct local footage picker from chat
    if (lower.includes("pasang video") || lower.includes("tambah klip") || lower.includes("upload footage")) {
      await handlePickFootage(targetAllScenes ? "all" : "active", true);
      return;
    }

    const applyWordReplacements = (
      baseProj: SynkcutProject,
      reps: Array<{ from: string; to: string }>
    ): SynkcutProject => {
      if (!reps.length) return baseProj;
      const replaceAllText = (src: string): string => {
        let out = src;
        for (const r of reps) {
          const escaped = r.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          out = out.replace(new RegExp(escaped, "gi"), r.to);
        }
        return out;
      };
      return {
        ...baseProj,
        hyperframe: baseProj.hyperframe
          ? { ...baseProj.hyperframe, html: replaceAllText(baseProj.hyperframe.html) }
          : baseProj.hyperframe,
        voiceover: {
          ...baseProj.voiceover,
          words: (baseProj.voiceover?.words ?? []).map((w) => ({
            ...w,
            word: replaceAllText(w.word),
          })),
        },
        scenes: baseProj.scenes.map((s) => ({
          ...s,
          text: replaceAllText(s.text),
          aiMotion: s.aiMotion
            ? {
                ...s.aiMotion,
                title: replaceAllText(s.aiMotion.title),
                subtitle: s.aiMotion.subtitle ? replaceAllText(s.aiMotion.subtitle) : s.aiMotion.subtitle,
                takeaway: s.aiMotion.takeaway ? replaceAllText(s.aiMotion.takeaway) : s.aiMotion.takeaway,
              }
            : s.aiMotion,
          footageHud: s.footageHud
            ? {
                ...s.footageHud,
                headline: s.footageHud.headline ? replaceAllText(s.footageHud.headline) : s.footageHud.headline,
                eyebrow: s.footageHud.eyebrow ? replaceAllText(s.footageHud.eyebrow) : s.footageHud.eyebrow,
                tickerText: s.footageHud.tickerText
                  ? replaceAllText(s.footageHud.tickerText)
                  : s.footageHud.tickerText,
              }
            : s.footageHud,
        })),
      };
    };

    // 0-Token Fast Local Global Capitalization / Spelling Fix (e.g. "PENULISAN CODEPOLITAN harus capslock semua")
    const capsMatch = raw.match(
      /(?:penulisan|tulisan|kata|teks|nama)\s+["“”']?([a-zA-Z0-9_-]{3,28})["“”']?\s+(?:harus|jadi|jadikan|ubah\s+ke|dibuat)?\s*(?:capslock|caps\s*lock|huruf\s+besar|huruf\s+kapital|uppercase|kapital)/i
    );
    if (capsMatch) {
      const token = capsMatch[1].trim();
      const upperToken = token.toUpperCase();
      const updated = applyWordReplacements(before, [{ from: token, to: upperToken }]);
      commitProjectChange(() => updated);
      pushDirectorMessage(
        "assistant",
        `Seluruh penulisan "${token}" pada animasi, subtitle karaoke, naskah, dan judul klip sudah diubah menjadi "${upperToken}" (instan · 0 token AI).`,
        {
          changes: [`Ejaan seluruh proyek → ${upperToken}`],
          snapshotBefore: before,
        }
      );
      return;
    }

    const isFocusedOnFootage =
      !targetAllScenes && Boolean(activeScene && activeScene.visualSource !== "motion");

    // 0-Token Fast Local Editor for Camera Footage Motion HUD (instant, 0 API cost, 100% accurate!)
    if (isFocusedOnFootage && activeScene) {
      const targetIds = new Set([activeScene.id]);
      const applyHudPatch = (
        patch: Partial<FootageHudConfig>,
        replyMsg: string,
        changeLabel: string,
        alsoSyncAiTitle?: string
      ) => {
        const nextProj: SynkcutProject = {
          ...before,
          scenes: before.scenes.map((s) =>
            targetIds.has(s.id)
              ? {
                  ...s,
                  footageHud: { ...(s.footageHud ?? {}), ...patch },
                  aiMotion:
                    alsoSyncAiTitle !== undefined && s.aiMotion
                      ? { ...s.aiMotion, title: alsoSyncAiTitle }
                      : s.aiMotion,
                }
              : s
          ),
        };
        commitProjectChange(() => nextProj);
        pushDirectorMessage("assistant", `${replyMsg} (instan · 0 token AI)`, {
          changes: [changeLabel],
          snapshotBefore: before,
        });
      };

      const wantsHide =
        /(hapus|hilangkan|matikan|sembunyikan|tutup|nonaktifkan|buang|remove|hide|off)/.test(lower);
      const wantsShow = /(nyalakan|tampilkan|munculkan|aktifkan|show|on)/.test(lower);
      const mentionsTicker = /(ticker|marquee|teks berjalan|tulisan bawah|running text)/.test(lower);
      const mentionsHudAll = /(semua hud|semua overlay|motion hud|template footage|template di footage|overlay footage|\bhud\b)/.test(lower);
      const mentionsHeadlineArea = /(judul|tulisan|teks|hook|headline|teks atas|tulisan atas|banner)/.test(lower);
      const mentionsEyebrow = /(eyebrow|tag bab|label atas|highlight|key point|takeaway)/.test(lower);

      // 1. Toggle ticker
      if (mentionsTicker && (wantsHide || wantsShow)) {
        const showTicker = wantsShow && !wantsHide;
        applyHudPatch(
          { showTicker },
          showTicker
            ? `Ticker berjalan bawah pada Scene ${activeSceneIndex + 1} sudah ditampilkan kembali.`
            : `Ticker berjalan bawah pada Scene ${activeSceneIndex + 1} sudah dimatikan.`,
          `Scene ${activeSceneIndex + 1} Ticker → ${showTicker ? "Aktif" : "Dimatikan"}`
        );
        return;
      }

      // 2. Replace headline or eyebrow text ("ubah tulisan ... menjadi '...'" / "ganti judul jadi ...")
      const quoteMatch = raw.match(
        /(?:menjadi|jadi|ke|=)\s*["“”'‘’]?\s*([^"“”'\n]+?)\s*["“”'‘’]?\s*[.!?]?$/i
      );
      if (quoteMatch && (mentionsHeadlineArea || mentionsEyebrow)) {
        const newValue = quoteMatch[1].replace(/^["“”'‘’\s]+|["“”'‘’\s]+$/g, "").trim();
        if (newValue.length > 0) {
          if (mentionsEyebrow && !/(judul|hook|headline)/.test(lower)) {
            applyHudPatch(
              { enabled: true, showHeadline: true, eyebrow: newValue },
              `Tag bab di atas klip Scene ${activeSceneIndex + 1} diubah menjadi "${newValue}".`,
              `Scene ${activeSceneIndex + 1} Tag HUD → "${newValue}"`
            );
            return;
          }
          applyHudPatch(
            { enabled: true, showHeadline: true, headline: newValue },
            `Judul di atas klip Scene ${activeSceneIndex + 1} diubah menjadi "${newValue}". Lo juga bisa edit kapan saja lewat tombol Edit Judul & HUD tanpa pakai token AI.`,
            `Scene ${activeSceneIndex + 1} Judul HUD → "${newValue}"`,
            newValue
          );
          return;
        }
      }

      // 3. Hide / Show entire HUD or Headline
      if (wantsHide && (mentionsHudAll || mentionsHeadlineArea)) {
        if (mentionsHudAll) {
          applyHudPatch(
            { enabled: false },
            `Seluruh Motion HUD di atas klip Scene ${activeSceneIndex + 1} sudah dimatikan (klip kamera tampil bersih).`,
            `Scene ${activeSceneIndex + 1} Motion HUD → Dimatikan`
          );
        } else {
          applyHudPatch(
            { showHeadline: false },
            `Tulisan judul di atas klip Scene ${activeSceneIndex + 1} sudah disembunyikan.`,
            `Scene ${activeSceneIndex + 1} Judul HUD → Disembunyikan`
          );
        }
        return;
      }
      if (wantsShow && (mentionsHudAll || mentionsHeadlineArea)) {
        applyHudPatch(
          { enabled: true, showHeadline: true },
          `Motion HUD dan judul pada Scene ${activeSceneIndex + 1} sudah ditampilkan kembali.`,
          `Scene ${activeSceneIndex + 1} Motion HUD → Aktif`
        );
        return;
      }
    }

    // When running in Tauri desktop with BYOK configured, invoke real LLM Patching!
    if (isTauriRuntime() && activeByokOk) {
      setIsPatchingAi(true);
      try {
        // v3.6 Vision-Aware Surgical HyperFrames AI Director Revision (ONLY when focused on Motion scene or All scenes!)
        if (isHyperframeProject(before) && before.hyperframe && !isFocusedOnFootage) {
          const totalDurSec = Math.max(4, getProjectDurationMs(before) / 1000);
          const recentHistory = directorLog
            .slice(-4)
            .map((m) => `${m.role === "user" ? "User" : "AI"}: ${m.text}`);
          const hfRes = await aiPatchHyperframeVideo({
            projectTitle: before.meta.name,
            currentHtml: before.hyperframe.html,
            instruction: raw,
            activeSceneIndex: targetAllScenes ? null : activeSceneIndex,
            sceneCount: before.scenes.length,
            activeSceneStartSec:
              !targetAllScenes && activeScene ? activeScene.startMs / 1000 : null,
            activeSceneEndSec:
              !targetAllScenes && activeScene ? activeScene.endMs / 1000 : null,
            activeSceneText: !targetAllScenes && activeScene ? activeScene.text : null,
            totalDurationSec: totalDurSec,
            previewHtml: buildPlayableHyperframeHtml(before, "./vendor/"),
            playheadSec: currentTimeMs / 1000,
            recentHistory,
          });
          let patchedHf: SynkcutProject = {
            ...before,
            version: "3.0",
            globalStyle: {
              ...before.globalStyle,
              accentColor: hfRes.accentColor ?? before.globalStyle.accentColor,
              bgm: hfRes.bgmPreset
                ? { ...before.globalStyle.bgm, preset: hfRes.bgmPreset }
                : before.globalStyle.bgm,
            },
            hyperframe: {
              ...before.hyperframe,
              html: hfRes.html,
              lintFixes: Array.from(
                new Set([...(before.hyperframe.lintFixes ?? []), ...(hfRes.lintFixes ?? [])])
              ),
              verified: false,
            },
          };
          if (hfRes.wordReplacements?.length) {
            patchedHf = applyWordReplacements(patchedHf, hfRes.wordReplacements);
          }
          const verifiedHf = await verifyAndRepairProjectBeats(patchedHf);
          patchedHf = verifiedHf.project;
          const freshPoster = await captureHyperframePoster({
            html: buildPlayableHyperframeHtml(patchedHf, "./vendor/"),
            timeSec: 1.0,
          });
          if (freshPoster) {
            patchedHf = { ...patchedHf, meta: { ...patchedHf.meta, posterDataUrl: freshPoster } };
          }
          commitProjectChange(() => patchedHf);
          const changeChips: string[] = [];
          if (hfRes.patchMode === "surgical") {
            changeChips.push(
              targetAllScenes
                ? "Bedah terarah diterapkan (bagian lain tetap utuh)"
                : `Bedah terarah pada Scene ${activeSceneIndex + 1} (scene lain tetap utuh)`
            );
          } else if (hfRes.patchMode === "full") {
            changeChips.push("Komposisi visual diperbarui");
          }
          if (hfRes.wordReplacements?.length) {
            changeChips.push(
              `Ejaan subtitle & naskah diperbarui (${hfRes.wordReplacements.map((r) => r.to).join(", ")})`
            );
          }
          if (hfRes.bgmPreset) changeChips.push(`BGM → ${hfRes.bgmPreset}`);
          if (hfRes.accentColor) changeChips.push(`Warna aksen → ${hfRes.accentColor}`);
          if (changeChips.length === 0) changeChips.push("Komposisi diperbarui");
          pushDirectorMessage("assistant", `${hfRes.reply} (${hfRes.providerUsed})`, {
            changes: [...changeChips, ...(hfRes.lintFixes ?? [])],
            snapshotBefore: before,
          });
          return;
        }

        const focusId = targetAllScenes ? null : (activeScene?.id ?? null);
        const res = await aiCopilotPatch(before, raw, focusId);
        const safePatched = normalizeProject(res.project, before);
        const sameScriptAsBefore =
          before.scenes.map((s) => s.text.trim()).join(" ") ===
          safePatched.scenes.map((s) => s.text.trim()).join(" ");
        let patched: SynkcutProject = {
          ...safePatched,
          hyperframe: safePatched.hyperframe ?? before.hyperframe ?? null,
          voiceover: {
            ...safePatched.voiceover,
            words:
              sameScriptAsBefore && (before.voiceover?.words?.length ?? 0) > 0
                ? before.voiceover.words
                : rebuildWordsFromScenes(safePatched),
          },
        };
        // Auto-verify & auto-repair any newly authored `custom_code` OR `world3d` 3D Diorama so Studio NEVER goes blank!
        const hasUpdatedCustomCode = patched.scenes.some((s, i) => {
          if (s.visualSource !== "motion" || s.aiMotion?.engine !== "custom_code") return false;
          const prevCode = before.scenes[i]?.aiMotion?.customCode?.code ?? "";
          const nextCode = s.aiMotion.customCode?.code ?? "";
          return nextCode.trim().length > 0 && (nextCode !== prevCode || !s.aiMotion.customCode?.verified);
        });
        const hasUpdatedWorld3d =
          Boolean(patched.world3d) &&
          (patched.world3d?.setupCode !== before.world3d?.setupCode ||
            patched.world3d?.animateCode !== before.world3d?.animateCode ||
            !patched.world3d?.verified);
        if (hasUpdatedCustomCode || hasUpdatedWorld3d) {
          const verified = await verifyAndRepairProjectBeats(patched);
          patched = verified.project;
        }
        const beforeScript = before.scenes.map((s) => s.text.trim()).join(" ");
        const afterScript = patched.scenes.map((s) => s.text.trim()).join(" ");
        const scriptChanged = beforeScript !== afterScript;
        const wantsVoiceRegen =
          lower.includes("suara") ||
          lower.includes("voiceover") ||
          lower.includes("tts") ||
          lower.includes("dubbing");

        commitProjectChange(() => patched);
        pushDirectorMessage("assistant", `${res.reply} (${res.providerUsed})`, {
          changes: summarizeProjectDiff(before, patched),
          snapshotBefore: before,
          needsVoiceSync: scriptChanged && !wantsVoiceRegen,
        });

        if (scriptChanged && wantsVoiceRegen) {
          await handleQuickGenerateTts(true, patched);
        }
      } catch (err) {
        pushDirectorMessage(
          "assistant",
          `Gagal memproses revisi AI: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setIsPatchingAi(false);
      }
      return;
    }

    // Zero-token instant local command engine (works offline & in browser preview!)
    const applyLocalPatch = (next: SynkcutProject, reply: string) => {
      commitProjectChange(() => next);
      pushDirectorMessage("assistant", reply, {
        changes: summarizeProjectDiff(before, next),
        snapshotBefore: before,
      });
    };

    if (lower.includes("semua") && (lower.includes("ai motion") || lower.includes("otomatis"))) {
      fillAllScenesWithSmartAiMotion(
        lower.includes("paper") || lower.includes("terang") ? "paper" : "carbon"
      );
    } else if (
      lower.includes("tema paper") ||
      lower.includes("tema terang") ||
      lower.includes("tema mint") ||
      lower.includes("tema coral") ||
      lower.includes("tema blue") ||
      lower.includes("tema biru") ||
      lower.includes("tema carbon") ||
      lower.includes("tema gelap")
    ) {
      const pickedTheme: AiMotionTheme = lower.includes("paper") || lower.includes("terang")
        ? "paper"
        : lower.includes("mint")
          ? "mint"
          : lower.includes("coral")
            ? "coral"
            : lower.includes("blue") || lower.includes("biru")
              ? "blue"
              : "carbon";
      const next: SynkcutProject = {
        ...before,
        version: "1.1",
        globalStyle: lower.includes("lofi") || lower.includes("lo-fi")
          ? { ...before.globalStyle, bgm: { ...before.globalStyle.bgm, preset: "lofi_education" } }
          : before.globalStyle,
        scenes: before.scenes.map((s) =>
          targetAllScenes || lower.includes("semua") || s.id === activeScene?.id
            ? {
                ...s,
                visualSource: "motion",
                aiMotion: s.aiMotion
                  ? { ...s.aiMotion, theme: pickedTheme }
                  : createDefaultAiMotion("flow_diagram", pickedTheme, s.text),
              }
            : s
        ),
      };
      applyLocalPatch(next, `Tema kanvas AI Motion diubah ke ${pickedTheme.toUpperCase()} (0 token).`);
    } else if (lower.includes("hook") && (lower.includes("nendang") || lower.includes("kuat"))) {
      const next: SynkcutProject = {
        ...before,
        globalStyle: { ...before.globalStyle, captionPreset: "bold_pop", accentColor: "#38E59D" },
        scenes: before.scenes.map((s, idx) =>
          idx === 0
            ? {
                ...s,
                motion: { preset: "zoom_punch", intensity: 0.9 },
                overlays:
                  s.visualSource === "motion"
                    ? s.overlays
                    : [
                        {
                          id: `ov_hook_${Date.now()}`,
                          type: "notification_banner",
                          title: "Notifikasi · Baru saja",
                          text: "Hook 3 detik pertama langsung diperkuat",
                          position: "top",
                        },
                      ],
              }
            : s
        ),
      };
      applyLocalPatch(next, "Opening 3 detik pertama diperkuat dengan Bold Pop + Zoom Punch (0 token).");
      setCurrentTimeMs(1000);
    } else if (
      lower.includes("3d") ||
      lower.includes("breakdown") ||
      lower.includes("bedah") ||
      lower.includes("smartphone") ||
      lower.includes("laptop") ||
      lower.includes("earbuds") ||
      lower.includes("smartwatch")
    ) {
      if (activeScene) {
        const presetId = lower.includes("laptop")
          ? "laptop"
          : lower.includes("earbuds")
            ? "earbuds"
            : lower.includes("smartwatch") || lower.includes("jam")
              ? "smartwatch"
              : "smartphone";
        const preset = createBreakdown3DPreset(presetId);
        applyLocalPatch(
          {
            ...before,
            version: "1.1",
            scenes: before.scenes.map((s) =>
              s.id === activeScene.id
                ? {
                    ...s,
                    visualSource: "motion",
                    aiMotion: {
                      engine: "breakdown_3d",
                      theme: activeScene.aiMotion?.theme ?? "carbon",
                      title: preset.title,
                      subtitle: preset.subtitle,
                      takeaway: preset.takeaway,
                      breakdown3d: preset.config,
                    },
                  }
                : s
            ),
          },
          `Scene ${activeSceneIndex + 1} diubah ke 3D Breakdown (${preset.title}) — 0 token.`
        );
      }
    } else if (lower.includes("stick") || lower.includes("kartun") || lower.includes("analogi")) {
      if (activeScene) {
        const nextSpec = createDefaultAiMotion(
          "stick_figure",
          activeScene.aiMotion?.theme ?? "paper",
          activeScene.text
        );
        applyLocalPatch(
          {
            ...before,
            version: "1.1",
            scenes: before.scenes.map((s) =>
              s.id === activeScene.id ? { ...s, visualSource: "motion", aiMotion: nextSpec } : s
            ),
          },
          `Scene ${activeSceneIndex + 1} diubah ke Stick-Figure Story (0 token).`
        );
      }
    } else if (lower.includes("chart") || lower.includes("grafik") || lower.includes("statistik")) {
      if (activeScene) {
        const nextSpec = createDefaultAiMotion(
          "motion_chart",
          activeScene.aiMotion?.theme ?? "carbon",
          activeScene.text
        );
        applyLocalPatch(
          {
            ...before,
            version: "1.1",
            scenes: before.scenes.map((s) =>
              s.id === activeScene.id ? { ...s, visualSource: "motion", aiMotion: nextSpec } : s
            ),
          },
          `Scene ${activeSceneIndex + 1} diubah ke Motion Chart (0 token).`
        );
      }
    } else if (
      lower.includes("kartu") ||
      lower.includes("kode") ||
      lower.includes("terminal") ||
      lower.includes("banding")
    ) {
      if (activeScene) {
        const nextSpec = createDefaultAiMotion(
          "tech_cards",
          activeScene.aiMotion?.theme ?? "blue",
          activeScene.text
        );
        if (lower.includes("kode") || lower.includes("terminal")) {
          if (nextSpec.techCards) nextSpec.techCards.layout = "terminal_code";
        } else if (lower.includes("banding")) {
          if (nextSpec.techCards) nextSpec.techCards.layout = "comparison_split";
        }
        applyLocalPatch(
          {
            ...before,
            version: "1.1",
            scenes: before.scenes.map((s) =>
              s.id === activeScene.id ? { ...s, visualSource: "motion", aiMotion: nextSpec } : s
            ),
          },
          `Scene ${activeSceneIndex + 1} diubah ke Tech & UI Cards (0 token).`
        );
      }
    } else if (
      lower.includes("ai motion") ||
      lower.includes("diagram") ||
      lower.includes("flow") ||
      lower.includes("siklus")
    ) {
      if (activeScene) {
        const nextSpec = createDefaultAiMotion(
          "flow_diagram",
          activeScene.aiMotion?.theme ?? "carbon",
          activeScene.text
        );
        if (lower.includes("siklus") && nextSpec.flow) nextSpec.flow.pattern = "cycle";
        applyLocalPatch(
          {
            ...before,
            version: "1.1",
            scenes: before.scenes.map((s) =>
              s.id === activeScene.id ? { ...s, visualSource: "motion", aiMotion: nextSpec } : s
            ),
          },
          `Scene ${activeSceneIndex + 1} diubah ke Flow & Diagram (0 token).`
        );
      }
    } else if (lower.includes("footage") || lower.includes("video lokal")) {
      if (activeScene) {
        applyLocalPatch(
          {
            ...before,
            scenes: before.scenes.map((s) =>
              s.id === activeScene.id ? { ...s, visualSource: "footage" } : s
            ),
          },
          `Scene ${activeSceneIndex + 1} dikembalikan ke mode Footage Lokal (0 token).`
        );
      }
    } else if (lower.includes("editorial") || lower.includes("luxury") || lower.includes("serif")) {
      applyLocalPatch(
        {
          ...before,
          globalStyle: {
            ...before.globalStyle,
            captionPreset: "luxury_editorial",
            accentColor: "#F59E0B",
          },
        },
        "Style caption diubah ke Luxury Editorial (serif + aksen emas)."
      );
    } else if (lower.includes("neon")) {
      applyLocalPatch(
        {
          ...before,
          globalStyle: { ...before.globalStyle, captionPreset: "neon_tech", accentColor: "#38E59D" },
        },
        "Style caption diubah ke Neon Tech dengan aksen Emerald."
      );
    } else if (lower.includes("minimal") || lower.includes("clean")) {
      applyLocalPatch(
        {
          ...before,
          globalStyle: {
            ...before.globalStyle,
            captionPreset: "clean_minimal",
            accentColor: "#38BDF8",
          },
        },
        "Style diubah ke Clean Minimal dengan aksen Cyan."
      );
    } else if (lower.includes("kinetic")) {
      applyLocalPatch(
        {
          ...before,
          globalStyle: {
            ...before.globalStyle,
            captionPreset: "kinetic_punch",
            accentColor: "#38E59D",
          },
        },
        "Style caption diubah ke Kinetic Punch (2 kata besar per hentakan)."
      );
    } else if (lower.includes("tambah scene")) {
      const { project: next, newSceneId } = addSceneAfter(before, activeScene?.id, "body");
      applyLocalPatch(next, "Scene baru ditambahkan setelah scene aktif.");
      setSelectedSceneId(newSceneId);
    } else if (lower.includes("hapus scene") && before.scenes.length > 1 && activeScene) {
      const next = deleteScene(before, activeScene.id);
      applyLocalPatch(next, `Scene ${activeSceneIndex + 1} dihapus.`);
      if (next.scenes[0]) setSelectedSceneId(next.scenes[0].id);
    } else if (lower.includes("hapus overlay") || lower.includes("tanpa overlay")) {
      setActiveSceneOverlay("none");
      pushDirectorMessage("assistant", "Overlay dihapus dari scene aktif.", {
        changes: [`Scene ${activeSceneIndex + 1} Overlay → Dihapus`],
        snapshotBefore: before,
      });
    } else if (lower.includes("notif")) {
      setActiveSceneOverlay("notification_banner");
      pushDirectorMessage("assistant", "Notifikasi pop-up ditambahkan ke scene aktif.", {
        changes: [`Scene ${activeSceneIndex + 1} Overlay → Notif Banner`],
        snapshotBefore: before,
      });
    } else if (lower.includes("doodle") || lower.includes("spidol")) {
      setActiveSceneOverlay("doodle_highlight");
      pushDirectorMessage("assistant", "Doodle Marker ditambahkan ke scene aktif.", {
        changes: [`Scene ${activeSceneIndex + 1} Overlay → Doodle Marker`],
        snapshotBefore: before,
      });
    } else if (lower.includes("lofi") || lower.includes("lo-fi")) {
      applyLocalPatch(
        {
          ...before,
          globalStyle: {
            ...before.globalStyle,
            bgm: { ...before.globalStyle.bgm, preset: "lofi_education" },
          },
        },
        "Backsound diganti ke Lo-Fi Edukasi dengan Auto-Ducking."
      );
    } else if (lower.includes("tanpa bgm") || lower.includes("hapus bgm") || lower.includes("matikan musik")) {
      applyLocalPatch(
        {
          ...before,
          globalStyle: {
            ...before.globalStyle,
            bgm: { ...before.globalStyle.bgm, preset: "none" },
          },
        },
        "Backsound (BGM) dimatikan."
      );
    } else {
      pushDirectorMessage(
        "assistant",
        "Atur API Key BYOK di Pengaturan AI agar AI Director bisa mengeksekusi arahan bebas (atau coba perintah cepat: '3d smartphone', 'grafik', 'diagram', 'stick figure', 'tema paper', 'lofi', 'editorial', 'tambah scene')."
      );
    }
  }

  async function handleDirectorPromptSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runDirectorInstruction(promptInput);
  }

  /* ---------------- 1-Click Regenerate All Video (Keep Voiceover, Script & Clips) ---------------- */

  async function handleRegenerateSingleScene() {
    if (isRegeneratingAll || !activeScene) return;
    if (!isTauriRuntime() || !activeByokOk) {
      setRegenError("Atur API Key AI di Pengaturan terlebih dulu untuk generate ulang scene.");
      return;
    }
    const myRunId = ++regenRunIdRef.current;
    const before = project;
    const sceneIdx = activeSceneIndex;
    setIsPlaying(false);
    setIsRegeneratingAll(true);
    setRegenError(null);
    setRegenStatusText(`Membangun ulang visual Scene ${sceneIdx + 1} (scene lain tetap aman)...`);

    try {
      const note = regenNote.trim();
      const rebuildInstruction = note
        ? `Rancang ulang visual Scene #${sceneIdx + 1} saja secara segar, kaya ilustrasi/grafik hidup, tanpa blank dan tanpa teks bertumpuk. Catatan user: "${note}". PERTAHANKAN 100% animasi scene/babak lainnya tanpa diubah!`
        : `Rancang ulang visual Scene #${sceneIdx + 1} saja secara segar, kaya ilustrasi SVG/komponen UI bergerak yang sesuai dengan narasi "${activeScene.text}", tanpa blank dan tanpa teks bertumpuk. PERTAHANKAN 100% animasi scene/babak lainnya tanpa diubah!`;

      if (isHyperframeProject(before) && before.hyperframe) {
        const wasFootage = activeScene.visualSource !== "motion";
        const totalDurSec = Math.max(4, getProjectDurationMs(before) / 1000);
        const hfRes = await aiPatchHyperframeVideo({
          projectTitle: before.meta.name || "Video Baru",
          currentHtml: before.hyperframe.html,
          instruction: rebuildInstruction,
          activeSceneIndex: sceneIdx,
          sceneCount: before.scenes.length,
          activeSceneStartSec: activeScene.startMs / 1000,
          activeSceneEndSec: activeScene.endMs / 1000,
          activeSceneText: activeScene.text,
          totalDurationSec: totalDurSec,
          previewHtml: buildPlayableHyperframeHtml(before, "./vendor/"),
          playheadSec: (activeScene.startMs + activeScene.endMs) / 2000,
        });
        if (regenRunIdRef.current !== myRunId) return;
        let nextProj: SynkcutProject = {
          ...before,
          scenes: wasFootage
            ? before.scenes.map((s) =>
                s.id === activeScene.id ? { ...s, visualSource: "motion" } : s
              )
            : before.scenes,
          hyperframe: {
            ...before.hyperframe,
            html: hfRes.html,
            lintFixes: Array.from(
              new Set([...(before.hyperframe.lintFixes ?? []), ...(hfRes.lintFixes ?? [])])
            ),
            verified: false,
          },
        };
        setRegenStatusText("Memverifikasi hasil visual 5-frame...");
        const verified = await verifyAndRepairProjectBeats(nextProj, (msg) => {
          if (regenRunIdRef.current === myRunId) setRegenStatusText(msg);
        });
        if (regenRunIdRef.current !== myRunId) return;
        nextProj = verified.project;
        commitProjectChange(() => nextProj);
        pushDirectorMessage(
          "assistant",
          wasFootage
            ? `Scene ${sceneIdx + 1} diubah ke AI Motion dan di-generate ulang tanpa mengubah scene lain. Klip kameramu tetap aman di Rak Media. (${hfRes.providerUsed})`
            : `Scene ${sceneIdx + 1} sudah di-generate ulang tanpa mengubah scene lain. (${hfRes.providerUsed})`,
          {
            changes: [`Generate ulang khusus Scene ${sceneIdx + 1}`],
            snapshotBefore: before,
          }
        );
      } else {
        const res = await aiCopilotPatch(before, rebuildInstruction, activeScene.id);
        if (regenRunIdRef.current !== myRunId) return;
        const safePatched = normalizeProject(res.project, before);
        let nextProj: SynkcutProject = {
          ...safePatched,
          hyperframe: safePatched.hyperframe ?? before.hyperframe ?? null,
          voiceover: {
            ...safePatched.voiceover,
            words:
              (before.voiceover?.words?.length ?? 0) > 0
                ? before.voiceover.words
                : rebuildWordsFromScenes(safePatched),
          },
        };
        const verified = await verifyAndRepairProjectBeats(nextProj, (msg) => {
          if (regenRunIdRef.current === myRunId) setRegenStatusText(msg);
        });
        if (regenRunIdRef.current !== myRunId) return;
        nextProj = verified.project;
        commitProjectChange(() => nextProj);
        pushDirectorMessage(
          "assistant",
          `Scene ${sceneIdx + 1} sudah di-generate ulang tanpa mengubah scene lain. (${res.providerUsed})`,
          {
            changes: [`Generate ulang khusus Scene ${sceneIdx + 1}`],
            snapshotBefore: before,
          }
        );
      }

      setShowRegenModal(false);
      setRegenNote("");
      showToast(`Scene ${sceneIdx + 1} berhasil di-generate ulang`);
    } catch (err) {
      if (regenRunIdRef.current !== myRunId) return;
      const msg = err instanceof Error ? err.message : String(err);
      setRegenError(msg || "Gagal generate ulang scene ini.");
    } finally {
      if (regenRunIdRef.current === myRunId) {
        setIsRegeneratingAll(false);
        setRegenStatusText("");
      }
    }
  }

  async function handleRegenerateAllVideo() {
    if (isRegeneratingAll) return;
    if (!isTauriRuntime() || !activeByokOk) {
      setRegenError("Hubungkan kunci AI (BYOK) di Pengaturan terlebih dahulu agar bisa generate ulang.");
      return;
    }
    const fullScript = project.scenes
      .map((s) => (s.text || "").trim())
      .filter(Boolean)
      .join(" ");
    if (!fullScript) {
      setRegenError("Naskah di timeline masih kosong.");
      return;
    }

    const myRunId = ++regenRunIdRef.current;
    const before = project;
    setIsPlaying(false);
    setRegenError(null);
    setIsRegeneratingAll(true);
    setRegenStatusText("Merancang ulang alur visual dari naskah...");

    let unlistenProgress: (() => void) | null = null;
    try {
      unlistenProgress = await listenGenerationProgress((msg) => {
        if (regenRunIdRef.current === myRunId) setRegenStatusText(msg);
      });

      const durMs = Math.max(4000, getProjectDurationMs(before));
      const words = before.voiceover.words.length > 0
        ? before.voiceover.words
        : rebuildWordsFromScenes(before);
      const customDesign = before.globalStyle.customDesign ?? before.styleReference?.customDesign ?? null;
      const notePrompt = regenNote.trim();
      const combinedPrompt = notePrompt
        ? `${before.meta.name}. Instruksi revisi visual: ${notePrompt}`
        : before.meta.name;

      // Collect existing footage clips so hybrid projects keep their camera clips!
      const clipSet = new Map<string, FootageInputItem>();
      for (const lib of before.footageLibrary ?? []) {
        if (lib.path) {
          clipSet.set(lib.path, {
            path: lib.path,
            fileName: lib.fileName,
            durationMs: lib.durationMs,
            thumbnails: [],
          });
        }
      }
      for (const sc of before.scenes) {
        if (sc.media?.path && !clipSet.has(sc.media.path)) {
          clipSet.set(sc.media.path, {
            path: sc.media.path,
            fileName: sc.media.path.split(/[\\/]/).pop() || "clip.mp4",
            durationMs: clipProbes[sc.media.path]?.durationMs ?? 10000,
            thumbnails: [],
          });
        }
      }
      const existingFootage = Array.from(clipSet.values());
      const visualMode: "motion" | "hybrid" = existingFootage.length > 0 ? "hybrid" : "motion";

      const planned = await aiPlanStoryboard({
        projectTitle: before.meta.name || "Video Baru",
        format: before.meta.format,
        fullScript,
        userPrompt: combinedPrompt,
        durationMs: durMs,
        words,
        customDesign,
        styleReference: before.styleReference ?? null,
      });
      if (regenRunIdRef.current !== myRunId) return;

      const styleRefCompat: StyleReferenceResult | null =
        before.styleReference && customDesign
          ? {
              sourceType: before.styleReference.sourceType,
              url: before.styleReference.url ?? null,
              title: before.styleReference.title || before.meta.name,
              thumbnails: before.styleReference.thumbnails ?? [],
              styleDnaSummary: before.styleReference.styleDnaSummary ?? "",
              logoDataUrl: before.styleReference.logoDataUrl ?? null,
              brandHeadings: before.styleReference.brandHeadings,
              brandColors: before.styleReference.brandColors,
              suggestedCaption: before.globalStyle.captionPreset,
              suggestedTheme: "carbon",
              suggestedAccent: before.globalStyle.accentColor,
              suggestedEngines: ["custom_code"],
              layerUsed: "studio_saved",
              customDesign,
            }
          : null;

      const targetMedium = resolveAutoRenderMedium({
        preference: regenMedium,
        styleRef: styleRefCompat,
        aiRecommendedMedium: planned.recommendedMedium ?? null,
        topicOrScript: `${combinedPrompt} ${fullScript}`,
      });
      const effectiveDesign = customDesign ?? planned.autoDesign ?? null;
      const bk = loadBrandKit();

      let rawNext: SynkcutProject;
      if (
        targetMedium === "interactive_editorial" ||
        targetMedium === "hyperframe" ||
        targetMedium === "2d_freeform"
      ) {
        const isEditorial = targetMedium === "interactive_editorial";
        const is2dHtml = targetMedium === "2d_freeform";
        setRegenStatusText(
          isEditorial
            ? "Merancang ulang Editorial Interaktif (kartu UI + maskot)..."
            : is2dHtml
              ? "Merancang ulang Motion 2D HTML/SVG + GSAP anti-tabrakan..."
              : "Merancang ulang Sinematik 3D & tata letak..."
        );
        try {
          rawNext = await aiGenerateHyperframeVideo({
            projectTitle: before.meta.name || "Video Baru",
            format: before.meta.format,
            userPrompt: combinedPrompt,
            visualStyle: isEditorial
              ? "interactive_editorial"
              : is2dHtml
                ? "hyperframes_2d"
                : "cinematic_3d",
            visualMode,
            footage: existingFootage,
            beats: planned.beats,
            words,
            customDesign: effectiveDesign,
            styleReference: before.styleReference ?? null,
            audioPath: audioPath ?? before.voiceover.audioPath ?? null,
            audioSource: before.voiceover.source,
            trimSilence: before.voiceover.trimSilence,
            captionPreset: before.globalStyle.captionPreset,
            accentColor: before.globalStyle.accentColor,
            bgmPreset: before.globalStyle.bgm.preset,
            autoDucking: before.globalStyle.bgm.autoDucking,
            autoSfx: true,
            brandHandle: bk.handle,
            brandTitle: bk.badgeTitle,
            brandSubtitle: bk.badgeSubtitle,
            showBrandBadge: bk.showBadge,
          });
        } catch (hfErr) {
          if (!is2dHtml) throw hfErr;
          setRegenStatusText(`Mengalihkan ke mesin 2D cadangan untuk ${planned.beats.length} adegan...`);
          rawNext = await aiGenerateBeatCodes({
            projectTitle: before.meta.name || "Video Baru",
            format: before.meta.format,
            userPrompt: combinedPrompt,
            beats: planned.beats,
            words,
            customDesign: effectiveDesign,
            styleReference: before.styleReference ?? null,
            audioPath: audioPath ?? before.voiceover.audioPath ?? null,
            audioSource: before.voiceover.source,
            trimSilence: before.voiceover.trimSilence,
            captionPreset: before.globalStyle.captionPreset,
            accentColor: before.globalStyle.accentColor,
            bgmPreset: before.globalStyle.bgm.preset,
            autoDucking: before.globalStyle.bgm.autoDucking,
            autoSfx: true,
            footage: existingFootage,
            visualMode,
          });
        }
      } else if (targetMedium === "3d_diorama" && visualMode === "motion") {
        setRegenStatusText("Membangun ulang animasi 3D...");
        rawNext = await aiGenerate3dDiorama({
          projectTitle: before.meta.name || "Video Baru",
          format: before.meta.format,
          userPrompt: combinedPrompt,
          beats: planned.beats,
          words,
          customDesign: effectiveDesign,
          styleReference: before.styleReference ?? null,
          audioPath: audioPath ?? before.voiceover.audioPath ?? null,
          audioSource: before.voiceover.source,
          trimSilence: before.voiceover.trimSilence,
          captionPreset: before.globalStyle.captionPreset,
          accentColor: before.globalStyle.accentColor,
          bgmPreset: before.globalStyle.bgm.preset,
          autoDucking: before.globalStyle.bgm.autoDucking,
          autoSfx: true,
        });
      } else {
        setRegenStatusText(`Menggambar ulang animasi untuk ${planned.beats.length} adegan...`);
        rawNext = await aiGenerateBeatCodes({
          projectTitle: before.meta.name || "Video Baru",
          format: before.meta.format,
          userPrompt: combinedPrompt,
          beats: planned.beats,
          words,
          customDesign: effectiveDesign,
          styleReference: before.styleReference ?? null,
          audioPath: audioPath ?? before.voiceover.audioPath ?? null,
          audioSource: before.voiceover.source,
          trimSilence: before.voiceover.trimSilence,
          captionPreset: before.globalStyle.captionPreset,
          accentColor: before.globalStyle.accentColor,
          bgmPreset: before.globalStyle.bgm.preset,
          autoDucking: before.globalStyle.bgm.autoDucking,
          autoSfx: true,
          footage: existingFootage,
          visualMode,
        });
      }

      if (regenRunIdRef.current !== myRunId) return;
      setRegenStatusText("Memverifikasi hasil visual...");
      const verified = await verifyAndRepairProjectBeats(rawNext, (msg) => {
        if (regenRunIdRef.current === myRunId) setRegenStatusText(msg);
      });
      if (regenRunIdRef.current !== myRunId) return;

      let finalProj: SynkcutProject = {
        ...verified.project,
        meta: {
          ...verified.project.meta,
          id: before.meta.id,
          name: before.meta.name,
          createdAt: before.meta.createdAt,
          updatedAt: new Date().toISOString(),
        },
        footageLibrary:
          existingFootage.length > 0 ? existingFootage : verified.project.footageLibrary,
      };

      if (isHyperframeProject(finalProj)) {
        const freshPoster = await captureHyperframePoster({
          html: buildPlayableHyperframeHtml(finalProj, "./vendor/"),
          timeSec: 1.0,
        });
        if (freshPoster) {
          finalProj = { ...finalProj, meta: { ...finalProj.meta, posterDataUrl: freshPoster } };
        }
      }

      commitProjectChange(() => finalProj);
      setCurrentTimeMs(0);
      setSelectedSceneId(finalProj.scenes[0]?.id ?? null);
      setShowRegenModal(false);
      setRegenNote("");
      pushDirectorMessage(
        "assistant",
        "Seluruh visual video sudah di-generate ulang sambil mempertahankan voiceover, naskah, dan klip kamu. Tekan Ctrl+Z kapan saja jika ingin kembali ke versi sebelumnya.",
        {
          changes: [`Generate ulang penuh (${targetMedium})`],
          snapshotBefore: before,
        }
      );
      showToast("Video selesai di-generate ulang");
    } catch (err) {
      if (regenRunIdRef.current === myRunId) {
        setRegenError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (unlistenProgress) unlistenProgress();
      if (regenRunIdRef.current === myRunId) {
        setIsRegeneratingAll(false);
        setRegenStatusText("");
      }
    }
  }

  /* ---------------- Export Pipeline ---------------- */

  function handleCancelExport(forceClose = false) {
    setIsCancellingExport(true);
    setExportMessage("Membatalkan export...");
    exportAbortRef.current?.abort();
    cancelHyperframeExport().catch(() => {});

    if (forceClose) {
      exportRunIdRef.current += 1;
      exportStartedAtRef.current = 0;
      exportAbortRef.current = null;
      setIsExporting(false);
      setIsCancellingExport(false);
      setExportStage("idle");
      setExportPct(0);
      setExportEtaMs(null);
      setExportMessage("Export dibatalkan.");
      setShowExportModal(false);
      showToast("Export dihentikan dan ditutup");
      return;
    }

    const runAtCancel = exportRunIdRef.current;
    window.setTimeout(() => {
      if (exportRunIdRef.current === runAtCancel && exportAbortRef.current) {
        exportRunIdRef.current += 1;
        exportStartedAtRef.current = 0;
        exportAbortRef.current = null;
        setIsExporting(false);
        setIsCancellingExport(false);
        setExportStage("idle");
        setExportPct(0);
        setExportEtaMs(null);
        setExportMessage("Export dibatalkan.");
        showToast("Export dibatalkan");
      }
    }, 2200);
  }

  async function handleExportRemotionProject() {
    if (!isTauriRuntime() || isExportingRemotion) return;
    setExportError(null);
    setRemotionExportDir(null);
    const folder = await pickRemotionExportFolder();
    if (!folder) return;
    setIsExportingRemotion(true);
    try {
      const files = buildRemotionProjectFiles(project);
      const outDir = await exportRemotionProject({
        targetDir: folder,
        files,
        audioPath,
      });
      setRemotionExportDir(outDir);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsExportingRemotion(false);
    }
  }

  async function handleExport() {
    setExportError(null);
    setExportResult(null);

    const safeSlug =
      project.meta.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "") || "synkcut_export";

    const savePath = await pickExportSavePath(`${safeSlug}_9x16`);
    if (!savePath) return;

    const controller = new AbortController();
    exportAbortRef.current = controller;
    const myExportId = ++exportRunIdRef.current;
    exportStartedAtRef.current = Date.now();

    setIsPlaying(false);
    setIsExporting(true);
    setIsCancellingExport(false);
    setExportStage("init");
    setExportPct(0);
    setExportElapsedMs(0);
    setExportEtaMs(null);
    setExportMessage("Memulai pipeline export...");

    try {
      const result = await exportProjectToMp4(project, {
        resolution,
        fps: exportFps,
        audioPath,
        generateDemoAudio,
        outputPath: savePath,
        videoElement: activeMediaPath ? (videoPoolRef.current[activeMediaPath] ?? null) : null,
        signal: controller.signal,
        onProgress: (upd) => {
          if (exportRunIdRef.current !== myExportId) return;
          setExportPct(upd.percent);
          setExportStage(upd.stage);
          setExportMessage(upd.message);
          if (upd.elapsedMs !== undefined) setExportElapsedMs(upd.elapsedMs);
          if (upd.etaMs !== undefined) setExportEtaMs(upd.etaMs);
        },
      });
      if (exportRunIdRef.current !== myExportId) return;
      setExportStage("done");
      setExportResult(result);
    } catch (err) {
      if (exportRunIdRef.current !== myExportId) return;
      if (err instanceof ExportCancelledError) {
        setExportStage("idle");
        setExportPct(0);
        setExportEtaMs(null);
        setExportMessage("Export dibatalkan.");
      } else {
        setExportError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (exportRunIdRef.current === myExportId) {
        exportAbortRef.current = null;
        exportStartedAtRef.current = 0;
        setIsExporting(false);
        setIsCancellingExport(false);
      }
    }
  }

  const roleColor = (role: "hook" | "body" | "cta") => {
    if (role === "hook") return "var(--role-hook)";
    if (role === "body") return "var(--role-body)";
    return "var(--role-cta)";
  };

  const playheadPercent = Math.max(0, Math.min(100, (currentTimeMs / totalDurationMs) * 100));

  const starterPrompts = useMemo(() => {
    if (!hasAnyFootage && !hasAnyMotion) {
      return [
        {
          label: "Isi semua scene pakai AI Motion otomatis",
          prompt: "Isi semua scene pakai AI Motion otomatis",
        },
        {
          label: "Jadikan scene ini bedah 3D Smartphone",
          prompt: "Jadikan scene ini bedah 3D smartphone",
        },
        {
          label: "Ubah scene ini jadi grafik batang / chart",
          prompt: "Ubah scene ini jadi grafik batang chart",
        },
        {
          label: "Ganti gaya ke Luxury Editorial + Lo-Fi",
          prompt: "Ganti gaya ke luxury editorial",
        },
      ];
    }
    if (activeScene && activeScene.visualSource !== "motion" && activeScene.media?.path) {
      return [
        {
          label: 'Ubah judul klip ini jadi "Mulai Dari Nol"',
          prompt: 'Ubah tulisan judul atas menjadi "Mulai Dari Nol"',
        },
        {
          label: "Matikan Motion HUD di klip kamera ini",
          prompt: "Matikan motion HUD di scene ini biar klip bersih",
        },
        {
          label: "Matikan ticker berjalan di bawah",
          prompt: "Matikan ticker berjalan bawah di scene ini",
        },
        {
          label: "Ganti musik BGM ke Lo-Fi santai",
          prompt: "Ganti musik BGM ke lofi_education",
        },
      ];
    }
    if (isHyperframeProject(project)) {
      return [
        {
          label: "Buat ilustrasi visual di scene ini lebih kaya & besar",
          prompt: "Buat ilustrasi visual di scene ini jauh lebih kaya, besar, dan dinamis tanpa mengubah scene lain",
        },
        {
          label: "Perbesar ukuran teks & kontras di scene ini",
          prompt: "Perbesar ukuran teks judul dan tingkatkan kontras warna pada scene ini saja",
        },
        {
          label: "Ubah nuansa warna ke tema terang bersih",
          prompt: "Ubah palet warna video ke tema terang editorial yang kontras dan bersih",
        },
        {
          label: "Ganti musik BGM ke Lo-Fi santai",
          prompt: "Ganti musik BGM video ini ke lofi_education",
        },
      ];
    }
    return [
      {
        label: "Ubah scene ini jadi grafik batang / chart",
        prompt: "Ubah scene ini jadi grafik batang chart",
      },
      {
        label: "Jadikan scene ini animasi 3D Laptop",
        prompt: "Jadikan scene ini animasi 3D laptop",
      },
      {
        label: "Ganti suasana ke tema Paper + BGM Lo-Fi",
        prompt: "Ganti semua ke tema paper dan musik lofi",
      },
      {
        label: "Perkuat hook 3 detik pertama biar nendang",
        prompt: "Bikin hook 3 detik pertama lebih nendang",
      },
    ];
  }, [hasAnyFootage, hasAnyMotion, activeScene, project]);

  const renderCustomMascotCard = () => {
    if (!isHyperframeProject(project)) return null;
    const bk = loadBrandKit();
    const activeMascotMode: MascotMode =
      project.globalStyle.mascotMode ?? bk.mascotMode ?? "kodi";
    const activeMascotImg =
      project.globalStyle.mascotDataUrl !== undefined
        ? project.globalStyle.mascotDataUrl
        : bk.mascotDataUrl;
    const setProjectMascot = (mode: MascotMode, imgUrl?: string | null) => {
      const nextImg = imgUrl !== undefined ? imgUrl : activeMascotImg;
      commitProjectChange((prev) => ({
        ...prev,
        globalStyle: {
          ...prev.globalStyle,
          mascotMode: mode,
          mascotDataUrl: nextImg,
        },
      }));
      const freshBk = loadBrandKit();
      saveBrandKit({
        ...freshBk,
        mascotMode: mode,
        mascotDataUrl: nextImg ?? freshBk.mascotDataUrl,
      });
    };
    return (
      <div
        className="space-y-2 rounded-lg p-3"
        style={{
          backgroundColor: "var(--bg-elevated)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <div>
          <div className="text-xs font-bold">Maskot Animasi (Ganti Langsung)</div>
          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Berlaku langsung pada semua scene animasi video ini tanpa generate ulang
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: "kodi", label: "Kodi" },
              { id: "custom", label: "Custom PNG" },
              { id: "none", label: "Matikan" },
            ] as Array<{ id: MascotMode; label: string }>
          ).map((opt) => {
            const active = activeMascotMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setProjectMascot(opt.id)}
                className="rounded-md py-1.5 text-[11px] font-semibold cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--accent-soft)" : "var(--bg-panel)",
                  border: active
                    ? "1px solid var(--accent)"
                    : "1px solid var(--border-subtle)",
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        {activeMascotImg ? (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={activeMascotImg}
                alt="Maskot custom"
                className="h-9 w-9 shrink-0 rounded object-contain p-0.5"
                style={{ backgroundColor: "rgba(255,255,255,0.08)" }}
              />
              <label
                className="truncate text-[11px] font-semibold underline cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                Ganti Gambar Maskot
                <input
                  type="file"
                  accept="image/png,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={async (ev) => {
                    const f = ev.target.files?.[0];
                    if (!f) return;
                    try {
                      const url = await readMascotFileAsDataUrl(f, 512);
                      setProjectMascot("custom", url);
                      showToast("Maskot custom terpasang langsung di video");
                    } catch {
                      showToast("Gagal membaca file gambar maskot");
                    }
                  }}
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => {
                setProjectMascot("kodi", null);
                showToast("Kembali ke maskot bawaan Kodi");
              }}
              className="text-[11px] underline cursor-pointer"
              style={{ color: "var(--text-muted)" }}
            >
              Hapus
            </button>
          </div>
        ) : (
          <label
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border-dashed py-2 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              backgroundColor: "var(--bg-panel)",
              border: "1px dashed var(--border-strong)",
              color: "var(--text-secondary)",
            }}
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Maskot PNG (mis. Coding Junior)
            <input
              type="file"
              accept="image/png,image/webp,image/svg+xml"
              className="hidden"
              onChange={async (ev) => {
                const f = ev.target.files?.[0];
                if (!f) return;
                try {
                  const url = await readMascotFileAsDataUrl(f, 512);
                  setProjectMascot("custom", url);
                  showToast("Maskot custom terpasang langsung di video");
                } catch {
                  showToast("Gagal membaca file gambar maskot");
                }
              }}
            />
          </label>
        )}
      </div>
    );
  };

  return (
    <div
      className="flex h-screen flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-app)", color: "var(--text-primary)" }}
    >
      {/* Hidden Multi-Clip Media Pool (Seamless Zero-Flash Multi-Footage Playback) */}
      {projectClipPaths.map((clipPath) => (
        <video
          key={clipPath}
          ref={(el) => {
            videoPoolRef.current[clipPath] = el;
          }}
          src={toAssetUrl(clipPath)}
          muted
          playsInline
          loop
          preload="auto"
          crossOrigin="anonymous"
          className="hidden"
          onLoadedData={() => setSeekTick((n) => n + 1)}
          onSeeked={() => {
            if (!isPlaying) setSeekTick((n) => n + 1);
          }}
        />
      ))}
      {audioPath && (
        <audio ref={audioRef} src={toAssetUrl(audioPath)} preload="auto" className="hidden" />
      )}
      {bgmAssetUrl && (
        <audio ref={bgmAudioRef} src={bgmAssetUrl} loop preload="auto" className="hidden" />
      )}

      {/* ULTRA-CLEAN TOP BAR (5 Essential Controls) */}
      <header
        className="flex h-[52px] shrink-0 items-center justify-between border-b px-4"
        style={{ backgroundColor: "var(--bg-panel)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={async () => {
              if (saveState === "dirty") {
                try {
                  let toSave = project;
                  if (!isHyperframeProject(project)) {
                    const poster = captureProjectPosterDataUrl(project, 1000);
                    if (poster) {
                      toSave = { ...project, meta: { ...project.meta, posterDataUrl: poster } };
                    }
                  }
                  await saveProject(toSave);
                  onProjectSaved();
                } catch {
                  // ignore
                }
              }
              onBackHome();
            }}
            className="ui-btn-secondary inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Projects
          </button>

          <input
            type="text"
            value={project.meta.name}
            onChange={(e) =>
              commitProjectChange(
                (prev) => ({ ...prev, meta: { ...prev.meta, name: e.target.value } }),
                false
              )
            }
            aria-label="Nama proyek"
            className="min-w-0 max-w-[260px] rounded border border-transparent bg-transparent px-2 py-1 text-sm font-semibold hover:border-[var(--border-subtle)] focus:border-[var(--border-strong)]"
          />

          <span
            className="hidden shrink-0 items-center gap-1 text-xs md:inline-flex"
            style={{ color: "var(--text-muted)" }}
          >
            <Check className="h-3.5 w-3.5" style={{ color: "var(--success)" }} />
            {saveState === "saving"
              ? "Menyimpan..."
              : saveState === "dirty"
                ? "Mengubah..."
                : "Tersimpan"}
          </span>

          {showGenBadge && generationDurationMs && (
            <button
              type="button"
              onClick={() => setShowGenBadge(false)}
              className="hidden shrink-0 items-center gap-1.5 rounded-md px-2.5 py-0.5 text-[11px] font-medium lg:inline-flex cursor-pointer"
              style={{
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-subtle)",
              }}
              title="Klik untuk menutup info waktu generate"
            >
              <Check className="h-3 w-3" style={{ color: "var(--success)" }} />
              Selesai dalam {formatGenerationDuration(generationDurationMs)}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Undo / Redo */}
          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              disabled={pastHistory.length === 0}
              onClick={handleUndo}
              className="ui-btn-secondary flex h-8 w-8 items-center justify-center rounded-md disabled:opacity-35 cursor-pointer"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={futureHistory.length === 0}
              onClick={handleRedo}
              className="ui-btn-secondary flex h-8 w-8 items-center justify-center rounded-md disabled:opacity-35 cursor-pointer"
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 1-Click Regenerate All Video inside Studio */}
          <button
            type="button"
            onClick={() => {
              setRegenError(null);
              if (activeScene?.visualSource !== "motion") {
                setRegenScope("all");
              }
              setShowRegenModal(true);
            }}
            disabled={isRegeneratingAll}
            className="ui-btn-secondary inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            title="Generate ulang seluruh visual video tanpa mengulang dari langkah awal"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRegeneratingAll ? "animate-spin" : ""}`} />
            <span className="hidden md:inline">Generate Ulang</span>
          </button>

          {/* On-Demand Manual Tweaks Drawer Toggle (Hidden by default!) */}
          <button
            type="button"
            onClick={() => setShowManualDrawer((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: showManualDrawer ? "var(--accent-soft)" : "var(--bg-elevated)",
              color: showManualDrawer ? "var(--accent)" : "var(--text-primary)",
              border: showManualDrawer
                ? "1px solid var(--accent)"
                : "1px solid var(--border-subtle)",
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Atur Manual
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="ui-btn-secondary flex h-8 w-8 items-center justify-center rounded-md cursor-pointer"
            title={theme === "dark" ? "Ganti ke Light Studio" : "Ganti ke Dark Studio"}
            aria-label="Ganti tema Dark atau Light Studio"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="ui-btn-primary inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export MP4
          </button>
        </div>
      </header>

      {/* MAIN 2-COLUMN LOVABLE PROMPT-FIRST WORKSPACE */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 1. LEFT HERO COLUMN: AI DIRECTOR CHAT (ALA LOVABLE) */}
        {!isFullscreenStage && (
        <section
          className="flex w-[400px] shrink-0 flex-col border-r lg:w-[420px]"
          style={{
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {/* Minimal AI Director Header */}
          <div
            className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <h1 className="text-sm font-bold tracking-tight">AI Director</h1>
            <span
              className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium"
              style={{ color: "var(--text-secondary)" }}
              title={activeByokOk ? providerLabel : "Mode Cepat (0 Token)"}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: activeByokOk ? "var(--success)" : "var(--text-muted)" }}
              />
              <span className="truncate">
                {activeByokOk ? providerLabel : "Mode Cepat (0 Token)"}
              </span>
            </span>
          </div>

          {/* Spacious Chat Thread */}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
            {directorLog.length === 0 ? (
              <div className="flex h-full flex-col justify-center">
                <div className="space-y-2">
                  <h2 className="text-lg font-bold tracking-tight">
                    Mau ubah apa di video ini?
                  </h2>
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    Cukup ketik perintah pakai bahasa sehari-hari. AI akan langsung mengubah visual,
                    animasi 2D/3D, caption, atau musik di preview sebelah kanan.
                  </p>
                </div>

                {/* Clean Flat Prompt Starters (Zero nested card borders) */}
                <div
                  className="mt-6 divide-y border-t border-b"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {starterPrompts.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => runDirectorInstruction(item.prompt)}
                      className="ui-row flex w-full items-center justify-between gap-3 py-3 text-left text-xs font-medium transition-colors cursor-pointer"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <span>{item.label}</span>
                      <ArrowUp
                        className="h-3.5 w-3.5 shrink-0 rotate-45"
                        style={{ color: "var(--text-muted)" }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {directorLog.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={
                        msg.role === "user"
                          ? "max-w-[88%] rounded-2xl rounded-br-sm px-3.5 py-2.5 text-sm leading-relaxed"
                          : "w-full space-y-2 text-sm leading-relaxed"
                      }
                      style={
                        msg.role === "user"
                          ? {
                              backgroundColor: "var(--accent-soft)",
                              color: "var(--text-primary)",
                            }
                          : { color: "var(--text-primary)" }
                      }
                    >
                      <div>{msg.text}</div>

                      {msg.changes && msg.changes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {msg.changes.map((chg, idx) => (
                            <span
                              key={idx}
                              className="rounded-md px-2 py-0.5 text-xs font-medium"
                              style={{
                                backgroundColor: "var(--bg-elevated)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              {chg}
                            </span>
                          ))}
                        </div>
                      )}

                      {msg.role === "assistant" && msg.needsVoiceSync && isTauriRuntime() && (
                        <div className="pt-1">
                          <button
                            type="button"
                            disabled={isGeneratingTts}
                            onClick={() => handleQuickGenerateTts(true)}
                            className="ui-btn-secondary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                            style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
                          >
                            {isGeneratingTts ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                            Sinkronkan Ulang Suara TTS ke Script Baru
                          </button>
                        </div>
                      )}

                      {msg.role === "assistant" && msg.snapshotBefore && (
                        <div className="pt-0.5">
                          {msg.reverted ? (
                            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                              Perubahan sudah dibatalkan
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRevertDirectorPatch(msg.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium hover:underline cursor-pointer"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                              Batalkan perubahan ini
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {isPatchingAi && (
                  <div
                    className="inline-flex items-center gap-2 text-xs font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: "var(--accent)" }} />
                    AI Director sedang menyunting video...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            )}
          </div>

          {/* Bottom Lovable Unified Prompt Composer */}
          <div
            className="shrink-0 border-t px-4 py-3.5 space-y-2.5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {/* Scene Focus Scope Toggle */}
            {activeScene && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className="inline-flex items-center gap-1.5 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: targetAllScenes ? "var(--accent)" : roleColor(activeScene.role),
                    }}
                  />
                  {targetAllScenes
                    ? `Target: Semua Scene (${project.scenes.length})`
                    : `Fokus: Scene ${activeSceneIndex + 1} · ${activeScene.role.toUpperCase()}`}
                </span>
                <button
                  type="button"
                  onClick={() => setTargetAllScenes((v) => !v)}
                  className="text-xs font-medium hover:underline cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                >
                  {targetAllScenes ? "Fokus scene aktif" : "Ubah semua scene"}
                </button>
              </div>
            )}

            <form
              onSubmit={handleDirectorPromptSubmit}
              className="ui-composer rounded-xl p-3 space-y-2.5"
              style={{
                backgroundColor: "var(--bg-app)",
              }}
            >
              <textarea
                ref={directorPromptRef}
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleDirectorPromptSubmit(e);
                  }
                }}
                placeholder="Suruh AI ubah video... mis. ubah ke 3D smartphone, ganti grafik, atau musik lo-fi"
                className="w-full resize-none bg-transparent px-0.5 py-0.5 text-sm leading-relaxed outline-none"
                style={{ color: "var(--text-primary)", minHeight: 52, maxHeight: 190 }}
              />

              <div className="flex items-center justify-between gap-2">
                {/* Inline Quick Attachment & Mode Actions */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handlePickFootage(targetAllScenes ? "all" : "active", true)}
                    className="ui-btn-secondary inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium cursor-pointer"
                    title="Lampirkan klip video lokal"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    Klip
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      isTauriRuntime() ? handlePickAudio(true) : setShowManualDrawer(true)
                    }
                    className="ui-btn-secondary inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium cursor-pointer"
                    title="Pasang file suara / voiceover"
                  >
                    <Music className="h-3.5 w-3.5" />
                    Suara
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeScene?.visualSource === "motion") {
                        setManualTab("visual");
                        setShowManualDrawer(true);
                      } else {
                        setActiveSceneVisualSource("motion");
                        pushDirectorMessage(
                          "assistant",
                          `Scene ${activeSceneIndex + 1} diaktifkan ke mode AI Motion. Ketik tipe animasi yang diinginkan (diagram, chart, kartu, stick figure, atau 3D).`
                        );
                      }
                    }}
                    className="ui-btn-secondary inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium cursor-pointer"
                    title="Aktifkan atau atur AI Motion"
                  >
                    <Shapes className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                    AI Motion
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={!promptInput.trim() || isPatchingAi}
                  className="ui-btn-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg disabled:opacity-35 cursor-pointer"
                  aria-label="Kirim perintah ke AI Director"
                >
                  {isPatchingAi ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </div>
        </section>
        )}

        {/* 2. RIGHT HERO COLUMN: 9:16 VIDEO STAGE + SINGLE UNIFIED SCENE STRIP */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* Spacious 9:16 Preview Stage */}
          <div className="ui-stage-grid relative flex min-h-0 flex-1 flex-col items-center justify-center p-5 pt-14">
            {/* Floating Stage Status (Top-Left & Top-Right — z-20 so never clips behind 9:16 canvas!) */}
            <div className="pointer-events-none absolute top-3 right-4 left-4 z-20 flex items-center justify-between gap-2">
              <div className="pointer-events-auto flex min-w-0 max-w-[54%] items-center gap-2">
                {activeScene && (
                  <span
                    className="inline-flex min-w-0 max-w-full items-center gap-1.5 truncate rounded-md px-2.5 py-1 text-xs font-semibold shadow-sm"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      border: "1px solid var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: roleColor(activeScene.role) }}
                    />
                    <span className="truncate">
                      Scene {activeSceneIndex + 1} · {activeScene.role.toUpperCase()}
                      {activeScene.visualSource === "motion"
                        ? ` · ${AI_MOTION_ENGINES.find((e) => e.id === activeScene.aiMotion?.engine)?.label ?? "Animasi AI"}`
                        : activeScene.media?.path
                          ? " · Klip Kamera"
                          : ""}
                    </span>
                  </span>
                )}
                {activeScene && activeScene.visualSource !== "motion" && activeScene.media?.path && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowManualDrawer(true);
                      setManualTab("visual");
                      window.setTimeout(() => {
                        footageHudHeadlineInputRef.current?.focus();
                        footageHudHeadlineInputRef.current?.select();
                      }, 80);
                    }}
                    className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer shadow-sm"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      border: "1px solid var(--accent)",
                      color: "var(--accent)",
                    }}
                    title="Edit tulisan judul, tag, ticker, atau matikan Motion HUD di atas footage (gratis 0 token)"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit Judul &amp; HUD</span>
                  </button>
                )}
              </div>

              <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={isSavingCover}
                  onClick={handleSaveCoverPng}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--text-secondary)",
                  }}
                  title="Simpan frame saat ini sebagai Cover Thumbnail PNG"
                >
                  {isSavingCover ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden xl:inline">Cover PNG</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSafeZone((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer shadow-sm"
                  style={{
                    backgroundColor: showSafeZone ? "var(--accent-soft)" : "var(--bg-panel)",
                    border: showSafeZone
                      ? "1px solid var(--accent)"
                      : "1px solid var(--border-subtle)",
                    color: showSafeZone ? "var(--accent)" : "var(--text-secondary)",
                  }}
                  title="Tampilkan garis aman TikTok / Reels"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">Batas Aman</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsFullscreenStage((v) => !v)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer shadow-sm"
                  style={{
                    backgroundColor: isFullscreenStage ? "var(--accent-soft)" : "var(--bg-panel)",
                    border: isFullscreenStage
                      ? "1px solid var(--accent)"
                      : "1px solid var(--border-subtle)",
                    color: isFullscreenStage ? "var(--accent)" : "var(--text-secondary)",
                  }}
                  title={isFullscreenStage ? "Keluar layar penuh (Esc)" : "Fokus preview layar penuh"}
                  aria-label="Fokus preview"
                >
                  {isFullscreenStage ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowShortcutsModal(true)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer shadow-sm"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--text-secondary)",
                  }}
                  title="Pintasan Keyboard (?)"
                  aria-label="Pintasan keyboard"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Hero 9:16 Video Canvas (v3.3 True Hybrid: Live HyperFrames + Layered B-Roll/Camera Canvas) */}
            {isHyperframeProject(project) ? (
              <div
                className="relative h-full max-h-full w-auto overflow-hidden rounded-2xl"
                style={{
                  aspectRatio: "9 / 16",
                  border: "1px solid var(--border-strong)",
                  boxShadow: "0 18px 44px rgba(0, 0, 0, 0.28)",
                  backgroundColor: "#0e1218",
                }}
              >
                <HyperframeCanvas
                  project={project}
                  currentTimeMs={currentTimeMs}
                  showSafeZone={showSafeZone}
                />
                <canvas
                  ref={canvasRef}
                  width={1080}
                  height={1920}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  style={{
                    opacity:
                      currentPlayScene?.visualSource !== "motion" && Boolean(activeMediaPath)
                        ? 1
                        : 0,
                  }}
                />
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                width={1080}
                height={1920}
                className="max-h-full w-auto rounded-2xl"
                style={{
                  aspectRatio: "9 / 16",
                  border: "1px solid var(--border-strong)",
                  boxShadow: "0 18px 44px rgba(0, 0, 0, 0.28)",
                  backgroundColor: "#090b0f",
                }}
              />
            )}
          </div>

          {/* Clean Transport + Waveform Timeline + Unified Scene Strip */}
          <div
            className="shrink-0 border-t px-5 py-3 space-y-2.5"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {/* Pro Playback Transport Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono-num text-xs" style={{ color: "var(--text-secondary)" }}>
                  <strong style={{ color: "var(--text-primary)" }}>
                    {formatTimecode(currentTimeMs)}
                  </strong>{" "}
                  / {formatTimecode(totalDurationMs)}
                </span>
                <button
                  type="button"
                  onClick={handleSplitAtPlayhead}
                  className="ui-btn-secondary inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold cursor-pointer"
                  title="Potong / pecah scene tepat di posisi jarum (Pintasan: S)"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Potong</span>
                </button>
                {lastSplitPair ? (
                  <button
                    type="button"
                    onClick={handleCancelLastSplit}
                    className="ui-btn-secondary inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold cursor-pointer"
                    style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
                    title="Batalkan potongan terakhir dan gabungkan adegan kembali"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Batal Split</span>
                  </button>
                ) : (
                  project.scenes.length > 1 && activeScene && (
                    <button
                      type="button"
                      onClick={() => handleMergeScene(activeScene.id)}
                      className="ui-btn-secondary inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium cursor-pointer"
                      title="Gabungkan scene ini dengan scene di sebelahnya (Un-split)"
                    >
                      <Merge className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Gabung</span>
                    </button>
                  )
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setCurrentTimeMs(0);
                  }}
                  className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                  title="Ulang dari 00:00"
                  aria-label="Ulang dari awal"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepScene(-1)}
                  className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                  title="Scene sebelumnya (J)"
                  aria-label="Scene sebelumnya"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="ui-btn-primary flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
                  title={isPlaying ? "Jeda (Spasi / K)" : "Putar (Spasi / K)"}
                  aria-label={isPlaying ? "Pause preview" : "Play preview"}
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleStepScene(1)}
                  className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                  title="Scene berikutnya (L)"
                  aria-label="Scene berikutnya"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPlaybackRate((r) => (r === 1 ? 1.5 : r === 1.5 ? 2 : 1))
                  }
                  className="ui-btn-secondary font-mono-num h-7 rounded-md px-2 text-[11px] font-semibold cursor-pointer"
                  title="Kecepatan putar preview"
                >
                  {playbackRate}x
                </button>
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded-md cursor-pointer"
                  style={{ color: isMuted ? "var(--danger)" : "var(--text-secondary)" }}
                  title={isMuted ? "Nyalakan suara (M)" : "Bisukan suara (M)"}
                  aria-label={isMuted ? "Unmute" : "Mute"}
                >
                  {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsFullscreenStage(false);
                    setManualTab("style");
                    setShowManualDrawer(true);
                  }}
                  className="ui-btn-secondary inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                  <span className="hidden md:inline">Teks &amp; Durasi</span>
                </button>
              </div>
            </div>

            {/* Interactive Audio Waveform Scrubber Bar */}
            <div
              ref={scrubBarRef}
              onPointerDown={handleScrubPointerDown}
              onPointerMove={handleScrubPointerMove}
              onPointerUp={handleScrubPointerUp}
              className="relative flex h-9 w-full items-center overflow-hidden rounded-lg cursor-ew-resize select-none"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
              }}
              role="slider"
              aria-label="Scrub timeline video"
              aria-valuemin={0}
              aria-valuemax={totalDurationMs}
              aria-valuenow={Math.round(currentTimeMs)}
            >
              <AudioWaveformBar
                audioPath={audioPath}
                playheadPercent={playheadPercent}
                barCount={96}
              />
              {/* Crisp Vertical Playhead Needle */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 -translate-x-1/2"
                style={{
                  left: `${playheadPercent}%`,
                  backgroundColor: "var(--accent)",
                }}
              >
                <div
                  className="absolute -top-0.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full shadow"
                  style={{
                    backgroundColor: "var(--accent)",
                    border: "2px solid var(--bg-panel)",
                  }}
                />
              </div>
            </div>

            {/* Clean Horizontally Scrollable Scene Strip (Zero Overlapping Numbers/Icons!) */}
            <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
              {project.scenes.map((scene, idx) => {
                const isSelected = activeScene?.id === scene.id;
                const isDragOver = dragOverSceneIdx === idx && draggedSceneIdx !== idx;
                const durSec = ((scene.endMs - scene.startMs) / 1000).toFixed(1);
                const isCamera = scene.visualSource !== "motion" && Boolean(scene.media?.path);
                return (
                  <button
                    key={scene.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      setDraggedSceneIdx(idx);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverSceneIdx !== idx) setDragOverSceneIdx(idx);
                    }}
                    onDragLeave={() => {
                      if (dragOverSceneIdx === idx) setDragOverSceneIdx(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedSceneIdx !== null && draggedSceneIdx !== idx) {
                        handleReorderScene(draggedSceneIdx, idx);
                      }
                      setDraggedSceneIdx(null);
                      setDragOverSceneIdx(null);
                    }}
                    onDragEnd={() => {
                      setDraggedSceneIdx(null);
                      setDragOverSceneIdx(null);
                    }}
                    onClick={() => {
                      setSelectedSceneId(scene.id);
                      setTargetAllScenes(false);
                      setCurrentTimeMs(scene.startMs);
                      if (audioRef.current && audioPath) {
                        const sec = scene.startMs / 1000;
                        audioRef.current.currentTime = Math.min(
                          sec,
                          audioRef.current.duration || sec
                        );
                        if (isPlaying && audioRef.current.paused) {
                          audioRef.current.play().catch(() => {});
                        }
                      }
                      if (bgmAudioRef.current && bgmAssetUrl) {
                        bgmAudioRef.current.currentTime =
                          (scene.startMs / 1000) % (bgmAudioRef.current.duration || 8);
                      }
                    }}
                    style={{
                      minWidth: "126px",
                      maxWidth: "176px",
                      backgroundColor: isSelected ? "var(--bg-hover)" : "var(--bg-elevated)",
                      border: isDragOver
                        ? "1.5px solid var(--accent)"
                        : isSelected
                          ? "1.5px solid var(--accent)"
                          : "1px solid var(--border-subtle)",
                      opacity: draggedSceneIdx === idx ? 0.5 : 1,
                    }}
                    className="flex shrink-0 flex-col justify-between gap-1 overflow-hidden rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex min-w-0 items-center gap-1 text-[11px] font-bold">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: roleColor(scene.role) }}
                        />
                        <span>#{idx + 1}</span>
                        <span
                          className="rounded px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                          style={{
                            backgroundColor: isCamera ? "rgba(59, 130, 246, 0.14)" : "var(--accent-soft)",
                            color: isCamera ? "#2563EB" : "var(--accent)",
                          }}
                        >
                          {isCamera ? "Kamera" : "Animasi"}
                        </span>
                      </span>
                      <span
                        className="shrink-0 font-mono-num text-[11px] font-medium"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {durSec}s
                      </span>
                    </div>
                    <div
                      className="truncate text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {scene.text || "(Scene kosong)"}
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => handleAddScene("body")}
                className="ui-btn-secondary flex min-w-[40px] shrink-0 items-center justify-center rounded-lg cursor-pointer"
                title="Tambah scene baru"
                aria-label="Tambah scene baru"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        {/* 3. ON-DEMAND SLIDE-OVER DRAWER: ATUR MANUAL (0 TOKEN AI) — HIDDEN BY DEFAULT */}
        {showManualDrawer && !isFullscreenStage && (
          <aside
            className="flex w-[332px] shrink-0 flex-col border-l"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {/* Drawer Header */}
            <div
              className="flex h-11 shrink-0 items-center justify-between border-b px-4"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold">Atur Manual</h2>
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  0 token AI
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowManualDrawer(false)}
                className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded cursor-pointer"
                aria-label="Tutup panel manual"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 4 Consolidated Tabs (Visual / Media / Teks / Suara) */}
            <div
              className="grid shrink-0 grid-cols-4 gap-1 border-b p-2"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {[
                { id: "visual" as const, label: "Visual", icon: Layers },
                { id: "media" as const, label: "Media", icon: Film },
                { id: "style" as const, label: "Teks", icon: Pencil },
                { id: "audio" as const, label: "Suara", icon: Volume2 },
              ].map((t) => {
                const Icon = t.icon;
                const active = manualTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setManualTab(t.id)}
                    className="inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                      color: active ? "var(--text-primary)" : "var(--text-secondary)",
                      border: active
                        ? "1px solid var(--border-strong)"
                        : "1px solid transparent",
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Active Scene Quick Stepper Bar inside Drawer */}
            {activeScene && (
              <div
                className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={activeSceneIndex <= 0}
                    onClick={() => {
                      const prev = project.scenes[activeSceneIndex - 1];
                      if (prev) {
                        setSelectedSceneId(prev.id);
                        setCurrentTimeMs(prev.startMs);
                      }
                    }}
                    className="ui-btn-secondary flex h-6 w-6 items-center justify-center rounded disabled:opacity-35 cursor-pointer"
                    aria-label="Scene sebelumnya"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-1 font-bold uppercase" style={{ color: roleColor(activeScene.role) }}>
                    {activeSceneIndex + 1}/{project.scenes.length} · {activeScene.role}
                  </span>
                  <button
                    type="button"
                    disabled={activeSceneIndex >= project.scenes.length - 1}
                    onClick={() => {
                      const next = project.scenes[activeSceneIndex + 1];
                      if (next) {
                        setSelectedSceneId(next.id);
                        setCurrentTimeMs(next.startMs);
                      }
                    }}
                    className="ui-btn-secondary flex h-6 w-6 items-center justify-center rounded disabled:opacity-35 cursor-pointer"
                    aria-label="Scene berikutnya"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleSplitAtPlayhead}
                    className="ui-btn-secondary flex h-6 w-6 items-center justify-center rounded cursor-pointer"
                    title="Potong / split scene di posisi playhead (S)"
                    aria-label="Potong scene"
                  >
                    <Scissors className="h-3 w-3" />
                  </button>
                  {lastSplitPair ? (
                    <button
                      type="button"
                      onClick={handleCancelLastSplit}
                      className="ui-btn-secondary inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10px] font-semibold cursor-pointer"
                      style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
                      title="Batalkan split terakhir"
                    >
                      <Undo2 className="h-3 w-3" />
                      Batal Split
                    </button>
                  ) : (
                    project.scenes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleMergeScene(activeScene.id)}
                        className="ui-btn-secondary flex h-6 w-6 items-center justify-center rounded cursor-pointer"
                        title="Gabungkan dengan scene sebelah (Un-split)"
                        aria-label="Gabungkan scene"
                      >
                        <Merge className="h-3 w-3" />
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => handleDuplicateScene(activeScene.id)}
                    className="ui-btn-secondary flex h-6 w-6 items-center justify-center rounded cursor-pointer"
                    title="Duplikat scene"
                    aria-label="Duplikat scene"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={project.scenes.length <= 1 || isCuttingSceneAudio}
                    onClick={() => handleDeleteScene(activeScene.id)}
                    className="ui-btn-secondary flex h-6 w-6 items-center justify-center rounded disabled:opacity-35 cursor-pointer"
                    style={{ color: "var(--danger)" }}
                    title={
                      audioPath
                        ? "Hapus scene beserta suaranya di bagian ini (Ctrl+Z untuk batalkan)"
                        : "Hapus scene"
                    }
                    aria-label="Hapus scene"
                  >
                    {isCuttingSceneAudio ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Trash2 className="h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Drawer Scroll Body */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
              {/* MANUAL TAB 1: VISUAL (FOOTAGE LOKAL <-> AI MOTION) */}
              {manualTab === "visual" && activeScene && (
                <div className="space-y-3.5">
                  <div
                    className="grid grid-cols-2 gap-1 rounded-lg p-1"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveSceneVisualSource("footage")}
                      className="flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor:
                          activeScene.visualSource !== "motion"
                            ? "var(--bg-panel)"
                            : "transparent",
                        color:
                          activeScene.visualSource !== "motion"
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                        border:
                          activeScene.visualSource !== "motion"
                            ? "1px solid var(--border-strong)"
                            : "1px solid transparent",
                      }}
                    >
                      <Film className="h-3.5 w-3.5" />
                      Footage Lokal
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSceneVisualSource("motion")}
                      className="flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor:
                          activeScene.visualSource === "motion"
                            ? "var(--bg-panel)"
                            : "transparent",
                        color:
                          activeScene.visualSource === "motion"
                            ? "var(--accent)"
                            : "var(--text-secondary)",
                        border:
                          activeScene.visualSource === "motion"
                            ? "1px solid var(--accent)"
                            : "1px solid transparent",
                      }}
                    >
                      <Shapes className="h-3.5 w-3.5" />
                      AI Motion
                    </button>
                  </div>

                  {activeScene.visualSource === "motion" ? (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => {
                          setRegenScope("single");
                          setRegenError(null);
                          setShowRegenModal(true);
                        }}
                        className="ui-btn-primary flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold cursor-pointer"
                        title="Regenerasi hanya animasi babak ini tanpa mengubah scene lain yang sudah bagus"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Generate Ulang Scene {activeSceneIndex + 1} Saja
                      </button>

                      {/* Live Custom Mascot Switcher (works instantly on already-generated videos with 0 regenerate!) */}
                      {renderCustomMascotCard()}

                      {!isHyperframeProject(project) ? (
                        <>
                          <AiMotionEditor
                            spec={
                              activeScene.aiMotion ??
                              createDefaultAiMotion("flow_diagram", "carbon", activeScene.text)
                            }
                            sceneText={activeScene.text}
                            onChange={updateActiveSceneAiMotion}
                          />
                          {project.scenes.filter((s) => s.visualSource === "motion").length > 1 && (
                            <button
                              type="button"
                              onClick={() => applyAiMotionThemeToAll()}
                              className="ui-btn-secondary flex w-full items-center justify-center rounded-md py-2 text-xs font-semibold cursor-pointer"
                            >
                              Samakan Tema ke Semua AI Motion
                            </button>
                          )}
                        </>
                      ) : (
                        <div
                          className="rounded-lg p-3 space-y-1.5 text-[11px] leading-relaxed"
                          style={{
                            backgroundColor: "var(--bg-elevated)",
                            border: "1px solid var(--border-subtle)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          <div className="font-semibold" style={{ color: "var(--text-primary)" }}>
                            Edit Visual Animasi Scene {activeSceneIndex + 1}
                          </div>
                          <p>
                            Gunakan panel AI Director di kiri untuk ubah teks, warna, grafik, atau
                            tata letak babak ini secara presisi, atau klik tombol Generate Ulang
                            Scene {activeSceneIndex + 1} Saja di atas.
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Direct 0-Token Motion HUD Editor for Camera Footage Scenes */}
                      {(() => {
                        const bk = loadBrandKit();
                        const resolvedHud = resolveFootageHudDisplay(
                          activeScene,
                          activeSceneIndex,
                          project.meta?.name,
                          bk.handle
                        );
                        const hudCfg = activeScene.footageHud ?? {};
                        const patchHud = (
                          patch: Partial<FootageHudConfig>,
                          recordHistory = true,
                          syncAiTitle?: string
                        ) => {
                          commitProjectChange(
                            (prev) => ({
                              ...prev,
                              scenes: prev.scenes.map((s) =>
                                s.id === activeScene.id
                                  ? {
                                      ...s,
                                      footageHud: { ...(s.footageHud ?? {}), ...patch },
                                      aiMotion:
                                        syncAiTitle !== undefined && s.aiMotion
                                          ? { ...s.aiMotion, title: syncAiTitle }
                                          : s.aiMotion,
                                    }
                                  : s
                              ),
                            }),
                            recordHistory
                          );
                        };
                        const footageSceneCount = project.scenes.filter(
                          (s) => s.visualSource !== "motion"
                        ).length;
                        return (
                          <div
                            className="space-y-2.5 rounded-lg p-3"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-bold">Teks &amp; Motion HUD Footage</div>
                                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                                  Edit langsung gratis (0 token AI) · sinkron saat export
                                </div>
                              </div>
                              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={resolvedHud.enabled}
                                  onChange={(e) => patchHud({ enabled: e.target.checked })}
                                />
                                <span>{resolvedHud.enabled ? "Aktif" : "Mati"}</span>
                              </label>
                            </div>

                            {resolvedHud.enabled && (
                              <div className="space-y-2.5 pt-1">
                                <label className="flex items-center justify-between text-xs cursor-pointer">
                                  <span className="font-medium">Tampilkan Judul &amp; Tag Kiri Atas</span>
                                  <input
                                    type="checkbox"
                                    checked={resolvedHud.showHeadline}
                                    onChange={(e) => patchHud({ showHeadline: e.target.checked })}
                                  />
                                </label>

                                {resolvedHud.showHeadline && (
                                  <div className="space-y-2">
                                    <div>
                                      <label
                                        className="mb-1 block text-[11px] font-semibold"
                                        style={{ color: "var(--text-secondary)" }}
                                      >
                                        Judul Utama (Headline)
                                      </label>
                                      <input
                                        ref={footageHudHeadlineInputRef}
                                        type="text"
                                        value={hudCfg.headline ?? ""}
                                        onChange={(e) =>
                                          patchHud({ headline: e.target.value }, false, e.target.value)
                                        }
                                        placeholder={resolvedHud.autoHeadline}
                                        className="ui-input w-full rounded-md px-2.5 py-1.5 text-xs font-semibold"
                                      />
                                    </div>
                                    <div>
                                      <label
                                        className="mb-1 block text-[11px] font-semibold"
                                        style={{ color: "var(--text-secondary)" }}
                                      >
                                        Tag Bab (Eyebrow)
                                      </label>
                                      <input
                                        type="text"
                                        value={hudCfg.eyebrow ?? ""}
                                        onChange={(e) =>
                                          patchHud({ eyebrow: e.target.value }, false)
                                        }
                                        placeholder={resolvedHud.autoEyebrow}
                                        className="ui-input w-full rounded-md px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                  </div>
                                )}

                                <div
                                  className="space-y-2 border-t pt-2"
                                  style={{ borderColor: "var(--border-subtle)" }}
                                >
                                  <label className="flex items-center justify-between text-xs cursor-pointer">
                                    <span className="font-medium">Ticker Berjalan Bawah</span>
                                    <input
                                      type="checkbox"
                                      checked={resolvedHud.showTicker}
                                      onChange={(e) => patchHud({ showTicker: e.target.checked })}
                                    />
                                  </label>
                                  {resolvedHud.showTicker && (
                                    <input
                                      type="text"
                                      value={hudCfg.tickerText ?? ""}
                                      onChange={(e) =>
                                        patchHud({ tickerText: e.target.value }, false)
                                      }
                                      placeholder={resolvedHud.autoTickerText}
                                      className="ui-input w-full rounded-md px-2.5 py-1.5 text-[11px]"
                                    />
                                  )}
                                </div>
                              </div>
                            )}

                            {footageSceneCount > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextEnabled = resolvedHud.enabled;
                                  const nextShowHead = resolvedHud.showHeadline;
                                  const nextShowTicker = resolvedHud.showTicker;
                                  commitProjectChange((prev) => ({
                                    ...prev,
                                    scenes: prev.scenes.map((s) =>
                                      s.visualSource !== "motion"
                                        ? {
                                            ...s,
                                            footageHud: {
                                              ...(s.footageHud ?? {}),
                                              enabled: nextEnabled,
                                              showHeadline: nextShowHead,
                                              showTicker: nextShowTicker,
                                            },
                                          }
                                        : s
                                    ),
                                  }));
                                  showToast("Setelan Motion HUD diterapkan ke semua klip kamera");
                                }}
                                className="ui-btn-secondary w-full rounded-md py-1.5 text-[11px] font-semibold cursor-pointer"
                              >
                                Terapkan Setelan HUD ke Semua Footage
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      <button
                        type="button"
                        onClick={() => handlePickFootage("active")}
                        className="ui-btn-primary flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold cursor-pointer"
                      >
                        <Upload className="h-4 w-4" />
                        {activeScene.media.path
                          ? "Ganti Footage Scene Ini"
                          : "Pilih Footage untuk Scene Ini"}
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePickFootage("all")}
                        className="ui-btn-secondary flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium cursor-pointer"
                      >
                        <Film className="h-3.5 w-3.5" />
                        Pasang 1 Footage ke Semua Scene
                      </button>

                      {activeScene.media.path && (
                        <div
                          className="space-y-2.5 border-t pt-3"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className="truncate font-mono-num font-semibold"
                              title={activeScene.media.path}
                            >
                              {activeScene.media.path.split(/[\\/]/).pop()}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                commitProjectChange((prev) => ({
                                  ...prev,
                                  scenes: prev.scenes.map((s) =>
                                    s.id === activeScene.id
                                      ? { ...s, media: { ...s.media, path: null, trimStartMs: 0 } }
                                      : s
                                  ),
                                }))
                              }
                              className="shrink-0 text-xs underline cursor-pointer"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Lepas
                            </button>
                          </div>

                          <div>
                            <div className="mb-1 flex items-center justify-between text-xs">
                              <span style={{ color: "var(--text-secondary)" }}>Mulai Klip</span>
                              <span className="font-mono-num" style={{ color: "var(--text-muted)" }}>
                                {formatTimecode(activeScene.media.trimStartMs || 0)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={Math.max(
                                10000,
                                (clipProbes[activeScene.media.path]?.durationMs ??
                                  footageProbe?.durationMs ??
                                  20000) - 1000
                              )}
                              step={200}
                              value={activeScene.media.trimStartMs || 0}
                              onChange={(e) => updateActiveSceneTrimStart(Number(e.target.value))}
                              className="w-full accent-[var(--accent)] cursor-pointer"
                            />
                          </div>

                          {/* Original Clip Audio Mix Toggle & Volume */}
                          <div
                            className="space-y-2 rounded-lg p-2.5"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            <label className="flex items-center justify-between text-xs cursor-pointer">
                              <span className="font-medium">Ikutkan Suara Asli Klip</span>
                              <input
                                type="checkbox"
                                checked={Boolean(activeScene.media.keepAudio)}
                                onChange={(e) => {
                                  const keep = e.target.checked;
                                  commitProjectChange((prev) => ({
                                    ...prev,
                                    scenes: prev.scenes.map((s) =>
                                      s.id === activeScene.id
                                        ? {
                                            ...s,
                                            media: {
                                              ...s.media,
                                              keepAudio: keep,
                                              audioVolume: s.media.audioVolume ?? 0.4,
                                            },
                                          }
                                        : s
                                    ),
                                  }));
                                }}
                              />
                            </label>
                            {activeScene.media.keepAudio && (
                              <div>
                                <div className="mb-1 flex items-center justify-between text-[11px]">
                                  <span style={{ color: "var(--text-secondary)" }}>Volume Suara Klip</span>
                                  <span className="font-mono-num" style={{ color: "var(--text-muted)" }}>
                                    {Math.round((activeScene.media.audioVolume ?? 0.4) * 100)}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.05}
                                  max={1}
                                  step={0.05}
                                  value={activeScene.media.audioVolume ?? 0.4}
                                  onChange={(e) => {
                                    const vol = Number(e.target.value);
                                    commitProjectChange(
                                      (prev) => ({
                                        ...prev,
                                        scenes: prev.scenes.map((s) =>
                                          s.id === activeScene.id
                                            ? { ...s, media: { ...s.media, audioVolume: vol } }
                                            : s
                                        ),
                                      }),
                                      false
                                    );
                                  }}
                                  className="w-full accent-[var(--accent)] cursor-pointer"
                                />
                              </div>
                            )}
                          </div>

                          {/* 1-Click Split-Screen B-Roll Toggle */}
                          <button
                            type="button"
                            onClick={() => {
                              const hasSplit = activeScene.overlays.some((o) => o.type === "split_screen");
                              commitProjectChange((prev) => ({
                                ...prev,
                                scenes: prev.scenes.map((s) => {
                                  if (s.id !== activeScene.id) return s;
                                  if (hasSplit) {
                                    return {
                                      ...s,
                                      overlays: s.overlays.filter((o) => o.type !== "split_screen"),
                                    };
                                  }
                                  const altClip =
                                    projectClipPaths.find((p) => p !== s.media.path) ??
                                    s.media.path;
                                  return {
                                    ...s,
                                    media: { ...s.media, secondaryPath: altClip },
                                    overlays: [
                                      ...s.overlays.filter((o) => o.type !== "split_screen"),
                                      {
                                        id: `ov_split_${Date.now()}`,
                                        type: "split_screen",
                                        text: "B-Roll",
                                        position: "center",
                                      },
                                    ],
                                  };
                                }),
                              }));
                            }}
                            className="ui-btn-secondary flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium cursor-pointer"
                          >
                            {activeScene.overlays.some((o) => o.type === "split_screen")
                              ? "Matikan Split-Screen B-Roll"
                              : "Aktifkan Split-Screen (2 Klip Atas-Bawah)"}
                          </button>
                        </div>
                      )}

                      {projectClipPaths.length > 0 && (
                        <div className="space-y-1.5 border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
                          <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                            Klip di Proyek ({projectClipPaths.length})
                          </div>
                          {projectClipPaths.map((clipPath) => {
                            const isCurrent = activeScene.media.path === clipPath;
                            return (
                              <div
                                key={clipPath}
                                className="flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs"
                                style={{
                                  backgroundColor: isCurrent
                                    ? "var(--accent-soft)"
                                    : "var(--bg-elevated)",
                                }}
                              >
                                <span className="min-w-0 flex-1 truncate font-mono-num">
                                  {clipPath.split(/[\\/]/).pop()}
                                </span>
                                {isCurrent ? (
                                  <span className="shrink-0 font-semibold" style={{ color: "var(--accent)" }}>
                                    Aktif
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => assignClipToActiveScene(clipPath)}
                                    className="ui-btn-secondary shrink-0 rounded px-2 py-0.5 text-xs font-medium cursor-pointer"
                                  >
                                    Pakai
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {footageThumbs.length > 0 && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          {footageThumbs.map((src, i) => (
                            <img
                              key={i}
                              src={src}
                              alt={`Thumbnail ${i + 1}`}
                              className="h-20 w-full rounded object-cover"
                              style={{ border: "1px solid var(--border-subtle)" }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* MANUAL TAB 1B: RAK MEDIA / B-ROLL BIN */}
              {manualTab === "media" && activeScene && (
                <div className="space-y-3.5">
                  <div className="space-y-1">
                    <h3 className="text-xs font-bold">Rak Media &amp; Klip B-Roll</h3>
                    <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      Kumpulkan semua rekaman kamera atau B-Roll mentah di sini, lalu pasang 1 klik ke scene aktif untuk video Hybrid.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleBatchAddBroll}
                    className="ui-btn-primary flex w-full items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    + Tambah Klip B-Roll (Banyak Sekaligus)
                  </button>

                  {projectClipPaths.length === 0 ? (
                    <div
                      className="rounded-lg p-4 text-center text-xs space-y-1"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px dashed var(--border-strong)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <Film className="mx-auto h-5 w-5" style={{ color: "var(--text-muted)" }} />
                      <div className="font-semibold">Rak Media masih kosong</div>
                      <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                        Tambahkan file MP4 / MOV / WEBM untuk dicampur dengan scene animasi.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                        Daftar Klip ({projectClipPaths.length})
                      </div>
                      {projectClipPaths.map((clipPath) => {
                        const fileName = clipPath.split(/[\\/]/).pop() || clipPath;
                        const isActiveMain =
                          activeScene.visualSource !== "motion" &&
                          activeScene.media.path === clipPath;
                        const isActiveSplit =
                          activeScene.overlays.some((o) => o.type === "split_screen") &&
                          activeScene.media.secondaryPath === clipPath;
                        const durMs =
                          clipProbes[clipPath]?.durationMs ??
                          project.footageLibrary?.find((f) => f.path === clipPath)?.durationMs;
                        return (
                          <div
                            key={clipPath}
                            className="rounded-lg p-2.5 space-y-2"
                            style={{
                              backgroundColor: isActiveMain
                                ? "var(--accent-soft)"
                                : "var(--bg-elevated)",
                              border: isActiveMain
                                ? "1px solid var(--accent)"
                                : "1px solid var(--border-subtle)",
                            }}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span
                                className="min-w-0 flex-1 truncate font-semibold"
                                title={clipPath}
                              >
                                {fileName}
                              </span>
                              {durMs ? (
                                <span
                                  className="shrink-0 font-mono-num text-[11px]"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  {(durMs / 1000).toFixed(1)}s
                                </span>
                              ) : null}
                            </div>

                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  assignClipToActiveScene(clipPath);
                                  showToast(`Klip dipasang ke Scene ${activeSceneIndex + 1}`);
                                }}
                                className="ui-btn-secondary rounded-md py-1 text-[11px] font-semibold cursor-pointer"
                                style={
                                  isActiveMain
                                    ? { borderColor: "var(--accent)", color: "var(--accent)" }
                                    : undefined
                                }
                              >
                                {isActiveMain ? "Sedang Dipakai" : "Pasang di Scene Ini"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  commitProjectChange((prev) => ({
                                    ...prev,
                                    scenes: prev.scenes.map((s) =>
                                      s.id === activeScene.id
                                        ? {
                                            ...s,
                                            visualSource: "footage",
                                            media: {
                                              ...s.media,
                                              path: s.media.path || clipPath,
                                              secondaryPath: clipPath,
                                            },
                                            overlays: [
                                              ...s.overlays.filter((o) => o.type !== "split_screen"),
                                              {
                                                id: `ov_split_${Date.now()}`,
                                                type: "split_screen",
                                                text: "B-Roll",
                                                position: "center",
                                              },
                                            ],
                                          }
                                        : s
                                    ),
                                  }));
                                  showToast(`Split-Screen aktif di Scene ${activeSceneIndex + 1}`);
                                }}
                                className="ui-btn-secondary rounded-md py-1 text-[11px] font-medium cursor-pointer"
                                style={
                                  isActiveSplit
                                    ? { borderColor: "var(--accent)", color: "var(--accent)" }
                                    : undefined
                                }
                              >
                                {isActiveSplit ? "Split Aktif" : "Split-Screen"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {activeScene.visualSource !== "motion" && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSceneVisualSource("motion");
                        showToast(`Scene ${activeSceneIndex + 1} dikembalikan ke Animasi AI`);
                      }}
                      className="ui-btn-secondary flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium cursor-pointer"
                    >
                      <Shapes className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                      Kembalikan Scene Ini ke Animasi AI
                    </button>
                  )}
                </div>
              )}

              {/* MANUAL TAB 2: TEKS, DURASI, CAPTION, MOTION & OVERLAY */}
              {manualTab === "style" && activeScene && (
                <div className="space-y-4">
                  {/* Inline Script & Duration */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={activeScene.role}
                        onChange={(e) =>
                          handleChangeSceneRole(activeScene.id, e.target.value as SceneRole)
                        }
                        aria-label="Peran scene"
                        className="ui-input rounded-md px-2 py-1 text-xs font-bold uppercase"
                      >
                        <option value="hook">HOOK</option>
                        <option value="body">BODY</option>
                        <option value="cta">CTA</option>
                      </select>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAdjustSceneDuration(activeScene.id, -500)}
                          className="ui-btn-secondary flex h-6 w-6 items-center justify-center rounded cursor-pointer"
                          aria-label="Kurangi durasi"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[40px] text-center font-mono-num text-xs font-semibold">
                          {((activeScene.endMs - activeScene.startMs) / 1000).toFixed(1)}s
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAdjustSceneDuration(activeScene.id, 500)}
                          className="ui-btn-secondary flex h-6 w-6 items-center justify-center rounded cursor-pointer"
                          aria-label="Tambah durasi"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={activeScene.text}
                      onChange={(e) => handleSceneTextChange(activeScene.id, e.target.value)}
                      className="ui-input w-full resize-none rounded-md p-2.5 text-xs leading-relaxed"
                    />
                  </div>

                  {/* Live Custom Mascot Switcher (accessible from any scene, including Hybrid Scene 1 Footage) */}
                  {renderCustomMascotCard()}

                  {/* Custom Design Direction inside Studio */}
                  <div className="space-y-2 border-t pt-3.5" style={{ borderColor: "var(--border-subtle)" }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <Palette className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                        Arahan Desain Custom
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowStudioDesignEditor((v) => !v)}
                        className="text-xs font-medium hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                      >
                        {showStudioDesignEditor
                          ? "Tutup"
                          : project.globalStyle.customDesign
                            ? "Ganti Referensi"
                            : "+ Dari Referensi"}
                      </button>
                    </div>

                    {project.globalStyle.customDesign && !showStudioDesignEditor && (
                      <div
                        className="rounded-lg p-2.5 space-y-1.5"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          border: "1px solid var(--accent)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold">
                            {project.globalStyle.customDesign.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              commitProjectChange((prev) => ({
                                ...prev,
                                globalStyle: { ...prev.globalStyle, customDesign: null },
                              }))
                            }
                            className="text-[11px] hover:underline cursor-pointer"
                            style={{ color: "var(--text-muted)" }}
                          >
                            Reset
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          {[
                            project.globalStyle.customDesign.palette.bgTop,
                            project.globalStyle.customDesign.palette.bgBottom,
                            project.globalStyle.customDesign.palette.textPrimary,
                            project.globalStyle.customDesign.palette.accentPrimary,
                            project.globalStyle.customDesign.palette.accentSecondary,
                          ].map((hex, i) => (
                            <span
                              key={i}
                              className="h-3.5 w-3.5 rounded-sm"
                              style={{
                                backgroundColor: hex,
                                border: "1px solid rgba(128,128,128,0.35)",
                              }}
                              title={hex}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {showStudioDesignEditor && (
                      <DesignReferencePanel
                        value={studioStyleRef}
                        compact
                        onChange={(res) => {
                          setStudioStyleRef(res);
                          if (res?.customDesign) {
                            commitProjectChange((prev) => ({
                              ...prev,
                              version: "1.1",
                              styleReference: {
                                sourceType: res.sourceType,
                                url: res.url ?? undefined,
                                title: res.title,
                                thumbnails: res.thumbnails,
                                styleDnaSummary: res.styleDnaSummary,
                                customDesign: res.customDesign,
                              },
                              globalStyle: {
                                ...prev.globalStyle,
                                accentColor: res.customDesign.palette.accentPrimary,
                                customDesign: res.customDesign,
                              },
                            }));
                            setShowStudioDesignEditor(false);
                          }
                        }}
                      />
                    )}
                  </div>

                  {/* Caption Style & Accent Color (Applies to Footage scenes in Hybrid, or all scenes in Legacy Canvas) */}
                  {(!isHyperframeProject(project) || hasAnyFootage) && (
                    <div className="space-y-2.5 border-t pt-3.5" style={{ borderColor: "var(--border-subtle)" }}>
                      {isHyperframeProject(project) && (
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold">Gaya Subtitle Klip Kamera</div>
                          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                            Berlaku pada scene Klip Kamera di preview dan hasil export
                          </div>
                        </div>
                      )}
                      <label className="block text-xs font-semibold">Style Kinetic Caption</label>
                      <select
                        value={project.globalStyle.captionPreset}
                        onChange={(e) =>
                          commitProjectChange((prev) => ({
                            ...prev,
                            globalStyle: {
                              ...prev.globalStyle,
                              captionPreset: e.target.value as CaptionPreset,
                            },
                          }))
                        }
                        className="ui-input w-full rounded-md px-2.5 py-2 text-xs font-medium"
                      >
                        {CAPTION_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label} — {p.sample}
                          </option>
                        ))}
                      </select>

                      <div>
                        <div className="mb-1.5 text-xs font-semibold">Warna Sorotan Kata</div>
                        <div className="flex items-center gap-2">
                          {ACCENT_SWATCHES.map((hex) => {
                            const active =
                              project.globalStyle.accentColor.toUpperCase() === hex.toUpperCase();
                            return (
                              <button
                                key={hex}
                                type="button"
                                onClick={() =>
                                  commitProjectChange((prev) => ({
                                    ...prev,
                                    globalStyle: { ...prev.globalStyle, accentColor: hex },
                                  }))
                                }
                                className="h-7 w-7 rounded-full cursor-pointer"
                                style={{
                                  backgroundColor: hex,
                                  border: active
                                    ? "2px solid var(--text-primary)"
                                    : "1px solid var(--border-strong)",
                                }}
                                aria-label={`Pilih warna ${hex}`}
                              />
                            );
                          })}
                        </div>
                      </div>

                      {!isHyperframeProject(project) && (
                        <label className="flex items-center justify-between pt-1 text-xs cursor-pointer">
                          <span>Progress Bar Atas</span>
                          <input
                            type="checkbox"
                            checked={project.globalStyle.showProgressBar}
                            onChange={(e) =>
                              commitProjectChange((prev) => ({
                                ...prev,
                                globalStyle: {
                                  ...prev.globalStyle,
                                  showProgressBar: e.target.checked,
                                },
                              }))
                            }
                          />
                        </label>
                      )}
                    </div>
                  )}

                  {/* Motion, Transition & Overlay (Only visible for Legacy Canvas or active Footage scenes) */}
                  {(!isHyperframeProject(project) || activeScene.visualSource !== "motion") && (
                  <div className="space-y-3 border-t pt-3.5" style={{ borderColor: "var(--border-subtle)" }}>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Motion</label>
                        <select
                          value={activeScene.motion.preset}
                          onChange={(e) => updateActiveSceneMotion(e.target.value as MotionPreset)}
                          className="ui-input w-full rounded-md px-2 py-1.5 text-xs"
                        >
                          {MOTION_PRESETS.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Transisi</label>
                        <select
                          value={activeScene.transitionIn.preset}
                          onChange={(e) =>
                            updateActiveSceneTransition(e.target.value as TransitionPreset)
                          }
                          className="ui-input w-full rounded-md px-2 py-1.5 text-xs"
                        >
                          {TRANSITION_PRESETS.map((tr) => (
                            <option key={tr.id} value={tr.id}>
                              {tr.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold">Visual Overlay</label>
                      <select
                        value={activeScene.overlays[0]?.type ?? "none"}
                        onChange={(e) =>
                          setActiveSceneOverlay(e.target.value as "none" | SceneOverlay["type"])
                        }
                        className="ui-input w-full rounded-md px-2.5 py-2 text-xs"
                      >
                        {OVERLAY_PRESETS.map((ov) => (
                          <option key={ov.id} value={ov.id}>
                            {ov.label}
                          </option>
                        ))}
                      </select>

                      {activeScene.overlays[0] && (
                        <div className="mt-2 space-y-2">
                          {activeScene.overlays[0].type === "notification_banner" && (
                            <input
                              type="text"
                              value={activeScene.overlays[0].title ?? ""}
                              onChange={(e) =>
                                updateActiveSceneOverlayField("title", e.target.value)
                              }
                              placeholder="Judul notifikasi"
                              className="ui-input w-full rounded px-2.5 py-1.5 text-xs"
                            />
                          )}
                          <input
                            type="text"
                            value={activeScene.overlays[0].text}
                            onChange={(e) => updateActiveSceneOverlayField("text", e.target.value)}
                            placeholder="Teks overlay"
                            className="ui-input w-full rounded px-2.5 py-1.5 text-xs"
                          />
                          {activeScene.overlays[0].type === "split_screen" && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={!isTauriRuntime()}
                                onClick={handlePickSecondaryFootage}
                                className="ui-btn-secondary flex-1 rounded-md py-1.5 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                              >
                                {activeScene.media.secondaryPath
                                  ? "Ganti B-Roll Bawah"
                                  : "Pilih B-Roll Bawah"}
                              </button>
                              {activeScene.media.secondaryPath && (
                                <button
                                  type="button"
                                  onClick={clearSecondaryFootage}
                                  className="text-xs underline cursor-pointer"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  )}
                </div>
              )}

              {/* MANUAL TAB 3: SUARA (VOICEOVER, BGM, SFX) */}
              {manualTab === "audio" && activeScene && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold">Voiceover</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleQuickGenerateTts(false)}
                        disabled={!isTauriRuntime() || isGeneratingTts}
                        className="ui-btn-primary inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                      >
                        {isGeneratingTts ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                        Generate TTS
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePickAudio(false)}
                        disabled={!isTauriRuntime()}
                        className="ui-btn-secondary inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                      >
                        <Music className="h-3.5 w-3.5" />
                        File Lokal
                      </button>
                    </div>
                    {audioPath && (
                      <p className="truncate font-mono-num text-xs" style={{ color: "var(--text-secondary)" }}>
                        {audioPath.split(/[\\/]/).pop()}
                      </p>
                    )}
                  </div>

                  {/* BGM */}
                  <div className="space-y-2.5 border-t pt-3.5" style={{ borderColor: "var(--border-subtle)" }}>
                    <label className="block text-xs font-semibold">Backsound (BGM)</label>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={project.globalStyle.bgm.preset || "none"}
                        onChange={(e) =>
                          commitProjectChange((prev) => ({
                            ...prev,
                            globalStyle: {
                              ...prev.globalStyle,
                              bgm: { ...prev.globalStyle.bgm, preset: e.target.value },
                            },
                          }))
                        }
                        className="ui-input min-w-0 flex-1 rounded-md px-2.5 py-2 text-xs font-medium"
                      >
                        <option value="none">Tanpa BGM</option>
                        {(audioCatalog.bgm.length > 0 ? audioCatalog.bgm : BGM_PRESETS).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={
                          !project.globalStyle.bgm.preset ||
                          project.globalStyle.bgm.preset === "none" ||
                          !isTauriRuntime()
                        }
                        onClick={handleToggleAuditionBgm}
                        className="ui-btn-secondary flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md disabled:opacity-40 cursor-pointer"
                        aria-label={isAuditioningBgm ? "Stop BGM" : "Tes BGM"}
                      >
                        {isAuditioningBgm ? (
                          <Square className="h-3 w-3 fill-current" style={{ color: "var(--accent)" }} />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    {project.globalStyle.bgm.preset && project.globalStyle.bgm.preset !== "none" && (
                      <div>
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span style={{ color: "var(--text-secondary)" }}>Volume BGM</span>
                          <span className="font-mono-num" style={{ color: "var(--text-muted)" }}>
                            {Math.round((project.globalStyle.bgm.volume ?? 0.24) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={60}
                          step={1}
                          value={Math.round((project.globalStyle.bgm.volume ?? 0.24) * 100)}
                          onChange={(e) => {
                            const vol = Number(e.target.value) / 100;
                            if (auditionAudioRef.current) auditionAudioRef.current.volume = vol;
                            commitProjectChange(
                              (prev) => ({
                                ...prev,
                                globalStyle: {
                                  ...prev.globalStyle,
                                  bgm: { ...prev.globalStyle.bgm, volume: vol },
                                },
                              }),
                              false
                            );
                          }}
                          className="w-full accent-[var(--accent)] cursor-pointer"
                        />
                      </div>
                    )}

                    <label className="flex items-center justify-between pt-1 text-xs cursor-pointer">
                      <span>Auto-Ducking BGM (-14 dB)</span>
                      <input
                        type="checkbox"
                        checked={project.globalStyle.bgm.autoDucking}
                        onChange={(e) =>
                          commitProjectChange((prev) => ({
                            ...prev,
                            globalStyle: {
                              ...prev.globalStyle,
                              bgm: { ...prev.globalStyle.bgm, autoDucking: e.target.checked },
                            },
                          }))
                        }
                      />
                    </label>
                  </div>

                  {/* Scene SFX */}
                  <div className="space-y-2 border-t pt-3.5" style={{ borderColor: "var(--border-subtle)" }}>
                    <label className="block text-xs font-semibold">
                      SFX Scene {activeSceneIndex + 1}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={activeScene.sfx[0]?.preset ?? "none"}
                        onChange={(e) => updateActiveSceneSfx(e.target.value)}
                        className="ui-input min-w-0 flex-1 rounded-md px-2.5 py-2 text-xs font-medium"
                      >
                        <option value="none">Tanpa SFX</option>
                        {audioCatalog.sfx.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label} ({item.category})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={
                          !activeScene.sfx[0]?.preset ||
                          activeScene.sfx[0]?.preset === "none" ||
                          !isTauriRuntime()
                        }
                        onClick={() =>
                          activeScene.sfx[0]?.preset && handleAuditionSfx(activeScene.sfx[0].preset)
                        }
                        className="ui-btn-secondary flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md disabled:opacity-40 cursor-pointer"
                        aria-label="Tes SFX"
                      >
                        <Play
                          className="h-3.5 w-3.5"
                          style={{
                            color:
                              auditioningSfxId && auditioningSfxId === activeScene.sfx[0]?.preset
                                ? "var(--accent)"
                                : "currentColor",
                          }}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </main>

      {/* EXPORT MP4 MODAL */}
      {showExportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.62)" }}
          onClick={() => !isExporting && setShowExportModal(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-xl shadow-2xl"
            style={{
              backgroundColor: "var(--bg-panel)",
              border: "1px solid var(--border-strong)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between border-b px-5 py-3.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div>
                <h2 className="text-sm font-bold">Export Video Lokal (MP4)</h2>
                <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                  Unlimited, tanpa watermark, diproses langsung di perangkat lo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isExporting) {
                    setShowExportModal(false);
                  } else {
                    handleCancelExport(isCancellingExport);
                  }
                }}
                className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded cursor-pointer"
                title={
                  isExporting
                    ? isCancellingExport
                      ? "Tutup paksa jendela export"
                      : "Batalkan export"
                    : "Tutup"
                }
                aria-label="Tutup modal export"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                    Resolusi
                  </label>
                  <select
                    disabled={isExporting}
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as "1080p" | "720p")}
                    className="ui-input w-full rounded-md px-2.5 py-2 text-xs font-medium"
                  >
                    <option value="1080p">1080×1920 (Full HD)</option>
                    <option value="720p">720×1280 (Draft Cepat)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                    Frame Rate
                  </label>
                  <select
                    disabled={isExporting}
                    value={exportFps}
                    onChange={(e) => setExportFps(Number(e.target.value) as 30 | 60)}
                    className="ui-input w-full rounded-md px-2.5 py-2 text-xs font-medium"
                  >
                    <option value={30}>30 FPS</option>
                    <option value={60}>60 FPS</option>
                  </select>
                </div>
              </div>

              <div
                className="grid grid-cols-3 gap-2 rounded-lg p-3 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div>
                  <div style={{ color: "var(--text-muted)" }}>Durasi</div>
                  <div className="mt-0.5 font-mono-num font-semibold">
                    {formatTimecode(totalDurationMs)}
                  </div>
                </div>
                <div>
                  <div style={{ color: "var(--text-muted)" }}>Estimasi</div>
                  <div className="mt-0.5 font-mono-num font-semibold">
                    ~{formatBytes(estimateExportSizeBytes(totalDurationMs, resolution, exportFps))}
                  </div>
                </div>
                <div>
                  <div style={{ color: "var(--text-muted)" }}>Engine</div>
                  <div className="mt-0.5 font-mono-num font-semibold">
                    {webCodecs.avcSupported ? "H.264" : "Canvas"} ·{" "}
                    {sidecarStatus?.ffmpegReady ? "FFmpeg" : "Web"}
                  </div>
                </div>
              </div>

              {!audioPath && (
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>Sertakan audio demo (tes muxing FFmpeg)</span>
                  <input
                    type="checkbox"
                    disabled={isExporting}
                    checked={generateDemoAudio}
                    onChange={(e) => setGenerateDemoAudio(e.target.checked)}
                  />
                </label>
              )}

              {(isExporting || exportMessage) && (
                <div
                  className="rounded-lg p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    {[
                      { id: "init", label: "1. Siapkan" },
                      { id: "encoding", label: "2. Encode" },
                      { id: "muxing", label: "3. Mix Audio" },
                    ].map((st) => {
                      const order = { idle: 0, init: 1, encoding: 2, muxing: 3, done: 4 };
                      const curOrder = order[exportStage];
                      const stOrder = order[st.id as "init" | "encoding" | "muxing"];
                      const active = curOrder === stOrder;
                      const done = curOrder > stOrder;
                      return (
                        <div
                          key={st.id}
                          className="rounded px-2 py-1 text-center font-medium"
                          style={{
                            backgroundColor: active ? "var(--accent-soft)" : "var(--bg-panel)",
                            color: done
                              ? "var(--success)"
                              : active
                                ? "var(--accent)"
                                : "var(--text-muted)",
                          }}
                        >
                          {st.label}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Progress Render</span>
                    <span className="font-mono-num font-semibold">{Math.round(exportPct)}%</span>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: "var(--bg-panel)" }}
                  >
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, exportPct))}%`,
                        backgroundColor: "var(--accent)",
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate" style={{ color: "var(--text-secondary)" }}>
                      {exportMessage}
                    </span>
                    {isExporting && (
                      <span className="shrink-0 font-mono-num" style={{ color: "var(--text-muted)" }}>
                        Sisa ~{formatEta(exportEtaMs)}
                      </span>
                    )}
                    {!isExporting && exportElapsedMs > 0 && exportStage === "done" && (
                      <span className="shrink-0 font-mono-num" style={{ color: "var(--success)" }}>
                        Selesai {formatEta(exportElapsedMs)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {exportError && (
                <div
                  className="rounded-lg p-3 text-xs"
                  style={{
                    backgroundColor: "var(--danger-soft)",
                    border: "1px solid var(--danger)",
                    color: "var(--danger)",
                  }}
                >
                  {exportError}
                </div>
              )}

              {exportResult && (
                <div
                  className="rounded-lg p-3 text-xs"
                  style={{
                    backgroundColor: "var(--success-soft)",
                    border: "1px solid var(--success)",
                  }}
                >
                  <div
                    className="flex items-center gap-1.5 font-semibold"
                    style={{ color: "var(--success)" }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Export MP4 Selesai
                  </div>
                  <p
                    className="mt-1 break-all font-mono-num text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {exportResult.outputPath}
                  </p>
                  <div
                    className="mt-1 flex items-center justify-between font-mono-num text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <span>{formatBytes(exportResult.fileSizeBytes)}</span>
                    <span>{formatTimecode(exportResult.durationMs)}</span>
                  </div>
                  {isTauriRuntime() && (
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => revealInExplorer(exportResult.outputPath)}
                        className="ui-btn-secondary flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Buka di Folder
                      </button>
                      <button
                        type="button"
                        disabled={isSavingCover}
                        onClick={handleSaveCoverPng}
                        className="ui-btn-secondary flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Simpan Cover PNG
                      </button>
                    </div>
                  )}
                </div>
              )}

              {remotionExportDir && (
                <div
                  className="rounded-lg p-3 text-xs"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    border: "1px solid var(--accent)",
                  }}
                >
                  <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--accent)" }}>
                    <Code2 className="h-4 w-4" />
                    Proyek Remotion (.tsx) Siap Render
                  </div>
                  <p className="mt-1 break-all font-mono-num text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    {remotionExportDir}
                  </p>
                  <p className="mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                    Jalankan <code>npm install &amp;&amp; npm run build</code> di folder tersebut untuk render via Remotion CLI.
                  </p>
                  {isTauriRuntime() && (
                    <button
                      type="button"
                      onClick={() => revealInExplorer(remotionExportDir)}
                      className="ui-btn-secondary mt-2 flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Buka Folder Remotion
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {isTauriRuntime() && !isExporting ? (
                  <button
                    type="button"
                    disabled={isExportingRemotion}
                    onClick={handleExportRemotionProject}
                    className="ui-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    title="Ekspor proyek siap jalan ke format Remotion (.tsx) beserta audio dubbing"
                  >
                    {isExportingRemotion ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Code2 className="h-3.5 w-3.5" />
                    )}
                    Export Remotion (.tsx)
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                {isExporting ? (
                  <button
                    type="button"
                    onClick={() => handleCancelExport(isCancellingExport)}
                    className="ui-btn-secondary h-9 rounded-md px-3.5 text-xs font-semibold cursor-pointer"
                    style={{ color: "var(--danger)" }}
                  >
                    {isCancellingExport ? "Tutup Paksa" : "Batalkan"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowExportModal(false)}
                    className="ui-btn-secondary h-9 rounded-md px-3.5 text-xs font-medium cursor-pointer"
                  >
                    Tutup
                  </button>
                )}
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExport}
                  className="ui-btn-primary inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {isExporting ? `Rendering ${Math.round(exportPct)}%` : "Mulai Export MP4"}
                </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POWER-USER JSON INSPECTOR MODAL (Ctrl+Shift+J) */}
      {showJsonModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.6)" }}
          onClick={() => setShowJsonModal(false)}
        >
          <div
            className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl shadow-2xl"
            style={{
              backgroundColor: "var(--bg-panel)",
              border: "1px solid var(--border-strong)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span className="font-mono-num text-xs font-semibold">project.synk.json</span>
              <button
                type="button"
                onClick={() => setShowJsonModal(false)}
                className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre
              className="min-h-0 flex-1 overflow-auto p-4 font-mono-num text-xs leading-relaxed"
              style={{
                backgroundColor: "var(--bg-canvas-well)",
                color: "var(--text-secondary)",
              }}
            >
              {JSON.stringify(project, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {/* 1-CLICK REGENERATE ALL VIDEO MODAL */}
      {showRegenModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.55)" }}
          onClick={() => {
            if (!isRegeneratingAll) setShowRegenModal(false);
          }}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-xl shadow-2xl"
            style={{
              backgroundColor: "var(--bg-panel)",
              border: "1px solid var(--border-strong)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                <RefreshCw className="h-4 w-4" style={{ color: "var(--accent)" }} />
                {regenScope === "single"
                  ? `Generate Ulang Scene ${activeSceneIndex + 1} Saja`
                  : "Generate Ulang Seluruh Video"}
              </div>
              <button
                type="button"
                disabled={isRegeneratingAll}
                onClick={() => setShowRegenModal(false)}
                className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 p-4 text-xs">
              <div
                className="grid grid-cols-2 gap-1 rounded-lg p-1"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <button
                  type="button"
                  disabled={isRegeneratingAll}
                  onClick={() => setRegenScope("single")}
                  className="rounded-md py-1.5 text-xs font-semibold cursor-pointer transition-colors"
                  style={{
                    backgroundColor: regenScope === "single" ? "var(--bg-panel)" : "transparent",
                    color: regenScope === "single" ? "var(--accent)" : "var(--text-secondary)",
                    border:
                      regenScope === "single"
                        ? "1px solid var(--accent)"
                        : "1px solid transparent",
                  }}
                >
                  Hanya Scene {activeSceneIndex + 1}
                </button>
                <button
                  type="button"
                  disabled={isRegeneratingAll}
                  onClick={() => setRegenScope("all")}
                  className="rounded-md py-1.5 text-xs font-semibold cursor-pointer transition-colors"
                  style={{
                    backgroundColor: regenScope === "all" ? "var(--bg-panel)" : "transparent",
                    color: regenScope === "all" ? "var(--text-primary)" : "var(--text-secondary)",
                    border:
                      regenScope === "all"
                        ? "1px solid var(--border-strong)"
                        : "1px solid transparent",
                  }}
                >
                  Seluruh Video ({project.scenes.length} Scene)
                </button>
              </div>

              <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                {regenScope === "single"
                  ? activeScene?.visualSource !== "motion"
                    ? `Scene ${activeSceneIndex + 1} saat ini memakai Klip Kamera. Jika dilanjutkan, scene ini akan diubah menjadi animasi AI baru (klip kamera tetap aman di Rak Media) dan scene lain tetap utuh.`
                    : `Hanya visual Scene ${activeSceneIndex + 1} yang dibuat ulang — animasi scene lain yang sudah bagus tetap utuh.`
                  : "Naskah, suara dubbing, dan klip kamera yang sudah ada tetap dipertahankan — hanya visual seluruh adegan yang dibuat ulang dari awal."}{" "}
                Kamu tetap bisa tekan{" "}
                <strong style={{ color: "var(--text-primary)" }}>Ctrl+Z</strong> untuk kembali ke versi sebelumnya.
              </p>

              {regenScope === "all" && (
                <div className="space-y-1.5">
                  <label className="block font-semibold">Pendekatan Visual</label>
                  <select
                    value={regenMedium}
                    disabled={isRegeneratingAll}
                    onChange={(e) => setRegenMedium(e.target.value as typeof regenMedium)}
                    className="ui-input w-full rounded-md px-2.5 py-2 text-xs"
                  >
                    <option value="auto">Otomatis (Ikuti Referensi &amp; Naskah)</option>
                    <option value="interactive_editorial">Editorial Interaktif (Kartu UI + Maskot)</option>
                    <option value="hyperframe">Sinematik 3D + Teks Editorial</option>
                    <option value="3d_diorama">Animasi 3D</option>
                    <option value="2d_freeform">Animasi 2D Kustom</option>
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-semibold">Catatan Perubahan (Opsional)</label>
                <textarea
                  rows={2}
                  disabled={isRegeneratingAll}
                  value={regenNote}
                  onChange={(e) => setRegenNote(e.target.value)}
                  placeholder={
                    regenScope === "single"
                      ? "Contoh: ubah jadi ilustrasi anak belajar coding, hilangkan layar kosong, warna lebih kontras..."
                      : "Contoh: buat lebih minimalis, tema terang bersih, hindari kotak menumpuk..."
                  }
                  className="ui-input w-full resize-none rounded-md p-2.5 text-xs leading-relaxed"
                />
              </div>

              {isRegeneratingAll && (
                <div
                  className="flex items-center gap-2 rounded-lg p-3"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: "var(--accent)" }} />
                  <span className="truncate font-medium">
                    {regenStatusText || "Sedang membuat ulang visual video..."}
                  </span>
                </div>
              )}

              {regenError && (
                <div
                  className="rounded-lg p-2.5 text-xs"
                  style={{
                    backgroundColor: "var(--danger-soft)",
                    border: "1px solid var(--danger)",
                    color: "var(--danger)",
                  }}
                >
                  {regenError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (isRegeneratingAll) {
                      regenRunIdRef.current += 1;
                      setIsRegeneratingAll(false);
                      setRegenStatusText("");
                    } else {
                      setShowRegenModal(false);
                    }
                  }}
                  className="ui-btn-secondary h-8 rounded-md px-3 text-xs font-semibold cursor-pointer"
                >
                  {isRegeneratingAll ? "Hentikan" : "Batal"}
                </button>
                <button
                  type="button"
                  disabled={isRegeneratingAll}
                  onClick={() =>
                    regenScope === "single" ? handleRegenerateSingleScene() : handleRegenerateAllVideo()
                  }
                  className="ui-btn-primary inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {isRegeneratingAll ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {isRegeneratingAll
                    ? "Sedang Generate..."
                    : regenScope === "single"
                      ? `Generate Ulang Scene ${activeSceneIndex + 1}`
                      : "Generate Ulang Seluruh Video"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KEYBOARD SHORTCUTS CHEAT SHEET MODAL (?) */}
      {showShortcutsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.55)" }}
          onClick={() => setShowShortcutsModal(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-xl shadow-2xl"
            style={{
              backgroundColor: "var(--bg-panel)",
              border: "1px solid var(--border-strong)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                <HelpCircle className="h-4 w-4" style={{ color: "var(--accent)" }} />
                Pintasan Keyboard Studio
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="ui-btn-secondary flex h-7 w-7 items-center justify-center rounded cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y p-4 text-xs" style={{ borderColor: "var(--border-subtle)" }}>
              {[
                { key: "Spasi / K", desc: "Putar atau jeda preview video" },
                { key: "J / L", desc: "Lompat ke scene sebelumnya / berikutnya" },
                { key: "← / →", desc: "Geser timeline mundur / maju 0.5 detik" },
                { key: "S", desc: "Potong / pecah scene di posisi jarum (Split)" },
                { key: "M", desc: "Bisukan / nyalakan semua suara preview" },
                { key: "Ctrl + Z / Y", desc: "Undo / Redo perubahan terakhir" },
                { key: "Esc", desc: "Keluar dari mode fokus layar penuh" },
                { key: "?", desc: "Buka atau tutup panduan pintasan ini" },
              ].map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-3 py-2.5"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span style={{ color: "var(--text-secondary)" }}>{row.desc}</span>
                  <kbd
                    className="font-mono-num shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      border: "1px solid var(--border-strong)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {row.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* NON-BLOCKING FLOATING STUDIO TOAST */}
      {toastMsg && (
        <div
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg px-4 py-2 text-xs font-semibold shadow-lg"
          style={{
            backgroundColor: "var(--text-primary)",
            color: "var(--bg-panel)",
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
