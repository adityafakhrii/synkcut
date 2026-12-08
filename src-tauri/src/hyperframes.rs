use crate::ai::{call_llm_json, rescale_beats_to_duration, strip_json_fences, StoryboardBeat};
use crate::audio::WordTimestamp;
use crate::byok;
use crate::motion_skills;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

const HYPERFRAMES_S3_SDK_REFERENCE: &str = r#"=== SYNKCUT v3.0 HYPERFRAMES + 6-SKILL ENGINE CONTRACT ===
Write ONE complete, self-contained 1080x1920 HTML5 document (`<!DOCTYPE html>...</html>`) combining:
1. HyperFrames deterministic seeking (`window.render(tSec)` + `window.__timelines = { main: masterTl }`)
2. Three.js r187 via local offline `./vendor/s3-kit.js` (`import * as S3 from './vendor/s3-kit.js'; const { THREE } = S3;`)
3. GSAP 3 via local offline `<script src="./vendor/gsap.min.js"></script>`
4. Design DNA CSS custom properties (`:root { --paper, --ink, --ink-secondary, --hairline, --accent, ... }`)
5. Motion Design SVG layer (`<svg id="hud-svg" viewBox="0 0 1080 1920">`) for 3D-tracked museum hairline pointers
6. Genjutsu + Impeccable + Unslop anti-slop discipline (0% neon glows, 0% eyebrow pills above headings, 0% glassmorphism blur cards, 0% corner brackets, 0% emoji in UI, WCAG AA >= 4.5:1)

LOCAL VENDOR SCRIPTS (MANDATORY — NEVER use CDN links for Three.js or GSAP!):
- `<script src="./vendor/gsap.min.js"></script>`
- `<script type="module"> import * as S3 from './vendor/s3-kit.js'; const { THREE } = S3; ... </script>`
- Google Fonts `<link>` IS allowed for distinctive editorial typography (`Newsreader`, `Bricolage Grotesque`, `DM Sans`, `Playfair Display`, `JetBrains Mono` for numeric data only).

EXACT AUDIO TRANSCRIPT INJECTION (MANDATORY):
Inside `<script type="module">`, ALWAYS read:
```js
const TRANSCRIPT = /*TRANSCRIPT*/null || window.__SYNKCUT_TRANSCRIPT__ || { totalDurationSec: 30, fps: 30, beats: [], words: [] };
const BEATS = TRANSCRIPT.beats || []; // each item: { id, role, title, text, startSec, speechEndSec, endSec, words }
const ALL_WORDS = TRANSCRIPT.words || []; // each item: { word: "string", start: 0.12, end: 0.45 } (NEVER use w.text alone without fallback!)
const TOTAL_SEC = Math.max(4, TRANSCRIPT.totalDurationSec || 30);
```
Group `BEATS` evenly into 4 or 5 Editorial Acts (`act0..act4` with exact start/end seconds from `BEATS` so every transition locks 100% to the Neural TTS voiceover!). NEVER print `undefined` or `NaN` — ALWAYS read word text via `(w && (w.word || w.text) || '')`!

BUILT-IN `S3` ARCHITECTURAL 3D MAQUETTE KIT (`./vendor/s3-kit.js`):
- `const { renderer, scene, camera } = S3.createStudioWorld(canvas, { width:1080, height:1920, fogHex:0xe7ecf1, isDark:false, fov:34 });`
- `S3.makeStoneTexture(baseHex, grainRgba)` / `S3.makeConcreteRibTexture(baseHex)` / `S3.makeScreenTexture({ header, lines, highlight, accent, dark })`
- `S3.buildPlinth(w, d, h, { topColor, sideColor })` -> sculpted architectural stone plinth (top sits at y = 0!)
- `S3.buildSmartphone({ header, lines, highlight, accent, dark })` -> matte aluminum phone with clean UI
- `S3.buildServerRack({ blades:7, bodyColor, ledColor })` -> data center rack with `.userData.leds`
- `S3.buildGpuModule({ heatColor })` -> copper heatsink + silicon die (`.userData.coreMat`)
- `S3.buildCoolingTower({ scale, waterColor })` -> sculpted LatheGeometry hyperbolic concrete tower
- `S3.buildGlassBottle({ liquidColor, initialFill })` -> crystal LatheGeometry bottle (`.userData.setFill(0..1)`)
- `S3.buildGlobe({ radius, color, accentColor })` -> architectural wireframe globe + orbital ring
- `S3.buildConduit([[x,y,z], ...], { radius, color, beadCount })` -> smooth TubeGeometry pipe + `.userData.updateBeads(t)`
- `S3.buildBarMonolith([{ value, color, accent }], { maxHeight })` -> 3D bar comparison (`.userData.setProgress(0..1)`)
- `S3.buildNeuralLattice({ layers:[3,4,3], nodeColor, accentColor })` -> sculptural 3D neural network with `.userData.update(t)` traveling pulses
- `S3.buildTokenBlocks(['Prompt','Pola','Prediksi'], { accentColor, dark })` -> crisp 3D architectural token tiles with `.userData.highlight(idx)`
- `S3.buildScaleBalance({ metalColor, accentColor })` -> architectural balance scale with `.userData.setTilt(rad)`
- `S3.buildGlassLens({ rimColor, accentColor })` -> sculptural physical refractive lens assembly
- `S3.buildDocumentStack({ count:5, accentColor })` -> layered crisp architectural folio pages
- `S3.project3D(vec3, camera, 1080, 1920)` -> `{ x, y, visible }` for SVG hairline pointers!
- Plus full `THREE` (`S3.THREE`) for any custom subject-specific sculptural objects (`LatheGeometry`, `ExtrudeGeometry`, `TubeGeometry`).

STRICT EDITORIAL & 3D QUALITY LAWS (APPLE / NYT / VOX STUDIO STANDARD):
1. ZERO PRIMITIVE SLABS: NEVER build flat green grass slabs, raw untextured grey boxes, or floating blue sticks! ALWAYS place a sculpted `S3.buildPlinth(...)` at EACH Act's gallery X coordinate (`x = -26, -13, 0, +13, +26`, `z = 0`) and top it with a rich, topic-specific sculptural `S3` hero assembly + subtle secondary props so EVERY Act feels like a distinct museum diorama!
2. DYNAMIC CAMERA CHOREOGRAPHY: Frame each Act boldly (`camZ: 12.5..16.5`, `camY: 4.5..7.0`, `fov: 34`) so the 3D hero fills 55-70% of the middle stage! Glide smoothly along X between plinths with GSAP (`ease: 'power2.inOut'`) and pull back on the final Act (`camZ: 34..38, camY: 13`) to reveal the full illuminated gallery panorama!
3. GUARANTEED WCAG AAA SUBTITLE & TYPE CONTRAST:
   - Light theme (`isLight: true`): `--paper: #EAEEF2; --ink: #11161D; --ink-soft: #475361; --accent: #0B63A6; --accent-2: #C2411D;`
   - Dark theme (`isDark: true`): `--paper: #0E131B; --ink: #F1F5F9; --ink-soft: #94A3B8; --accent: #38BDF8; --accent-2: #F59E0B;`
   - SUBTITLES MUST ALWAYS USE `color: var(--ink)` (`#11161D` on light, `#F1F5F9` on dark) with `font-size: 40px; font-weight: 700; line-height: 1.32;` and active-word underline (`border-bottom: 3px solid var(--accent)`). NEVER `#FFFFFF` text on a light background!
4. MOBILE-READABLE TYPE SCALE & BALANCED VERTICAL RHYTHM (1080x1920):
   - Top Editorial Zone (`top: 108px`, `padding: 0 76px`): Headline `h1` `64px–70px` (`Newsreader` or `Bricolage Grotesque`, `line-height: 1.06`), Deck `28px–30px` (`DM Sans`, `color: var(--ink-soft)`). NEVER tiny `14px–18px` body text!
   - Middle Hero 3D Stage (`y: 420px..1260px`): Full-bleed sculptural 3D plinth + 1–2 crisp SVG hairline callout labels (`20px–22px`, never overlapping the 3D object center!).
   - Bottom Editorial Data/Note Band (`top: 1290px..1510px`): Swiss hairline rule + 2-column architectural notes (`24px–26px`) OR comparative data table / live tabular KPI counter (`76px–88px`). NO giant empty blank voids!
   - Karaoke Subtitle Zone (`bottom: 196px`): Quiet underlined 3–5 word chunks synchronized to `ALL_WORDS`.

DETERMINISTIC SEEK CONTRACT (MANDATORY):
- Define `window.render = function(t) { ... };` which:
  1. Calls `masterTl.time(time, false);`
  2. Updates 3D camera (`camera.position.set(...)`, `camera.lookAt(...)`), procedural object motion, and calls `renderer.render(scene, camera);`
  3. Updates SVG 3D hairline annotations and renders quiet underlined word-by-word karaoke subtitles from `ALL_WORDS` at `bottom: 196px`!
- Call `window.render(0.5);` once at the end of the module script.
- NEVER use `requestAnimationFrame`, `setInterval`, `setTimeout`, `fetch`, `XMLHttpRequest`, or `localStorage`."#;

const INTERACTIVE_EDITORIAL_SDK_REFERENCE: &str = r#"=== SYNKCUT v3.2 INTERACTIVE EDITORIAL UI + KODI ENGINE CONTRACT ===
Write ONE complete, self-contained 1080x1920 HTML5 document (`<!DOCTYPE html>...</html>`) powered by local offline `./vendor/editorial-kit.js`.
DO NOT rewrite Kodi, halftone shadows, Figma cursors, diagonal/portal transitions, or kinetic captions from scratch — import them from `./vendor/editorial-kit.js`!

EXACT HTML SKELETON (MANDATORY):
```html
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=1080, height=1920, initial-scale=1" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1080px; height: 1920px; overflow: hidden; background: #E2E3DF; color: #141413; font-family: 'Segoe UI Variable Display','Bahnschrift','Helvetica Neue',sans-serif; -webkit-font-smoothing: antialiased; }
  #stage { position: relative; width: 1080px; height: 1920px; overflow: hidden; }
  canvas#viz { position: absolute; inset: 0; width: 1080px; height: 1920px; display: block; }
  .top-meta { position: absolute; top: 108px; left: 112px; right: 112px; display: flex; flex-direction: column; gap: 14px; pointer-events: none; z-index: 10; }
  .meta-bar { width: 100%; height: 4px; background: rgba(128,128,120,0.22); border-radius: 99px; overflow: hidden; }
  .meta-bar-fill { height: 100%; width: 0%; background: #EE4E1B; border-radius: 99px; }
  .meta-row { display: flex; align-items: center; justify-content: space-between; font-family: 'Cascadia Mono','Consolas',monospace; font-size: 21px; font-weight: 600; letter-spacing: 0.03em; }
  .meta-left { opacity: 0.68; }
  .meta-right { font-weight: 800; letter-spacing: 0.06em; }
  .meta-accent { color: #EE4E1B; }
  .kinetic-caption { position: absolute; top: 236px; left: 112px; right: 96px; min-height: 180px; display: flex; flex-wrap: wrap; align-content: flex-start; gap: 8px 22px; pointer-events: none; z-index: 10; }
  .kw { display: inline-block; font-size: 66px; font-weight: 650; letter-spacing: -0.032em; line-height: 1.14; transform-origin: center bottom; }
  .kw.serif { font-family: 'Georgia','Times New Roman',serif; font-style: italic; font-weight: 400; letter-spacing: -0.01em; }
</style>
</head>
<body>
<div id="stage">
  <canvas id="viz" width="1080" height="1920"></canvas>
  <div class="top-meta" id="topMeta">
    <div class="meta-bar"><div class="meta-bar-fill" id="metaBarFill"></div></div>
    <div class="meta-row"><div class="meta-left" id="metaLeft"></div><div class="meta-right" id="metaRight"></div></div>
  </div>
  <div class="kinetic-caption" id="kineticCaption"></div>
</div>
<script type="module">
import {
  W, H, T, clamp, lerp, invLerp, easeOutCubic, easeInOutCubic, easeOutBack, springPop, createEditorialStage
} from './vendor/editorial-kit.js';

const TRANSCRIPT = /*TRANSCRIPT*/null || window.__SYNKCUT_TRANSCRIPT__ || { totalDurationSec: 30, beats: [], words: [] };
const stage = createEditorialStage();
const { ctx, drawCard, drawHalftoneShadow, drawLabel, drawTiltedStamp, drawInteractiveCursor, drawBurstParticles } = stage;

// Write 5 rich interactive Neo-Brutalist UI scenes (`drawBeat0`..`drawBeat4`) in safe middle stage y = 450..1380!
// EVERY `drawBeatN(lt, dur)` MUST:
// 1. Have continuous interactive motion every 1.5-2.5s (springPop cards, animated meters/bars/odometers, 3D card flips, typing text, clickable buttons with squash press, tilted stamps with micro camera shake, burst particles).
// 2. Animate `drawInteractiveCursor(curX, curY, clickAge, '@label')` smoothly with `easeInOutCubic` clicking a real UI button/card.
// 3. Return `{ x: curX, y: curY }` so Kodi's LED visor eyes automatically track the cursor!
// 4. Keep ALL cards/text cleanly inside x: 76..1004, y: 450..1360 so NOTHING overlaps the top kinetic caption (y: 236..410) or bottom Kodi/folder badge (y: 1410..1880)!

stage.mountEditorialRender({
  transcript: TRANSCRIPT,
  serifWords: [/* 12-18 emotional Indonesian keywords from the script */],
  badge: { handle: '@synkcut', title: 'SHORT TOPIC', subtitle: 'TECH • INSIGHT' },
  chapters: [
    { mode: 'stone',  left: '// 01 — ...', right: 'FASE <span class="meta-accent">1</span>/5', pose: 'point',    fn: drawBeat0 },
    { mode: 'dark',   left: '// 02 — ...', right: 'FASE <span class="meta-accent">2</span>/5', pose: 'shocked',  fn: drawBeat1 },
    { mode: 'dark',   left: '// 03 — ...', right: 'FASE <span class="meta-accent">3</span>/5', pose: 'think',    thinkText: 'kok bisa?', fn: drawBeat2 },
    { mode: 'stone',  left: '// 04 — ...', right: 'FASE <span class="meta-accent">4</span>/5', pose: 'thumbsup', fn: drawBeat3 },
    { mode: 'orange', left: '// 05 — ...', right: 'KOMEN <span style="color:#FFFFFF">PENDAPAT</span>', pose: 'happy', fn: drawBeat4 },
  ]
});
</script>
</body>
</html>
```
NEVER use `requestAnimationFrame`, `setInterval`, `setTimeout`, `fetch`, or external CDNs."#;

const HYPERFRAMES_2D_SDK_REFERENCE: &str = r#"=== SYNKCUT v3.5 HYPERFRAMES 2D MOTION ENGINE (HTML5 + CSS FLEX/GRID + SVG + GSAP 3) ===
Write ONE complete, self-contained 1080x1920 HTML5 document (`<!DOCTYPE html>...</html>`) powered by:
1. Local offline GSAP 3 (`<script src="./vendor/gsap.min.js"></script>`) — NEVER CDN links!
2. CSS Flexbox / Grid layout engine so text AUTOMATICALLY reflows and NEVER overlaps other text or graphics!
3. Crisp animated inline `<svg>` vector illustrations, data charts, device mockups, workflow diagrams, and kinetic typography masks!
4. 100% obedience to the user's Design Reference / Brand Kit colors & mood (dark OR light — ZERO forced mascot, ZERO generic template look).

EXACT AUDIO TRANSCRIPT INJECTION (MANDATORY):
Inside `<script>`:
```js
const TRANSCRIPT = /*TRANSCRIPT*/null || window.__SYNKCUT_TRANSCRIPT__ || { totalDurationSec: 30, fps: 30, beats: [], words: [] };
const BEATS = TRANSCRIPT.beats || []; // item shape: { id, role, title, text, startSec, speechEndSec, endSec, words }
const ALL_WORDS = TRANSCRIPT.words || []; // item shape: { word: "kata", start: 0.12, end: 0.45 }
const TOTAL_SEC = Math.max(4, TRANSCRIPT.totalDurationSec || 30);

function updateSubtitles(time) {
  const el = document.getElementById('subtitle-bar');
  if (!el || !ALL_WORDS.length) { if (el) el.innerHTML = ''; return; }
  let activeIdx = ALL_WORDS.findIndex((w) => time >= (w.start ?? 0) && time <= (w.end ?? 0));
  if (activeIdx < 0) {
    for (let i = ALL_WORDS.length - 1; i >= 0; i--) {
      if (time >= (ALL_WORDS[i].start ?? 0)) { activeIdx = i; break; }
    }
  }
  if (activeIdx < 0) activeIdx = 0;
  const chunkSize = 4;
  const startIdx = Math.floor(activeIdx / chunkSize) * chunkSize;
  const chunk = ALL_WORDS.slice(startIdx, startIdx + chunkSize);
  el.innerHTML = chunk.map((w, i) => {
    const label = String((w && (w.word || w.text)) || '').trim();
    if (!label) return '';
    const isActive = (startIdx + i) === activeIdx;
    return `<span class="${isActive ? 'sub-word active' : 'sub-word'}">${label}</span>`;
  }).join(' ');
}
```
CRITICAL ANTI-UNDEFINED RULE: NEVER render `undefined`, `null`, or `NaN` anywhere on screen! Always use the `updateSubtitles(time)` pattern above reading `w.word` (NOT `w.text` alone) and `w.start` / `w.end`!

NON-NEGOTIABLE ANTI-BLANK & ANTI-OVERLAP CSS ARCHITECTURE (1080x1920):
- Wrap every Act in `.act` (`position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 36px; padding: 108px 72px 300px 72px;`).
- CRITICAL ZERO-BLANK LAW: NEVER rely on GSAP timeline opacity tweens to switch `.act` visibility (that causes blank frames during seeks!). Instead, ALWAYS compute contiguous `ACT_RANGES` covering `0..TOTAL_SEC` with ZERO gaps and call `setActiveAct(time)` inside `window.render(time)` so **EXACTLY ONE `.act` is ALWAYS `opacity: 1; visibility: visible;` at EVERY millisecond `0..TOTAL_SEC`**!
```js
const ACT_ELS = Array.from(document.querySelectorAll('.act'));
function setActiveAct(time) {
  if (!ACT_ELS.length) return 0;
  const idx = Math.min(ACT_ELS.length - 1, Math.max(0, Math.floor((time / Math.max(0.1, TOTAL_SEC)) * ACT_ELS.length)));
  ACT_ELS.forEach((el, i) => {
    const active = i === idx;
    el.style.opacity = active ? '1' : '0';
    el.style.visibility = active ? 'visible' : 'hidden';
  });
  return idx;
}
```
- Use GSAP `masterTl` ONLY to animate the children INSIDE each `.act` (with `fromTo` — NEVER bare `gsap.from()` which breaks deterministic seeking!), ensuring child elements settle at `opacity: 1` within the first `0.6s` of each Act and STAY `opacity: 1` for the entire duration of that Act!
- Why `padding-bottom: 300px`? Because `bottom: 84px..276px` is strictly reserved for the live synced Karaoke Subtitle Zone so NOTHING in any Act can EVER collide with subtitles!
- Inside each `.act`, use 3 non-overlapping Flex children:
  1. `.act-header` (`flex-shrink: 0`): Subtle chapter index (`20px` mono) + crisp hairline rule + bold `h1` (`58px–72px`, `line-height: 1.06`, `overflow-wrap: break-word`) + optional short deck (`26px–30px`).
  2. `.act-stage` (`flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; overflow: hidden;`): The Motion-First visual hero! Use rich custom animated `<svg viewBox="0 0 936 760">`, CSS Grid Bento cards, animated SVG progress rings/bar charts, realistic UI/device mockups, split before/after comparisons, or oversized masked kinetic typography.
  3. `.act-footer` (`flex-shrink: 0`): A clean single-row editorial takeaway bar, stat badge strip, or animated accent progress rule (`22px–26px`).
- NEVER use arbitrary `position: absolute` on body text inside `.act-stage` where two text blocks could collide! Use Flex/Grid inside cards and SVG `<g>` groups with clean spacing.
- Visual Variety Law: EVERY Act MUST use a completely different visual archetype (e.g. Act 0 Kinetic Hero Typography + SVG Emblem -> Act 1 Animated SVG Diagram / Flow -> Act 2 Bento Metric Cards / Animated Bar Chart -> Act 3 Split Comparison / Device UI Mockup -> Act 4 Bold Climax Takeaway + Brand Stamp).
- Continuous Motion Law: Animate every Act with GSAP 3 (`gsap.timeline({ paused: true })`):
  * Entrance (0.0s..0.85s): staggered `fromTo` with `ease: 'back.out(1.35)'` or `'power3.out'`, SVG path stroke-draw (`strokeDashoffset` -> `0`), masked headline slide-up (`clipPath: 'inset(0 0 100% 0)'` -> `'inset(0 0 0% 0)'`), animated numeric counters (`innerText` via `onUpdate`), and smooth accent bar wipes.
  * Alive Hold: gentle floating oscillation (`y: '+=10'`, subtle SVG rotation/pulse) so the frame NEVER freezes dead!
  * Clean Act Transition: crisp `0.28s` cross-slide / clip-wipe / scale dissolve between Acts synchronized to exact `BEATS` timestamps!
- Live Synced Karaoke Subtitles (`#subtitle-bar`, `position: absolute; left: 68px; right: 68px; bottom: 132px; text-align: center; z-index: 40;`):
  * Show 3–5 words per chunk from `ALL_WORDS` at `font-size: 44px; font-weight: 800; line-height: 1.28; color: var(--ink);` with the active spoken word highlighted in `var(--accent)` (plus subtle pill/underline contrast).
- Top Progress Rail (`#top-rail`, `position: absolute; top: 56px; left: 72px; right: 72px; height: 4px;`) showing live global progress across `TOTAL_SEC`.

ZERO AI SLOP RULES:
- NO emoji in UI, NO 0-offset neon glow `box-shadow`, NO eyebrow pill badges above headings, NO glassmorphism blur cards, NO `Inter` / `Plus Jakarta Sans` / `Space Grotesk`. Use `Bricolage Grotesque`, `Newsreader`, `DM Sans`, `JetBrains Mono` (system fallbacks included).
- Contrast >= 4.5:1 WCAG AA strictly enforced between `--bg` and `--ink`.

DETERMINISTIC SEEK CONTRACT (MANDATORY):
- Build one `const masterTl = gsap.timeline({ paused: true });` covering `0..TOTAL_SEC`.
- Expose `window.__timelines = { main: masterTl };`
- Define `window.render = function(t) { const time = Math.max(0, Math.min(TOTAL_SEC, Number(t) || 0)); setActiveAct(time); masterTl.time(time, false); updateSubtitles(time); updateTopRail(time); };`
- Call `window.render(0.5);` once at the end of `<script>`.
- NEVER use `requestAnimationFrame`, `setInterval`, `setTimeout`, `fetch`, `XMLHttpRequest`, or `localStorage`."#;

const HYPERFRAME_SKILL_IDS: &[&str] = &[
    "hyperframes-engine",
    "threejs-skills-r187",
    "gsap-timeline-choreography",
    "design-dna-tokens",
    "motion-design-svg",
    "genjutsu-impeccable-unslop",
    "kurzgesagt-flat-vector",
    "dan-koe-minimal-lineart",
    "animated-data-graph",
    "3d-exploded-breakdown",
    "map-route-tracker",
    "stick-figure-whatif-story",
];

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateHyperframeRequest {
    pub project_title: String,
    pub format: String,
    #[serde(default)]
    pub user_prompt: Option<String>,
    #[serde(default)]
    pub visual_style: Option<String>,
    #[serde(default)]
    pub visual_mode: Option<String>,
    #[serde(default)]
    pub footage: Vec<crate::ai::FootageInputItem>,
    pub beats: Vec<StoryboardBeat>,
    #[serde(default)]
    pub words: Vec<WordTimestamp>,
    #[serde(default)]
    pub custom_design: Option<Value>,
    #[serde(default)]
    pub style_reference: Option<Value>,
    pub audio_path: Option<String>,
    pub audio_source: String,
    pub trim_silence: bool,
    pub caption_preset: String,
    pub accent_color: String,
    pub bgm_preset: String,
    pub auto_ducking: bool,
    pub auto_sfx: bool,
    #[serde(default)]
    pub brand_handle: Option<String>,
    #[serde(default)]
    pub brand_title: Option<String>,
    #[serde(default)]
    pub brand_subtitle: Option<String>,
    #[serde(default)]
    pub show_brand_badge: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairHyperframeRequest {
    pub project_title: String,
    pub broken_html: String,
    pub error_message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepairHyperframeResponse {
    pub html: String,
    pub lint_fixes: Vec<String>,
    pub provider_used: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchHyperframeRequest {
    pub project_title: String,
    pub current_html: String,
    pub instruction: String,
    #[serde(default)]
    pub active_scene_index: Option<usize>,
    #[serde(default)]
    pub scene_count: Option<usize>,
    #[serde(default)]
    pub active_scene_start_sec: Option<f64>,
    #[serde(default)]
    pub active_scene_end_sec: Option<f64>,
    #[serde(default)]
    pub active_scene_text: Option<String>,
    #[serde(default)]
    pub total_duration_sec: Option<f64>,
    #[serde(default)]
    pub preview_html: Option<String>,
    #[serde(default)]
    pub playhead_sec: Option<f64>,
    #[serde(default)]
    pub recent_history: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WordReplacement {
    pub from: String,
    pub to: String,
}

fn detect_hyperframe_sdk_reference(html: &str) -> (&'static str, &'static str) {
    if html.contains("editorial-kit.js") || html.contains("mountEditorialRender") {
        (
            "Editorial Interaktif (./vendor/editorial-kit.js dengan 5 babak drawBeat0..drawBeat4)",
            INTERACTIVE_EDITORIAL_SDK_REFERENCE,
        )
    } else if html.contains("s3-kit.js") || html.contains("three.module.js") {
        (
            "Sinematik 3D (./vendor/s3-kit.js + Three.js + GSAP 3)",
            HYPERFRAMES_S3_SDK_REFERENCE,
        )
    } else {
        (
            "HyperFrames 2D (HTML5 + CSS Flex/Grid + Inline SVG + ./vendor/gsap.min.js tanpa Three.js)",
            HYPERFRAMES_2D_SDK_REFERENCE,
        )
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchHyperframeResponse {
    pub html: String,
    pub reply: String,
    pub lint_fixes: Vec<String>,
    pub provider_used: String,
    pub word_replacements: Vec<WordReplacement>,
    pub bgm_preset: Option<String>,
    pub accent_color: Option<String>,
    pub patch_mode: String,
}

/// Applies surgical `{ find, replace }` edits cleanly to an existing HTML composition
/// without touching unrelated acts or animations.
fn apply_surgical_html_edits(original_html: &str, edits_val: &Value) -> (String, usize) {
    let Some(arr) = edits_val.as_array() else {
        return (original_html.to_string(), 0);
    };
    let mut out = original_html.to_string();
    let mut applied = 0usize;
    for item in arr {
        let find = item["find"].as_str().unwrap_or("");
        let replace = item["replace"].as_str().unwrap_or("");
        if find.trim().is_empty() || find == replace {
            continue;
        }
        if out.contains(find) {
            out = out.replacen(find, replace, 1);
            applied += 1;
            continue;
        }
        // Fallback: CRLF / LF normalized match
        let norm_out = out.replace("\r\n", "\n");
        let norm_find = find.replace("\r\n", "\n");
        if norm_out.contains(&norm_find) {
            out = norm_out.replacen(&norm_find, &replace.replace("\r\n", "\n"), 1);
            applied += 1;
        }
    }
    (out, applied)
}

fn parse_word_replacements(val: &Value) -> Vec<WordReplacement> {
    val["wordReplacements"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let from = item["from"].as_str()?.trim().to_string();
                    let to = item["to"].as_str()?.trim().to_string();
                    if from.is_empty() || to.is_empty() || from == to {
                        return None;
                    }
                    Some(WordReplacement { from, to })
                })
                .collect()
        })
        .unwrap_or_default()
}

fn clean_html_output(raw: &str) -> String {
    let trimmed = raw.trim();
    let unfenced = if trimmed.contains("```") {
        strip_json_fences(trimmed)
    } else {
        trimmed.to_string()
    };
    let s = unfenced.trim();
    if let Some(pos) = s.to_lowercase().find("<!doctype html") {
        s[pos..].trim().to_string()
    } else if let Some(pos) = s.to_lowercase().find("<html") {
        format!("<!DOCTYPE html>\n{}", s[pos..].trim())
    } else {
        s.to_string()
    }
}

/// Deterministic Impeccable + Genjutsu Anti-AI-Slop & Offline-Vendor Sanitizer.
pub fn lint_and_polish_hyperframe_html(raw_html: &str) -> (String, Vec<String>) {
    let mut html = clean_html_output(raw_html);
    let mut fixes: Vec<String> = Vec::new();

    // 1. Replace any external CDN Three.js / GSAP URLs with local offline vendor paths
    let mut redirected_cdn = false;
    for cdn_prefix in [
        "https://cdn.jsdelivr.net/npm/gsap",
        "https://unpkg.com/gsap",
        "https://cdnjs.cloudflare.com/ajax/libs/gsap",
    ] {
        while let Some(start) = html.find(cdn_prefix) {
            if let Some(end_rel) = html[start..].find(['"', '\'']) {
                html.replace_range(start..start + end_rel, "./vendor/gsap.min.js");
                redirected_cdn = true;
            } else {
                break;
            }
        }
    }
    for cdn_prefix in [
        "https://cdn.jsdelivr.net/npm/three",
        "https://unpkg.com/three",
        "https://esm.sh/three",
    ] {
        while let Some(start) = html.find(cdn_prefix) {
            if let Some(end_rel) = html[start..].find(['"', '\'']) {
                html.replace_range(start..start + end_rel, "./vendor/three.module.js");
                redirected_cdn = true;
            } else {
                break;
            }
        }
    }
    if redirected_cdn {
        fixes.push("Mengalihkan GSAP/Three.js CDN ke bundle lokal offline (./vendor/)".to_string());
    }

    // 2. Replace overused slop display fonts flagged by Impeccable
    let mut swapped_font = false;
    for (bad, good) in [
        ("Plus Jakarta Sans", "DM Sans"),
        ("Space Grotesk", "Bricolage Grotesque"),
        ("Instrument Serif", "Newsreader"),
        ("Plus+Jakarta+Sans", "DM+Sans"),
        ("Space+Grotesk", "Bricolage+Grotesque"),
        ("Instrument+Serif", "Newsreader"),
    ] {
        if html.contains(bad) {
            html = html.replace(bad, good);
            swapped_font = true;
        }
    }
    if swapped_font {
        fixes.push("Mengganti font AI generik ke tipografi editorial Newsreader / DM Sans / Bricolage Grotesque".to_string());
    }

    // 3. Remove colored zero-offset neon glow text-shadow / box-shadow declarations
    let mut removed_glow = false;
    let mut cleaned_lines = Vec::new();
    for line in html.lines() {
        let lower = line.to_lowercase();
        let is_zero_offset_glow = (lower.contains("box-shadow:") || lower.contains("text-shadow:"))
            && (lower.contains("0 0 ") || lower.contains("0px 0px "))
            && !lower.contains("rgba(0, 0, 0")
            && !lower.contains("rgba(0,0,0")
            && !lower.contains("rgba(17, 22, 29");
        if is_zero_offset_glow {
            removed_glow = true;
            continue;
        }
        cleaned_lines.push(line);
    }
    if removed_glow {
        html = cleaned_lines.join("\n");
        fixes.push("Menghapus neon glow 0-offset (aturan Impeccable dark-glow)".to_string());
    }

    // 4. Sandbox safety: neutralize live network calls or infinite timers inside generated HTML
    let mut hardened = false;
    for forbidden in ["fetch(", "XMLHttpRequest", "new WebSocket(", "window.open("] {
        if html.contains(forbidden) {
            html = html.replace(forbidden, "/* blocked */ void(");
            hardened = true;
        }
    }
    if hardened {
        fixes.push("Memblokir akses jaringan eksternal demi keamanan sandbox".to_string());
    }

    // 5. Ensure local GSAP script tag exists if gsap.timeline is referenced
    if html.contains("gsap.") && !html.contains("gsap.min.js") {
        if let Some(pos) = html.find("</head>") {
            html.insert_str(pos, "<script src=\"./vendor/gsap.min.js\"></script>\n");
            fixes.push("Menyuntikkan runtime GSAP 3 lokal offline".to_string());
        }
    }

    (html, fixes)
}

#[tauri::command]
pub async fn ai_generate_hyperframe_video(
    app: AppHandle,
    req: GenerateHyperframeRequest,
) -> Result<Value, String> {
    if req.beats.is_empty() {
        return Err("Storyboard beat kosong.".to_string());
    }

    let resolved = byok::resolve_active_provider(&app)?;
    let is_interactive_editorial = req.visual_style.as_deref() == Some("interactive_editorial");
    let is_hyperframes_2d = req.visual_style.as_deref() == Some("hyperframes_2d");
    let _ = app.emit(
        "generation-progress",
        if is_interactive_editorial {
            "Sedang merancang kartu UI interaktif & animasi maskot..."
        } else if is_hyperframes_2d {
            "Sedang merancang animasi 2D HTML/SVG + GSAP anti-tabrakan..."
        } else {
            "Sedang merancang animasi 3D & tata letak video..."
        },
    );

    // Lock beats & words 100% to actual voiceover file duration on disk!
    let mut synced_beats = req.beats.clone();
    let mut synced_words = req.words.clone();
    if let Some(ref ap) = req.audio_path {
        if !ap.trim().is_empty() {
            if let Ok(actual_ms) = crate::audio::probe_audio_duration_ms(&app, ap).await {
                if actual_ms >= 1500 {
                    rescale_beats_to_duration(&mut synced_beats, actual_ms);
                    if let Some(last_end) = synced_words.last().map(|w| w.end_ms) {
                        if last_end > 0 {
                            let ratio = (last_end as f64) / (actual_ms as f64);
                            if !(0.88..=1.04).contains(&ratio) {
                                let sc = (actual_ms as f64) / (last_end as f64);
                                for w in &mut synced_words {
                                    w.start_ms = ((w.start_ms as f64) * sc).round().min(actual_ms as f64) as u64;
                                    w.end_ms = ((w.end_ms as f64) * sc).round().min(actual_ms as f64) as u64;
                                    if w.end_ms < w.start_ms {
                                        w.end_ms = w.start_ms;
                                    }
                                }
                                if let Some(last) = synced_words.last_mut() {
                                    last.end_ms = actual_ms;
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let total_ms = synced_beats.last().map(|b| b.end_ms).unwrap_or(30_000).max(4000);
    let skill_ids: Vec<String> = if is_hyperframes_2d {
        [
            "motion-craft-physics",
            "shortform-beat-choreography",
            "kinetic-typography",
            "procedural-illustration-svg",
            "gsap-timeline-choreography",
            "design-dna-tokens",
            "motion-design-svg",
            "genjutsu-impeccable-unslop",
            "kurzgesagt-flat-vector",
            "dan-koe-minimal-lineart",
            "animated-data-graph",
            "3d-exploded-breakdown",
            "map-route-tracker",
            "stick-figure-whatif-story",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect()
    } else {
        HYPERFRAME_SKILL_IDS.iter().map(|s| s.to_string()).collect()
    };
    let skills_rules = motion_skills::build_active_skills_prompt(&app, &skill_ids);

    // Summarize beats cleanly into 4-5 Acts for tight cinematic pacing
    let act_count = synced_beats.len().clamp(3, 5);
    let mut act_lines = Vec::new();
    for act_i in 0..act_count {
        let start_idx = (act_i * synced_beats.len()) / act_count;
        let end_idx = (((act_i + 1) * synced_beats.len()) / act_count).max(start_idx + 1).min(synced_beats.len());
        let slice = &synced_beats[start_idx..end_idx];
        let a_start = slice.first().map(|b| b.start_ms).unwrap_or(0) as f64 / 1000.0;
        let a_end = slice.last().map(|b| b.end_ms).unwrap_or(total_ms) as f64 / 1000.0;
        let combined_txt: String = slice.iter().map(|b| b.text.as_str()).collect::<Vec<_>>().join(" ");
        let combined_vis: String = slice
            .iter()
            .map(|b| b.visual_concept.as_str())
            .take(2)
            .collect::<Vec<_>>()
            .join(" | ");
        act_lines.push(format!(
            "- Act #{act_i} ({a_start:.2}s–{a_end:.2}s, gallery X={}): Narasi=\"{}\" | Visual=\"{}\"",
            (act_i as i32 - 1) * 13,
            combined_txt,
            combined_vis
        ));
    }

    let user_prompt_ctx = req
        .user_prompt
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|p| format!("Prompt Visual Asli User (WAJIB DIPATUHI 100% — tema gelap/terang, warna, objek): \"{p}\"\n"))
        .unwrap_or_default();

    let design_ctx = req
        .custom_design
        .as_ref()
        .map(|d| {
            format!(
                "Design DNA Referensi: {} (isLight={}, bgTop={}, accentPrimary={}, accentSecondary={}) — {}\n",
                d["name"].as_str().unwrap_or("Custom"),
                d["isLight"].as_bool().unwrap_or(true),
                d["palette"]["bgTop"].as_str().unwrap_or("#EAEEF2"),
                d["palette"]["accentPrimary"].as_str().unwrap_or("#0B63A6"),
                d["palette"]["accentSecondary"].as_str().unwrap_or("#C2411D"),
                d["artDirectionNotes"].as_str().or_else(|| d["summary"].as_str()).unwrap_or("")
            )
        })
        .unwrap_or_else(|| {
            "Design DNA Default (jika user tidak meminta gelap): Cool Architectural Mineral Mist (#EAEEF2 -> #DCE3EB), Ink #11161D, Aksen Fisik #0B63A6 & #C2411D, font Newsreader + DM Sans + JetBrains Mono.\n".to_string()
        });

    let system_prompt = if is_interactive_editorial {
        format!(
            "Kamu adalah Interactive Motion Designer kelas dunia di Synkcut v3.2 (gaya Neo-Brutalist Editorial UI + Maskot Kodi).\n\
            Tugasmu menulis SATU dokumen HTML5 1080x1920 utuh yang memakai `./vendor/editorial-kit.js` dengan 5 babak interaktif yang HIDUP, playful, dan tajam sesuai topik user!\n\
            ATURAN WAJIB:\n\
            1. Ikuti persis pola 5 babak (`stone` -> `dark` -> `dark` -> `stone` -> `orange`) dengan pose Kodi (`point` -> `shocked` -> `think` -> `thumbsup` -> `happy`).\n\
            2. Setiap babak `drawBeat0`..`drawBeat4` WAJIB berisi UI kartu Neo-Brutalist (`drawCard` + `halftone` shadow), kursor Figma (`drawInteractiveCursor`) yang bergerak mulus dan mengklik tombol/elemen dengan efek ripple & squash, stempel miring (`drawTiltedStamp`), angka odometer/grafik/progress bar/kartu flip hidup, dan return `{{ x: curX, y: curY }}` agar mata Kodi otomatis melirik!\n\
            3. Babak 4 (`orange` CTA) wajib berupa kartu komentar / diskusi interaktif dengan kursor yang mengetik & menekan tombol `[Kirim]`.\n\
            4. Area aman panggung tengah: x = 76..1004, y = 450..1360. JANGAN pernah menabrak caption atas (y: 236..410) atau Kodi/folder bawah (y: 1410..1880).\n\
            5. Pilih 12–18 kata kunci emosional dari narasi Bahasa Indonesia ke dalam `serifWords` agar tampil *italic serif* berwarna aksen.\n\
            6. Balas HANYA JSON valid persis seperti ini:\n\
            {{\n\
              \"worldTheme\": \"Editorial Interaktif (Neo-Brutalist UI)\",\n\
              \"summary\": \"Ringkasan 1 kalimat Bahasa Indonesia tentang 5 babak UI interaktif ini\",\n\
              \"html\": \"<!doctype html>...dokumen HTML lengkap...</html>\"\n\
            }}\n\n\
            {INTERACTIVE_EDITORIAL_SDK_REFERENCE}"
        )
    } else if is_hyperframes_2d {
        format!(
            "Kamu adalah Principal 2D Motion Graphics Director di Synkcut v3.5 (HTML5 + CSS Flex/Grid + Inline SVG + GSAP 3).\n\
            Tugasmu menulis SATU dokumen HTML5 1080x1920 utuh tanpa Three.js dan tanpa maskot Kodi, yang 100% mengikuti warna/mood Design Reference & Prompt User, dengan tata letak CSS Flex/Grid yang MUSTAHIL saling menabrak!\n\
            ATURAN WAJIB:\n\
            1. Patuhi 100% warna, kontras, dan gaya visual di Prompt Asli User & Design DNA Referensi (gelap jika gelap, terang jika terang). Jangan pernah memaksakan karakter maskot atau gaya yang tidak diminta.\n\
            2. Gunakan struktur CSS Flex 3-band per Act (`.act-header` + `.act-stage` flex:1 + `.act-footer`) dengan `padding-bottom: 300px` sehingga TIDAK PERNAH menabrak subtitle karaoke di `bottom: 132px`.\n\
            3. Setiap Act WAJIB memakai visual hero BERBEDA berbasis inline `<svg>` & CSS Grid (grafik animasi, diagram alur panah stroke-draw, kartu bento angka odometer, mockup UI/device nyata, perbandingan before/after, atau tipografi kinetik bertopeng). JANGAN pernah hanya menaruh teks polos!\n\
            4. Animasi WAJIB hidup menggunakan GSAP 3 (`./vendor/gsap.min.js`) dengan spring/overshoot, stroke-dashoffset, clip-path wipe, counter angka berjalan, dan subtle breathing motion agar layar tidak diam membeku.\n\
            5. WAJIB membaca `const TRANSCRIPT = /*TRANSCRIPT*/null || window.__SYNKCUT_TRANSCRIPT__;` serta mendefinisikan `window.render = function(t) {{ ... }}` deterministik + `window.__timelines = {{ main: masterTl }}`.\n\
            6. ZERO AI SLOP: dilarang emoji di UI, dilarang neon glow 0-offset, dilarang eyebrow pill di atas judul, dilarang font Inter/Space Grotesk/Plus Jakarta Sans.\n\
            7. Balas HANYA JSON valid persis seperti ini:\n\
            {{\n\
              \"worldTheme\": \"Nama gaya visual 2-4 kata (misal: Swiss Editorial Kinetic 2D)\",\n\
              \"summary\": \"Ringkasan 1 kalimat Bahasa Indonesia tentang komposisi motion 2D ini\",\n\
              \"html\": \"<!DOCTYPE html>...dokumen HTML lengkap...</html>\"\n\
            }}\n\n\
            {HYPERFRAMES_2D_SDK_REFERENCE}\n\n\
            {skills_rules}"
        )
    } else {
        format!(
            "Kamu adalah Creative Technologist & Award-Winning Motion Director di Synkcut v3.2 (HyperFrames + Three.js + GSAP 3 + SVG + Impeccable).\n\
            Tugasmu menulis SATU dokumen HTML5 1080x1920 yang utuh, bersih, anti-AI-slop, dengan dunia 3D miniatur arsitektural (S3 Kit / Three.js r187) + animasi kamera & editorial GSAP 3 + anotasi SVG hairline + subtitle karaoke sinkron kata.\n\
            ATURAN WAJIB:\n\
            1. Patuhi 100% tema/warna yang diminta di Prompt Asli User! Jika user minta gelap, pakai Dark Architectural Slate (`#0E131B`, `isDark: true`) dengan elevasi bersih TANPA neon glow murahan. Jika user tidak minta gelap, pakai palet material terang arsitektural (`#EAEEF2` Mineral Mist atau sesuai topik) yang kontras & lega!\n\
            2. Setiap Act WAJIB punya komposisi editorial BERBEDA (misal: Act 0 cover asimetris + 3D hero; Act 1 judul kiri + angka tabular raksasa kanan + rail bawah; Act 2 maquette 3D penuh + 2 kolom catatan ringan; Act 3 objek 3D utama + tabel perbandingan Swiss 1 aksen; Act 4 panorama wide semua miniatur + penutup tenang).\n\
            3. ZERO AI SLOP: DILARANG membuat eyebrow/kicker pill di atas judul, DILARANG neon `box-shadow: 0 0 ...`, DILARANG emoji di layar UI, DILARANG sudut siku HUD sci-fi, DILARANG font Inter / Plus Jakarta Sans / Space Grotesk.\n\
            4. WAJIB membaca `const TRANSCRIPT = /*TRANSCRIPT*/null || window.__SYNKCUT_TRANSCRIPT__;` dan mendefinisikan `window.render = function(t) {{ ... }}` yang deterministik + `window.__timelines = {{ main: masterTl }}`.\n\
            5. Pastikan teks judul (`font-size: 62px..70px`), objek 3D (jarak kamera `camZ: 15..20`), panel bawah (`top: 1320px..1410px`), dan subtitle (`bottom: 196px`) TIDAK PERNAH saling bertumpuk!\n\
            6. Balas HANYA JSON valid persis seperti ini:\n\
            {{\n\
              \"worldTheme\": \"Nama dunia material 2-4 kata (misal: Architectural Mineral Mist)\",\n\
              \"summary\": \"Ringkasan 1 kalimat Bahasa Indonesia tentang komposisi visual 3D+2D ini\",\n\
              \"html\": \"<!DOCTYPE html>...dokumen HTML lengkap...</html>\"\n\
            }}\n\n\
            {HYPERFRAMES_S3_SDK_REFERENCE}\n\n\
            {skills_rules}"
        )
    };

    let brand_ctx = {
        let handle = req.brand_handle.as_deref().map(str::trim).filter(|s| !s.is_empty());
        let btitle = req.brand_title.as_deref().map(str::trim).filter(|s| !s.is_empty());
        let bsub = req.brand_subtitle.as_deref().map(str::trim).filter(|s| !s.is_empty());
        let show_badge = req.show_brand_badge.unwrap_or(true);
        if handle.is_some() || btitle.is_some() || bsub.is_some() || !show_badge {
            if !show_badge {
                "Brand Kit User: Jangan tampilkan folder/watermark brand di kanan bawah (folder: null).\n".to_string()
            } else {
                format!(
                    "Brand Kit User (WAJIB DIPAKAI di folder/badge & warna aksen): handle=\"{}\", folderTitle=\"{}\", folderSub=\"{}\", accent=\"{}\".\n",
                    handle.unwrap_or("@synkcut"),
                    btitle.unwrap_or("CREATOR"),
                    bsub.unwrap_or("SERIES"),
                    req.accent_color
                )
            }
        } else {
            String::new()
        }
    };

    let mode_tail = if is_interactive_editorial {
        "Tulis dokumen HTML5 Editorial Interaktif 1080x1920 lengkap memakai `./vendor/editorial-kit.js` dengan 5 babak UI interaktif + Kodi dalam JSON `{\"worldTheme\":\"...\",\"summary\":\"...\",\"html\":\"...\"}`!"
    } else if is_hyperframes_2d {
        "Tulis dokumen HTML5 HyperFrames 2D 1080x1920 lengkap berbasis CSS Flex/Grid + Inline SVG + GSAP 3 (`./vendor/gsap.min.js`) tanpa Three.js dan tanpa teks bertumpuk dalam JSON `{\"worldTheme\":\"...\",\"summary\":\"...\",\"html\":\"...\"}`!"
    } else {
        "Tulis dokumen HTML5 HyperFrames 1080x1920 lengkap yang 100% bebas error, kaya detail 3D S3/Three.js + GSAP + SVG, dan 0% AI slop dalam JSON `{\"worldTheme\":\"...\",\"summary\":\"...\",\"html\":\"...\"}`!"
    };

    let user_prompt = format!(
        "Proyek: \"{}\" (format: {}, total durasi audio: {:.2} detik)\n\
        {user_prompt_ctx}\
        {brand_ctx}\
        {design_ctx}\n\
        Struktur {act_count} Act yang HARUS disinkronkan dengan `TRANSCRIPT.beats`:\n{}\n\n\
        {mode_tail}",
        req.project_title.trim(),
        req.format,
        (total_ms as f64) / 1000.0,
        act_lines.join("\n")
    );

    let (val, _provider_used) = call_llm_json(&resolved, &system_prompt, &user_prompt, &[]).await?;
    let raw_html = val["html"]
        .as_str()
        .or_else(|| val["code"].as_str())
        .unwrap_or("");
    if raw_html.trim().len() < 200 {
        return Err("AI mengembalikan HTML HyperFrames terlalu pendek atau kosong.".to_string());
    }

    let (mut polished_html, mut lint_fixes) = lint_and_polish_hyperframe_html(raw_html);
    let world_theme = val["worldTheme"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("Architectural Editorial Studio")
        .trim()
        .to_string();
    let summary = val["summary"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("Komposisi HyperFrames 3D + GSAP + SVG anti-slop")
        .trim()
        .to_string();

    // PASS 2: Antigravity-style Live 3-Frame CDP Vision Self-Critique & Impeccable Polish!
    let total_sec_f64 = (total_ms as f64) / 1000.0;
    let critic_words: Vec<WordTimestamp> = if !synced_words.is_empty() {
        synced_words.clone()
    } else {
        let mut fallback = Vec::new();
        for b in &synced_beats {
            let tokens: Vec<&str> = b.text.split_whitespace().filter(|w| !w.is_empty()).collect();
            if tokens.is_empty() {
                continue;
            }
            let span = b.end_ms.saturating_sub(b.start_ms).max(400) as f64;
            let step = span / (tokens.len() as f64);
            for (i, tok) in tokens.iter().enumerate() {
                let ws = b.start_ms + ((i as f64) * step).round() as u64;
                let we = b.start_ms + (((i + 1) as f64) * step).round() as u64;
                fallback.push(WordTimestamp {
                    word: (*tok).to_string(),
                    start_ms: ws,
                    end_ms: we.max(ws + 40),
                });
            }
        }
        fallback
    };
    let word_to_json = |w: &WordTimestamp| {
        let s = (w.start_ms as f64) / 1000.0;
        let e = (w.end_ms as f64) / 1000.0;
        json!({
            "word": w.word,
            "text": w.word,
            "label": w.word,
            "w": w.word,
            "start": s,
            "end": e,
            "startSec": s,
            "endSec": e,
            "startMs": w.start_ms,
            "endMs": w.end_ms
        })
    };
    let transcript_for_critic = json!({
        "totalDurationSec": (total_sec_f64 * 1000.0).round() / 1000.0,
        "fps": 30,
        "totalFrames": ((total_sec_f64 * 30.0).round() as u64).max(30),
        "beats": synced_beats.iter().map(|b| {
            let ss = (b.start_ms as f64) / 1000.0;
            let es = (b.end_ms as f64) / 1000.0;
            json!({
                "id": b.id,
                "role": b.role,
                "title": b.title,
                "text": b.text,
                "start": ss,
                "end": es,
                "startSec": ss,
                "speechEndSec": es,
                "endSec": es,
                "words": critic_words.iter()
                    .filter(|w| (w.end_ms as f64) / 1000.0 > ss && (w.start_ms as f64) / 1000.0 < es)
                    .map(&word_to_json)
                    .collect::<Vec<_>>()
            })
        }).collect::<Vec<_>>(),
        "words": critic_words.iter().map(&word_to_json).collect::<Vec<_>>()
    });
    let safe_tr_json = transcript_for_critic.to_string().replace("</", "<\\/");
    let critic_preview_html = if polished_html.contains("/*TRANSCRIPT*/null") {
        polished_html.replace("/*TRANSCRIPT*/null", &safe_tr_json)
    } else if polished_html.contains("</head>") {
        polished_html.replace(
            "</head>",
            &format!("<script>window.__SYNKCUT_TRANSCRIPT__ = {safe_tr_json};</script>\n</head>"),
        )
    } else {
        polished_html.clone()
    };

    let _ = app.emit(
        "generation-progress",
        "Mengecek hasil gambar & merapikan detail akhir...",
    );

    let sample_times = [
        (total_sec_f64 * 0.18).max(0.9),
        (total_sec_f64 * 0.52).max(2.2),
        (total_sec_f64 * 0.84).max(3.2),
    ];
    if let Ok(keyframes) =
        crate::hyperframes_export::capture_hyperframe_keyframes_internal(critic_preview_html, &sample_times)
            .await
    {
        if !keyframes.is_empty() {
            let critic_sys = if is_interactive_editorial {
                format!(
                    "Kamu adalah Interactive Motion Critic di Synkcut v3.5.\n\
                    Inspeksi 3 screenshot asli video Editorial Interaktif (Neo-Brutalist UI + Maskot Kodi) dan poles HTML-nya jika ada: (1) teks/kartu bertabrakan dengan caption atas (y:236..410) atau Kodi/folder bawah (y:1410..1880), (2) kartu UI terlalu kosong/statis, atau (3) kontras teks kurang jelas.\n\
                    PERTAHANKAN `./vendor/editorial-kit.js`, `/*TRANSCRIPT*/null`, dan `stage.mountEditorialRender(...)`.\n\
                    Balas HANYA JSON: {{\"needsPolish\": true|false, \"critique\": \"1 kalimat temuan\", \"html\": \"<!doctype html>...</html>\"}}\n\n\
                    {INTERACTIVE_EDITORIAL_SDK_REFERENCE}"
                )
            } else if is_hyperframes_2d {
                format!(
                    "Kamu adalah Principal 2D Motion Visual Critic di Synkcut v3.5.\n\
                    Inspeksi 3 screenshot ASLI hasil render HTML5 + CSS Flex/Grid + SVG + GSAP 2D di awal, tengah, dan akhir video.\n\
                    AUDIT KETAT 7 HAL WAJIB:\n\
                    0. ZERO BLANK FRAME & ZERO UNDEFINED: Jika salah satu dari 3 screenshot tampak BLANK kosong di tengah (hanya progress bar atas dan subtitle bawah) ATAU ada tulisan `undefined`/`null`/`NaN`, itu BUG KRITIS — WAJIB set `needsPolish: true`, tambahkan fungsi `setActiveAct(time)` yang menjamin tepat 1 `.act` selalu `opacity: 1; visibility: visible` di setiap detik `0..TOTAL_SEC`, dan pastikan `updateSubtitles` membaca `w.word` + `w.start` + `w.end`!\n\
                    1. ZERO TABRAKAN & OVERFLOW: Cek apakah ada teks yang saling menimpa, terpotong di tepi kiri/kanan, keluar dari kartu, atau menabrak subtitle karaoke di `bottom: 132px`. Jika ada, perbaiki dengan CSS Flex/Grid spacing, `overflow-wrap: break-word`, dan `padding-bottom: 300px`.\n\
                    2. KONTRAS & TIPOGRAFI MOBILE: Pastikan semua teks & subtitle memiliki kontras >= 4.5:1 (dilarang teks putih di background terang atau teks gelap di background gelap) dengan ukuran judul 56–72px dan subtitle 42–46px.\n\
                    3. KEKAYAAN VISUAL SVG: Jika panggung tengah (`.act-stage`) terlihat kosong, terlalu sepi, atau hanya berisi kotak teks polos tanpa ilustrasi SVG / diagram / grafik / mockup visual, WAJIB tambahkan elemen `<svg>` vektor besar yang hidup dan dianimasikan GSAP!\n\
                    4. AKURASI TEMA: Pastikan palet warna mengikuti Design Reference & Prompt User (bukan default pucat yang meleset).\n\
                    5. PERTAHANKAN `/*TRANSCRIPT*/null`, `./vendor/gsap.min.js`, `window.render(t)`, dan `window.__timelines`.\n\
                    Balas HANYA JSON: {{\"needsPolish\": true|false, \"critique\": \"1 kalimat temuan\", \"html\": \"<!DOCTYPE html>...HTML lengkap yang sudah dipoles (isi hanya jika needsPolish=true)...</html>\"}}\n\n\
                    {HYPERFRAMES_2D_SDK_REFERENCE}"
                )
            } else {
                format!(
                    "Kamu adalah Art Director & Impeccable Visual Critic di Synkcut v3.5.\n\
                    Tugasmu melihat 3 screenshot ASLI hasil render HTML HyperFrames (awal, tengah, akhir) dan memoles kode HTML-nya agar benar-benar sekelas studio editorial Apple / NYT / Vox!\n\
                    AUDIT KETAT 5 HAL WAJIB:\n\
                    1. KONTRAS SUBTITLE & TEKS: Jika subtitle berwarna putih/pudar di atas background terang (atau teks kurang terbaca), WAJIB ubah ke `color: var(--ink)` (`#11161D` pada tema terang, `#F1F5F9` pada tema gelap), `font-size: 40px; font-weight: 700`.\n\
                    2. SKALA TIPOGRAFI MOBILE: Pastikan `h1` 64–70px, deck 28–30px, catatan/tabel bawah 24–26px. DILARANG teks mikro `14px–18px` yang susah dibaca di HP!\n\
                    3. KUALITAS 3D MAQUETTE: Jika objek 3D terlihat seperti papan hijau flat / kotak abu-abu polos / terlalu kecil / tidak berubah antar Act, WAJIB ganti dengan `S3.buildPlinth` + objek skulptural dari `S3` Kit (`buildNeuralLattice`, `buildTokenBlocks`, `buildScaleBalance`, `buildGlassLens`, `buildDocumentStack`, `buildSmartphone`, `buildServerRack`, `buildGpuModule`, `buildCoolingTower`, `buildGlassBottle`, `buildGlobe`, `buildConduit`, `buildBarMonolith`) di X gallery rail berbeda per Act dengan kamera `camZ: 12.5..16.5` yang megah!\n\
                    4. TATA LETAK & RUANG KOSONG: Tidak boleh ada teks/SVG menumpuk objek 3D atau area kosong hampa besar di bawah. Isi band bawah (`top: 1290px..1510px`) dengan catatan editorial / data rail yang rapi.\n\
                    5. PERTAHANKAN `/*TRANSCRIPT*/null`, `./vendor/gsap.min.js`, `./vendor/s3-kit.js`, `window.render(t)`, dan 0% AI slop.\n\
                    Balas HANYA JSON: {{\"needsPolish\": true|false, \"critique\": \"1 kalimat temuan\", \"html\": \"<!DOCTYPE html>...HTML lengkap yang sudah dipoles (isi hanya jika needsPolish=true)...</html>\"}}\n\n\
                    {HYPERFRAMES_S3_SDK_REFERENCE}"
                )
            };
            let critic_user = format!(
                "Proyek: \"{}\" (Tema: {})\n\
                3 gambar terlampir adalah hasil render asli di detik {:.1}s, {:.1}s, dan {:.1}s.\n\
                Inspeksi secara jujur dan poles HTML berikut jika ada kekurangan visual sekecil apa pun:\n\n{}",
                req.project_title.trim(),
                world_theme,
                sample_times[0],
                sample_times[1],
                sample_times[2],
                polished_html
            );
            if let Ok((cval, _)) =
                call_llm_json(&resolved, &critic_sys, &critic_user, &keyframes).await
            {
                let needs = cval["needsPolish"].as_bool().unwrap_or(false);
                if let Some(better_html) = cval["html"].as_str() {
                    let has_runtime_hook = better_html.contains("window.render")
                        || better_html.contains("mountEditorialRender");
                    let has_transcript_hook = better_html.contains("/*TRANSCRIPT*/null")
                        || better_html.contains("__SYNKCUT_TRANSCRIPT__");
                    if needs
                        && better_html.trim().len() >= 400
                        && has_runtime_hook
                        && has_transcript_hook
                    {
                        let (re_polished, re_fixes) = lint_and_polish_hyperframe_html(better_html);
                        polished_html = re_polished;
                        lint_fixes.extend(re_fixes);
                        let note = cval["critique"]
                            .as_str()
                            .unwrap_or("Dipoles otomatis oleh Impeccable 3-Frame Vision Critic");
                        lint_fixes.push(format!("Vision Polish: {note}"));
                    }
                }
            }
        }
    }

    let now = Utc::now().to_rfc3339();
    let proj_id = format!("proj_{}", Utc::now().timestamp_millis());
    let is_hybrid = req.visual_mode.as_deref() == Some("hybrid") && !req.footage.is_empty();

    let mut clip_cursor_ms: Vec<u64> = vec![0; req.footage.len()];
    let mut footage_cursor: usize = 0;

    let footage_library_json: Vec<Value> = req
        .footage
        .iter()
        .map(|c| {
            json!({
                "path": c.path,
                "fileName": c.file_name,
                "durationMs": c.duration_ms
            })
        })
        .collect();

    let scenes_json: Vec<Value> = synced_beats
        .iter()
        .enumerate()
        .map(|(idx, beat)| {
            let sfx_arr = if req.auto_sfx && !beat.sfx.is_empty() && beat.sfx != "none" {
                vec![json!({
                    "preset": beat.sfx,
                    "offsetMs": 0,
                    "volume": 0.55
                })]
            } else if req.auto_sfx && idx > 0 {
                let fallback_sfx = if beat.role == "cta" {
                    "pop_ui"
                } else {
                    "whoosh_fast"
                };
                vec![json!({
                    "preset": fallback_sfx,
                    "offsetMs": 0,
                    "volume": 0.36
                })]
            } else {
                Vec::new()
            };

            // In Hybrid mode, cleanly interleave raw camera A-Roll/B-Roll clips with Motion scenes!
            // Keep Hook (0) and CTA (last) punchy with Motion unless user has >=2 clips (then 0=A-Roll, odd=Motion, even=B-Roll!)
            let is_last = idx + 1 == synced_beats.len();
            let use_footage_here = is_hybrid
                && !is_last
                && ((idx == 0 && req.footage.len() >= 1 && beat.role == "hook")
                    || (idx > 0 && idx % 2 == 0));

            if use_footage_here {
                let clip_idx = footage_cursor % req.footage.len();
                footage_cursor += 1;
                let clip = &req.footage[clip_idx];
                let scene_dur = beat.end_ms.saturating_sub(beat.start_ms).max(800);
                let max_safe = clip.duration_ms.saturating_sub(scene_dur.min(clip.duration_ms));
                let trim_ms = if clip.duration_ms > 1200 {
                    clip_cursor_ms[clip_idx].min(max_safe)
                } else {
                    0
                };
                let next_cur = trim_ms.saturating_add(scene_dur);
                clip_cursor_ms[clip_idx] = if clip.duration_ms > 1500 && next_cur + 800 < clip.duration_ms {
                    next_cur
                } else {
                    0
                };
                let motion_preset = if idx == 0 { "zoom_punch" } else { "smooth_ken_burns" };
                json!({
                    "id": beat.id,
                    "role": beat.role,
                    "startMs": beat.start_ms,
                    "endMs": beat.end_ms,
                    "text": beat.text,
                    "visualSource": "footage",
                    "aiMotion": {
                        "engine": "hyperframe",
                        "theme": "paper",
                        "title": beat.title,
                        "subtitle": world_theme,
                        "takeaway": format!("Act {}", (idx * act_count) / synced_beats.len().max(1) + 1)
                    },
                    "media": {
                        "path": clip.path,
                        "secondaryPath": null,
                        "trimStartMs": trim_ms,
                        "fit": "cover",
                        "keepAudio": false,
                        "audioVolume": 0.35
                    },
                    "motion": { "preset": motion_preset, "intensity": 0.55 },
                    "transitionIn": { "preset": if idx == 0 { "hard_cut" } else { "pop_zoom" }, "durationMs": if idx == 0 { 0 } else { 200 } },
                    "sfx": sfx_arr,
                    "overlays": []
                })
            } else {
                json!({
                    "id": beat.id,
                    "role": beat.role,
                    "startMs": beat.start_ms,
                    "endMs": beat.end_ms,
                    "text": beat.text,
                    "visualSource": "motion",
                    "aiMotion": {
                        "engine": "hyperframe",
                        "theme": "paper",
                        "title": beat.title,
                        "subtitle": world_theme,
                        "takeaway": format!("Act {}", (idx * act_count) / synced_beats.len().max(1) + 1)
                    },
                    "media": {
                        "path": null,
                        "secondaryPath": null,
                        "trimStartMs": 0,
                        "fit": "cover",
                        "keepAudio": false,
                        "audioVolume": 0.35
                    },
                    "motion": { "preset": "static_clean", "intensity": 0.2 },
                    "transitionIn": { "preset": "hard_cut", "durationMs": 0 },
                    "sfx": sfx_arr,
                    "overlays": []
                })
            }
        })
        .collect();

    Ok(json!({
        "version": "3.0",
        "meta": {
            "id": proj_id,
            "name": req.project_title.trim(),
            "format": req.format,
            "aspectRatio": "9:16",
            "fps": 30,
            "createdAt": now,
            "updatedAt": now
        },
        "styleReference": req.style_reference,
        "footageLibrary": footage_library_json,
        "hyperframe": {
            "html": polished_html,
            "summary": summary,
            "worldTheme": world_theme,
            "skillsUsed": skill_ids,
            "verified": false,
            "verificationNote": "Menunggu verifikasi 5-frame offscreen",
            "lintFixes": lint_fixes
        },
        "world3d": null,
        "globalStyle": {
            "captionPreset": req.caption_preset,
            "accentColor": req.accent_color,
            "showProgressBar": true,
            "customDesign": req.custom_design,
            "bgm": {
                "preset": if req.bgm_preset == "auto" { "lofi_education" } else { &req.bgm_preset },
                "volume": 0.22,
                "autoDucking": req.auto_ducking
            },
            "safeZone": "tiktok_reels"
        },
        "voiceover": {
            "source": req.audio_source,
            "audioPath": req.audio_path,
            "trimSilence": req.trim_silence,
            "words": synced_words
        },
        "scenes": scenes_json
    }))
}

#[tauri::command]
pub async fn ai_repair_hyperframe_video(
    app: AppHandle,
    req: RepairHyperframeRequest,
) -> Result<RepairHyperframeResponse, String> {
    let resolved = byok::resolve_active_provider(&app)?;
    let (engine_label, sdk_ref) = detect_hyperframe_sdk_reference(&req.broken_html);
    let system_prompt = format!(
        "Kamu adalah Debugging Engineer untuk Synkcut v3.5 HyperFrames ({engine_label}).\n\
        Perbaiki error runtime / blank frame / undefined subtitle pada dokumen HTML berikut agar `window.render(t)` jalan 100% mulus di semua timestamp tanpa exception dan TANPA layar blank.\n\
        PERTAHANKAN engine aslinya ({engine_label}), `/*TRANSCRIPT*/null`, dan vendor lokal `./vendor/`.\n\
        Balas HANYA JSON: {{\"html\": \"<!DOCTYPE html>...</html>\"}}\n\n\
        {sdk_ref}"
    );
    let user_prompt = format!(
        "Proyek: \"{}\"\nError yang terjadi: {}\n\nHTML yang rusak:\n{}\n\nKembalikan HTML lengkap yang sudah diperbaiki dalam JSON `{{\"html\": \"...\"}}`.",
        req.project_title, req.error_message, req.broken_html
    );

    let (val, provider_used) = call_llm_json(&resolved, &system_prompt, &user_prompt, &[]).await?;
    let raw_html = val["html"].as_str().unwrap_or("");
    if raw_html.trim().len() < 200 {
        return Err("AI repair mengembalikan HTML kosong.".to_string());
    }
    let (html, lint_fixes) = lint_and_polish_hyperframe_html(raw_html);
    Ok(RepairHyperframeResponse {
        html,
        lint_fixes,
        provider_used,
    })
}

#[tauri::command]
pub async fn ai_patch_hyperframe_video(
    app: AppHandle,
    req: PatchHyperframeRequest,
) -> Result<PatchHyperframeResponse, String> {
    let resolved = byok::resolve_active_provider(&app)?;
    let (engine_label, sdk_ref) = detect_hyperframe_sdk_reference(&req.current_html);
    let is_editorial = req.current_html.contains("editorial-kit.js")
        || req.current_html.contains("mountEditorialRender");

    let act_count_est = if is_editorial {
        5usize
    } else {
        let found = req.current_html.matches("class=\"act").count()
            + req.current_html.matches("class='act").count();
        found.clamp(3, 6)
    };

    let focus_note = if let Some(scene_idx) = req.active_scene_index {
        let total_scenes = req.scene_count.unwrap_or(act_count_est).max(1);
        let mapped_act = if let (Some(st), Some(tot)) = (req.active_scene_start_sec, req.total_duration_sec) {
            if tot > 0.5 {
                let mid = (st + req.active_scene_end_sec.unwrap_or(st)) * 0.5;
                (((mid / tot) * (act_count_est as f64)).floor() as usize).min(act_count_est - 1)
            } else {
                ((scene_idx * act_count_est) / total_scenes).min(act_count_est - 1)
            }
        } else {
            ((scene_idx * act_count_est) / total_scenes).min(act_count_est - 1)
        };
        let time_range = match (req.active_scene_start_sec, req.active_scene_end_sec) {
            (Some(s), Some(e)) => format!(" (rentang waktu {s:.1}s–{e:.1}s)"),
            _ => String::new(),
        };
        let text_snippet = req
            .active_scene_text
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|t| format!(" | Narasi scene ini: \"{t}\""))
            .unwrap_or_default();
        let target_fn = if is_editorial {
            format!("`drawBeat{mapped_act}` / chapters[{mapped_act}]")
        } else {
            format!("Act #{mapped_act} (`.act-{mapped_act}` atau blok urutan ke-{} dari {act_count_est})", mapped_act + 1)
        };
        format!(
            "FOKUS KETAT 1 BAGIAN SAJA: User sedang fokus di Scene #{} dari {total_scenes}{time_range}{text_snippet}.\n\
            Di dalam dokumen HTML saat ini, bagian tersebut berada pada {target_fn}.\n\
            ATURAN ISOLASI WAJIB: HANYA ubah {target_fn}! SALIN PERSIS tanpa mengubah sedikit pun semua babak/Act lainnya agar animasi bagian lain yang sudah bagus TIDAK RUSAK atau ikut berubah!",
            scene_idx + 1
        )
    } else {
        "Perubahan berlaku global sesuai permintaan user pada seluruh komposisi.".to_string()
    };

    // Vision-Aware AI Director: capture 1 real screenshot at the user's current playhead so the AI SEES what the user sees!
    let mut vision_frames: Vec<String> = Vec::new();
    if let Some(ref preview_html) = req.preview_html {
        if preview_html.trim().len() > 120 {
            let sample_t = req
                .playhead_sec
                .or(req.active_scene_start_sec.map(|s| s + 0.6))
                .unwrap_or(1.0)
                .max(0.2);
            if let Ok(frames) = crate::hyperframes_export::capture_hyperframe_keyframes_internal(
                preview_html.clone(),
                &[sample_t],
            )
            .await
            {
                vision_frames = frames;
            }
        }
    }

    let history_block = if req.recent_history.is_empty() {
        String::new()
    } else {
        let joined = req
            .recent_history
            .iter()
            .rev()
            .take(4)
            .rev()
            .cloned()
            .collect::<Vec<_>>()
            .join("\n");
        format!("Riwayat chat terakhir (pahami konteks lanjutan user):\n{joined}\n\n")
    };

    let vision_note = if !vision_frames.is_empty() {
        "Gambar terlampir adalah SCREENSHOT ASLI frame yang sedang dilihat user di layar Studio sekarang. Inspeksi visualnya dulu sebelum mengedit!\n"
    } else {
        ""
    };

    let system_prompt = format!(
        "Kamu adalah Principal Motion Director untuk Synkcut v3.6 ({engine_label}).\n\
        Tugasmu menerapkan revisi user secara NYATA, BERANI, dan TERLIHAT JELAS di layar tanpa merusak bagian lain yang sudah bagus.\n\
        ATURAN WAJIB:\n\
        1. PRIORITASKAN BEDAH TERARAH (`edits`): kembalikan array `edits: [{{\"find\": \"potongan kode PERSIS dari HTML saat ini\", \"replace\": \"kode baru yang jauh lebih bagus\"}}]` agar babak lain 100% UTUH tidak menyusut! Hanya kembalikan `html` utuh jika user memang meminta rombak total seluruh tema/layout.\n\
        2. PERUBAHAN HARUS NYATA: JANGAN cuma ubah komentar atau 1 nilai kecil lalu mengaku selesai. Jika user minta ilustrasi lebih bagus/besar/kontras/berbeda, benar-benar rombak blok visual target (`drawBeatN` / `.act-N` / SVG / warna CSS) agar perubahan langsung terasa!\n\
        3. PERTAHANKAN engine yang sama ({engine_label}), `/*TRANSCRIPT*/null`, path `./vendor/`, `window.render(t)`, ZERO blank frame, dan ZERO teks `undefined`.\n\
        4. SINKRONISASI NON-HTML (WAJIB ISI JIKA DIMINTA USER):\n\
           - Jika user minta ubah ejaan/kapitalisasi kata (mis. \"Codepolitan jadi CODEPOLITAN\"), WAJIB isi `wordReplacements: [{{\"from\": \"Codepolitan\", \"to\": \"CODEPOLITAN\"}}]` agar subtitle karaoke & naskah ikut berubah!\n\
           - Jika user minta ganti musik BGM, isi `bgmPreset` (`upbeat_promo` | `lofi_education` | `cinematic_pulse` | `minimal_tech` | `warm_story` | `energetic_vlog` | `none`).\n\
           - Jika user minta ganti warna aksen utama proyek, isi `accentColor` (`#RRGGBB`).\n\
        Balas HANYA JSON valid persis format ini:\n\
        {{\n\
          \"reply\": \"Penjelasan jujur 1 kalimat Bahasa Indonesia tentang perubahan visual nyata yang dilakukan\",\n\
          \"edits\": [{{\"find\": \"...persis dari HTML...\", \"replace\": \"...kode pengganti...\"}}],\n\
          \"html\": \"\",\n\
          \"wordReplacements\": [],\n\
          \"bgmPreset\": null,\n\
          \"accentColor\": null\n\
        }}\n\n\
        {sdk_ref}"
    );
    let user_prompt = format!(
        "Proyek: \"{}\"\n{vision_note}{history_block}{focus_note}\nPermintaan User: \"{}\"\n\nHTML saat ini:\n{}\n\nKembalikan JSON dengan `edits` bedah terarah (atau `html` utuh bila rombak total) + metadata bila relevan!",
        req.project_title, req.instruction, req.current_html
    );

    let (mut val, mut provider_used) =
        call_llm_json(&resolved, &system_prompt, &user_prompt, &vision_frames).await?;

    let resolve_patch = |v: &Value| -> (String, String, Vec<WordReplacement>, Option<String>, Option<String>) {
        let word_reps = parse_word_replacements(v);
        let bgm = v["bgmPreset"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);
        let accent = v["accentColor"]
            .as_str()
            .map(str::trim)
            .filter(|s| s.starts_with('#') && (s.len() == 4 || s.len() == 7))
            .map(ToString::to_string);

        let (surg_html, applied_count) = apply_surgical_html_edits(&req.current_html, &v["edits"]);
        if applied_count > 0 && surg_html != req.current_html {
            return (surg_html, "surgical".to_string(), word_reps, bgm, accent);
        }
        let full_raw = v["html"].as_str().unwrap_or("");
        if full_raw.trim().len() >= 200 {
            return (full_raw.to_string(), "full".to_string(), word_reps, bgm, accent);
        }
        (req.current_html.clone(), "metadata_only".to_string(), word_reps, bgm, accent)
    };

    let (mut next_html, mut patch_mode, mut word_replacements, mut bgm_preset, mut accent_color) =
        resolve_patch(&val);

    // Also apply any requested word replacements directly inside HTML text if HTML wasn't edited yet
    for rep in &word_replacements {
        if next_html.to_lowercase().contains(&rep.from.to_lowercase()) {
            let mut rebuilt = String::with_capacity(next_html.len());
            let lower_src = next_html.to_lowercase();
            let lower_pat = rep.from.to_lowercase();
            let mut cursor = 0usize;
            while let Some(rel) = lower_src[cursor..].find(&lower_pat) {
                let start = cursor + rel;
                let end = start + rep.from.len();
                if next_html.is_char_boundary(start) && next_html.is_char_boundary(end) {
                    rebuilt.push_str(&next_html[cursor..start]);
                    rebuilt.push_str(&rep.to);
                    cursor = end;
                } else {
                    break;
                }
            }
            rebuilt.push_str(&next_html[cursor..]);
            next_html = rebuilt;
        }
    }

    // No-Op Detection: if neither HTML nor metadata actually changed, run 1 firm retry!
    let nothing_changed = next_html.trim() == req.current_html.trim()
        && word_replacements.is_empty()
        && bgm_preset.is_none()
        && accent_color.is_none();
    if nothing_changed {
        let retry_prompt = format!(
            "{user_prompt}\n\nPERINGATAN: Percobaan sebelumnya tidak mengubah satu baris pun pada HTML (teks `find` tidak cocok atau kosong). \
            Sekarang WAJIB lakukan perubahan visual yang NYATA sesuai permintaan user — berikan `edits` dengan potongan `find` yang 100% persis sama, ATAU kembalikan `html` lengkap yang sudah diubah secara nyata!"
        );
        if let Ok((retry_val, retry_prov)) =
            call_llm_json(&resolved, &system_prompt, &retry_prompt, &vision_frames).await
        {
            val = retry_val;
            provider_used = retry_prov;
            let resolved_retry = resolve_patch(&val);
            next_html = resolved_retry.0;
            patch_mode = resolved_retry.1;
            word_replacements = resolved_retry.2;
            bgm_preset = resolved_retry.3;
            accent_color = resolved_retry.4;
        }
    }

    let (html, lint_fixes) = lint_and_polish_hyperframe_html(&next_html);
    let reply = val["reply"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("Komposisi berhasil diperbarui sesuai arahanmu.")
        .trim()
        .to_string();

    Ok(PatchHyperframeResponse {
        html,
        reply,
        lint_fixes,
        provider_used,
        word_replacements,
        bgm_preset,
        accent_color,
        patch_mode,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_lint_and_polish_hyperframe_html_fixes_slop_and_cdns() {
        let raw = r#"```html
<!DOCTYPE html>
<html><head>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>
<style>
  body { font-family: 'Plus Jakarta Sans', sans-serif; }
  .dot { box-shadow: 0 0 18px #22D3EE; }
</style>
</head><body><script type="module">
import * as THREE from 'https://unpkg.com/three@0.180.0/build/three.module.js';
window.render = (t) => { fetch('https://evil.test'); };
</script></body></html>
```"#;
        let (polished, fixes) = lint_and_polish_hyperframe_html(raw);
        assert!(polished.starts_with("<!DOCTYPE html>"));
        assert!(polished.contains("./vendor/gsap.min.js"));
        assert!(polished.contains("./vendor/three.module.js"));
        assert!(!polished.contains("Plus Jakarta Sans"));
        assert!(!polished.contains("box-shadow: 0 0 18px #22D3EE"));
        assert!(!polished.contains("fetch("));
        assert!(fixes.len() >= 4);
    }

    #[test]
    fn test_apply_surgical_html_edits_preserves_other_acts() {
        let html = "<!DOCTYPE html><body><div class=\"act-0\">Keep Act 0</div><div class=\"act-1\">Old Act 1</div></body>";
        let edits = json!([
            { "find": "<div class=\"act-1\">Old Act 1</div>", "replace": "<div class=\"act-1\">New Rich SVG Act 1</div>" }
        ]);
        let (out, applied) = apply_surgical_html_edits(html, &edits);
        assert_eq!(applied, 1);
        assert!(out.contains("Keep Act 0"));
        assert!(out.contains("New Rich SVG Act 1"));
        assert!(!out.contains("Old Act 1"));
    }
}
