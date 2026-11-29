export interface BrandKit {
  handle: string;
  badgeTitle: string;
  badgeSubtitle: string;
  showBadge: boolean;
  accentColor: string;
  defaultVoice: string;
  defaultTtsEngine: "auto" | "gemini" | "openai" | "windows_offline";
  logoDataUrl: string | null;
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
