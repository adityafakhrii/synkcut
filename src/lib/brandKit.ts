export type MascotMode = "kodi" | "custom" | "none";

export interface BrandKit {
  handle: string;
  badgeTitle: string;
  badgeSubtitle: string;
  showBadge: boolean;
  accentColor: string;
  defaultVoice: string;
  defaultTtsEngine: "auto" | "gemini" | "openai" | "windows_offline";
  logoDataUrl: string | null;
  mascotMode: MascotMode;
  mascotDataUrl: string | null;
}

const STORAGE_KEY = "synkcut_brand_kit_v1";

export const DEFAULT_BRAND_KIT: BrandKit = {
  handle: "@synkcut",
  badgeTitle: "DEEP DIVE",
  badgeSubtitle: "TECH • INSIGHT",
  showBadge: true,
  accentColor: "#057A55",
  defaultVoice: "Kore",
  defaultTtsEngine: "auto",
  logoDataUrl: null,
  mascotMode: "kodi",
  mascotDataUrl: null,
};

export function loadBrandKit(): BrandKit {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BRAND_KIT };
    const parsed = JSON.parse(raw) as Partial<BrandKit>;
    return {
      handle: typeof parsed.handle === "string" ? parsed.handle : DEFAULT_BRAND_KIT.handle,
      badgeTitle:
        typeof parsed.badgeTitle === "string" ? parsed.badgeTitle : DEFAULT_BRAND_KIT.badgeTitle,
      badgeSubtitle:
        typeof parsed.badgeSubtitle === "string"
          ? parsed.badgeSubtitle
          : DEFAULT_BRAND_KIT.badgeSubtitle,
      showBadge: typeof parsed.showBadge === "boolean" ? parsed.showBadge : true,
      accentColor:
        typeof parsed.accentColor === "string" && parsed.accentColor.startsWith("#")
          ? parsed.accentColor
          : DEFAULT_BRAND_KIT.accentColor,
      defaultVoice:
        typeof parsed.defaultVoice === "string" && parsed.defaultVoice
          ? parsed.defaultVoice
          : DEFAULT_BRAND_KIT.defaultVoice,
      defaultTtsEngine:
        parsed.defaultTtsEngine === "gemini" ||
        parsed.defaultTtsEngine === "openai" ||
        parsed.defaultTtsEngine === "windows_offline"
          ? parsed.defaultTtsEngine
          : "auto",
      logoDataUrl: typeof parsed.logoDataUrl === "string" ? parsed.logoDataUrl : null,
      mascotMode:
        parsed.mascotMode === "custom" || parsed.mascotMode === "none"
          ? parsed.mascotMode
          : "kodi",
      mascotDataUrl: typeof parsed.mascotDataUrl === "string" ? parsed.mascotDataUrl : null,
    };
  } catch {
    return { ...DEFAULT_BRAND_KIT };
  }
}

export function saveBrandKit(next: BrandKit): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Downscales an uploaded PNG/WebP/SVG mascot image cleanly to max 512px preserving transparency,
 * keeping project JSON & localStorage fast and lightweight.
 */
export function readMascotFileAsDataUrl(file: File, maxDim = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file maskot."));
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) {
        reject(new Error("File maskot kosong."));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        try {
          const nw = img.naturalWidth || maxDim;
          const nh = img.naturalHeight || maxDim;
          const scale = Math.min(1, maxDim / Math.max(nw, nh));
          const w = Math.max(32, Math.round(nw * scale));
          const h = Math.max(32, Math.round(nh * scale));
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d");
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL("image/png"));
        } catch {
          resolve(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
