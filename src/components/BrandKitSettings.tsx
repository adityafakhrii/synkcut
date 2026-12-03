import { useState } from "react";
import { Check, ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import {
  DEFAULT_BRAND_KIT,
  loadBrandKit,
  readMascotFileAsDataUrl,
  saveBrandKit,
  type BrandKit,
  type MascotMode,
} from "../lib/brandKit";

const BRAND_SWATCHES = [
  "#057A55",
  "#0B63A6",
  "#EE4E1B",
  "#D97706",
  "#2563EB",
  "#E11D48",
  "#141413",
];

const VOICE_OPTIONS = [
  { id: "Kore", label: "Kore — Tegas & Jelas (Gemini)" },
  { id: "Aoede", label: "Aoede — Hangat & Natural (Gemini)" },
  { id: "Puck", label: "Puck — Santai & Energik (Gemini)" },
  { id: "Charon", label: "Charon — Berat & Informatif (Gemini)" },
  { id: "nova", label: "Nova — Cerah & Modern (OpenAI)" },
  { id: "coral", label: "Coral — Ramah & Natural (OpenAI)" },
];

export default function BrandKitSettings() {
  const [kit, setKit] = useState<BrandKit>(() => loadBrandKit());
  const [savedFeedback, setSavedFeedback] = useState(false);

  function updateKit(patch: Partial<BrandKit>) {
    const next = { ...kit, ...patch };
    setKit(next);
    saveBrandKit(next);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1800);
  }

  function handleLogoUpload(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateKit({ logoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleMascotUpload(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readMascotFileAsDataUrl(file, 512);
      updateKit({ mascotMode: "custom", mascotDataUrl: dataUrl });
    } catch {
      // Ignore unreadable image
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight">Brand Kit &amp; Profil Kreator</h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
            Atur sekali saja — handle, warna utama, logo, dan suara favoritmu otomatis dipakai di setiap proyek baru.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {savedFeedback && (
            <span
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold"
              style={{ backgroundColor: "var(--success-soft)", color: "var(--success)" }}
            >
              <Check className="h-3.5 w-3.5" />
              Tersimpan otomatis
            </span>
          )}
          <button
            type="button"
            onClick={() => updateKit({ ...DEFAULT_BRAND_KIT })}
            className="ui-btn-secondary inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Bawaan
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Creator Identity & Folder Badge */}
        <div className="ui-panel rounded-xl p-5 space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
              Identitas Kreator &amp; Badge Editorial Interaktif
            </h3>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={kit.showBadge}
                onChange={(e) => updateKit({ showBadge: e.target.checked })}
              />
              Tampilkan badge di video
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Handle Akun</label>
              <input
                type="text"
                value={kit.handle}
                onChange={(e) => updateKit({ handle: e.target.value })}
                placeholder="@namakamu"
                className="ui-input h-9 w-full rounded-md px-3 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Judul Badge Mini</label>
              <input
                type="text"
                value={kit.badgeTitle}
                onChange={(e) => updateKit({ badgeTitle: e.target.value })}
                placeholder="WHAT-IF LAB"
                className="ui-input h-9 w-full rounded-md px-3 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Subjudul / Tagline Singkat</label>
            <input
              type="text"
              value={kit.badgeSubtitle}
              onChange={(e) => updateKit({ badgeSubtitle: e.target.value })}
              placeholder="AI • VIBE • WEB"
              className="ui-input h-9 w-full rounded-md px-3 text-xs font-mono-num"
            />
          </div>

          {/* Live Mini Folder Badge Preview */}
          <div
            className="rounded-lg p-3.5 flex items-center justify-between gap-4"
            style={{
              backgroundColor: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div>
              <div className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                Pratinjau Badge Video
              </div>
              <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                {kit.showBadge
                  ? "Muncul di sudut kiri bawah pada gaya Editorial Interaktif."
                  : "Badge disembunyikan agar layar lebih bersih."}
              </p>
            </div>
            {kit.showBadge && (
              <div className="shrink-0">
                <div
                  className="inline-block rounded-t-md px-2 py-0.5 font-mono-num text-[10px] font-bold text-white"
                  style={{ backgroundColor: "#2563EB", border: "1.5px solid #141413", borderBottom: 0 }}
                >
                  {kit.handle || "@kamu"}
                </div>
                <div
                  className="rounded-md rounded-tl-none px-3 py-1.5"
                  style={{
                    backgroundColor: "#FBFBF9",
                    border: "1.5px solid #141413",
                    color: "#141413",
                    boxShadow: "3px 3px 0 #141413",
                  }}
                >
                  <div className="text-xs font-black leading-tight">
                    {(kit.badgeTitle || "DEEP DIVE").slice(0, 14)}
                  </div>
                  <div className="font-mono-num text-[9px] font-bold text-neutral-500">
                    {(kit.badgeSubtitle || "TECH • INSIGHT").slice(0, 18)}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Brand Color, Default Voice & Logo */}
        <div className="ui-panel rounded-xl p-5 space-y-4 lg:col-span-5">
          <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Warna, Suara &amp; Logo
          </h3>

          <div>
            <label className="mb-1.5 block text-xs font-semibold">Warna Brand Utama</label>
            <div className="flex flex-wrap items-center gap-2">
              {BRAND_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => updateKit({ accentColor: hex })}
                  className="h-7 w-7 rounded-full cursor-pointer transition-transform hover:scale-105"
                  style={{
                    backgroundColor: hex,
                    border:
                      kit.accentColor.toUpperCase() === hex
                        ? "2.5px solid var(--text-primary)"
                        : "1px solid var(--border-strong)",
                  }}
                  aria-label={`Pilih warna ${hex}`}
                />
              ))}
              <input
                type="color"
                value={kit.accentColor}
                onChange={(e) => updateKit({ accentColor: e.target.value })}
                className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent"
                title="Pilih warna bebas"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Suara AI Default</label>
            <select
              value={kit.defaultVoice}
              onChange={(e) => updateKit({ defaultVoice: e.target.value })}
              className="ui-input h-9 w-full rounded-md px-2.5 text-xs font-medium"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold">Logo / Watermark (Opsional)</label>
            {kit.logoDataUrl ? (
              <div
                className="flex items-center justify-between gap-3 rounded-lg p-2.5"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <img
                  src={kit.logoDataUrl}
                  alt="Logo brand"
                  className="h-10 w-10 rounded object-contain bg-white p-1"
                />
                <button
                  type="button"
                  onClick={() => updateKit({ logoDataUrl: null })}
                  className="ui-btn-secondary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer"
                  style={{ color: "var(--danger)" }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Logo
                </button>
              </div>
            ) : (
              <label
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-dashed py-3 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px dashed var(--border-strong)",
                  color: "var(--text-secondary)",
                }}
              >
                <ImagePlus className="h-4 w-4" />
                Upload Logo PNG / SVG
                <input
                  type="file"
                  accept="image/png,image/svg+xml,image/webp,image/jpeg"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <div
            className="space-y-2.5 border-t pt-3.5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div>
              <label className="block text-xs font-semibold">Maskot Animasi (Ganti Kodi)</label>
              <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                Upload PNG/WebP transparan maskot brand (mis. Coding Junior) — otomatis berlaku di video baru maupun yang sudah jadi.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: "kodi", label: "Kodi Bawaan" },
                  { id: "custom", label: "Maskot Custom" },
                  { id: "none", label: "Tanpa Maskot" },
                ] as Array<{ id: MascotMode; label: string }>
              ).map((m) => {
                const active = kit.mascotMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateKit({ mascotMode: m.id })}
                    className="rounded-md py-1.5 text-[11px] font-semibold cursor-pointer"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                      border: active
                        ? "1px solid var(--accent)"
                        : "1px solid var(--border-subtle)",
                      color: active ? "var(--accent)" : "var(--text-secondary)",
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {kit.mascotDataUrl ? (
              <div
                className="flex items-center justify-between gap-3 rounded-lg p-2.5"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="flex items-center gap-2.5">
                  <img
                    src={kit.mascotDataUrl}
                    alt="Maskot custom"
                    className="h-12 w-12 rounded object-contain p-1"
                    style={{ backgroundColor: "rgba(255,255,255,0.08)" }}
                  />
                  <div className="text-[11px]">
                    <div className="font-semibold">Maskot Custom Aktif</div>
                    <label
                      className="underline cursor-pointer"
                      style={{ color: "var(--accent)" }}
                    >
                      Ganti gambar
                      <input
                        type="file"
                        accept="image/png,image/webp,image/svg+xml"
                        onChange={handleMascotUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updateKit({ mascotDataUrl: null, mascotMode: "kodi" })}
                  className="ui-btn-secondary inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer"
                  style={{ color: "var(--danger)" }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </div>
            ) : (
              <label
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-dashed py-3 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px dashed var(--border-strong)",
                  color: "var(--text-secondary)",
                }}
              >
                <ImagePlus className="h-4 w-4" />
                Upload Maskot PNG Transparan
                <input
                  type="file"
                  accept="image/png,image/webp,image/svg+xml"
                  onChange={handleMascotUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
