use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MotionSkillInfo {
    pub id: String,
    pub name: String,
    pub source: String,
    pub category: String,
    pub summary: String,
    pub enabled: bool,
    pub built_in: bool,
    pub content: String,
}

#[derive(Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct SkillsConfig {
    #[serde(default)]
    disabled_ids: Vec<String>,
}

struct BuiltinSkillDef {
    id: &'static str,
    name: &'static str,
    source: &'static str,
    category: &'static str,
    summary: &'static str,
    content: &'static str,
}

const BUILTIN_SKILLS: &[BuiltinSkillDef] = &[
    BuiltinSkillDef {
        id: "motion-craft-physics",
        name: "Motion Craft & Disney Physics",
        source: "LottieFiles/motion-design-skill + Disney 12 Principles",
        category: "Fisika & Timing",
        summary: "Fisika spring teredam, anticipation, overshoot, squash & stretch, stagger 40–80ms, dan kurva asimetris.",
        content: r#"# Skill: Motion Craft & Disney Physics
- Apply 3 Pillars: Emotional Intent -> Visual Narrative (Setup -> Action -> Resolution) -> Motion Craft.
- NEVER animate all elements linearly or at the same instant. Use M.spring(frame, fps, cfg) with deliberate weight classes:
  * playful: { stiffness: 220, damping: 14, mass: 0.95 }
  * bold/snappy: { stiffness: 280, damping: 22, mass: 1.0 }
  * calm/luxury: { stiffness: 120, damping: 20, mass: 1.15 }
  * heavy impact: { stiffness: 170, damping: 15, mass: 1.35 }
- Entrances use fast deceleration (spring / ease.outExpo); exits use acceleration (ease.inCubic) in the final 0.25s.
- Apply staggered choreography: Hero element enters first (delay 0), supporting items lag by 2-5 frames (40-80ms), ambient accents lag 6-10 frames.
- Add brief anticipation before big launches and subtle squash & stretch ONLY on impact moments (keep area conserved: sx = 1 + k, sy = 1 / (1 + k)).
- Move objects along gentle parabolic arcs instead of sterile straight lines."#,
    },
    BuiltinSkillDef {
        id: "shortform-beat-choreography",
        name: "Short-Form Micro-Beat Pacing",
        source: "iart-ai/motion-skills (TikTok/Shorts & Explainer Packs)",
        category: "Pacing & Komposisi",
        summary: "Ritme 2.5–4.5 detik/beat, zona aman 9:16 anti-nabrak caption, dan larangan pengulangan komposisi antar beat.",
        content: r#"# Skill: Short-Form Micro-Beat Pacing (9:16)
- Keep EVERY visual beat tightly focused on ONE clear hero idea synced to the spoken narration.
- STRICT 9:16 Safe Zone: place primary visual illustrations and hero typography inside y = height * 0.11 .. height * 0.68 and x = width * 0.08 .. width * 0.92. Keep y = height * 0.72 .. height * 0.90 uncluttered for live word captions!
- Anti-Repetition Rule: NEVER repeat the exact same visual layout, shape stack, or camera move from the previous beat. Alternate silhouettes (full-bleed typography -> layered object illustration -> split comparison -> product/UI interaction -> bold stat/price reveal).
- Keep the frame alive during holds: add subtle breathing float, gentle parallax drift, liquid ripples, or soft rotating light so the scene never freezes dead."#,
    },
    BuiltinSkillDef {
        id: "kinetic-typography",
        name: "Kinetic Typography & Word Sync",
        source: "iart-ai/motion-skills + skilldb.dev/motion-graphics-skills",
        category: "Tipografi",
        summary: "Masked clip-rect reveals, highlight sweep sinkron kata voiceover, kontras ukuran ekstrem, anti-terpotong.",
        content: r#"# Skill: Kinetic Typography & Word Sync
- Use M.drawMaskedText or M.drawKineticHeadline so lines emerge cleanly from invisible horizontal/vertical clip masks rather than cheap fade-ins.
- Sync emphasis to spoken voiceover using M.wordHit(state, keyword) or state.activeWordIndex so key words (prices, product names, numbers, action verbs) pop with spring scale + highlighter bar sweep right when spoken.
- Always measure text with M.fitText / M.wrapText so long Indonesian words NEVER clip off the left/right edges.
- Pair bold oversized hero display words (72-116*u) with crisp smaller mono/sans context labels (24-34*u) for strong editorial hierarchy."#,
    },
    BuiltinSkillDef {
        id: "procedural-illustration-svg",
        name: "Procedural Illustration & Vector Motion",
        source: "iart-ai/motion-skills + LottieFiles",
        category: "Ilustrasi Kustom",
        summary: "Gambar objek nyata kontekstual (minuman, blok kode, kemasan, ikon SVG stroke-draw, cairan, partikel) dari nol.",
        content: r#"# Skill: Procedural Illustration & Vector Motion (ZERO Generic Templates!)
- ALWAYS draw bespoke illustrations that authentically depict the concrete subject in the script:
  * Drinks / coffee / food: translucent glass/bottle shapes with clip-masked animated liquid layers (M.drawLiquidWave), floating ice cubes with specular highlights, pouring streams, rising aroma steam curves, condensation droplets.
  * Kids coding / Scratch / apps: interlocking colorful notched code puzzle blocks snapping together on curved arcs with sparkle bursts and a moving mini character/rocket reacting to the code.
  * Finance / pricing / offers: animated price tag/counter (M.drawCounter), stamp slam with recoil shake, glowing checkmarks drawn via M.drawSvgPath strokeProgress.
  * Tech / workflow / concepts: clean custom vector icons, flowing signal dots along bezier curves, spotlight reveals, radial progress rings.
- Use M.drawSvgPath(ctx, pathData, { strokeProgress }) for crisp animated vector line-art and checkmarks.
- Layer depth cleanly: soft drop shadow -> main body with directional gradient -> crisp rim highlight -> ambient accent particles (M.drawParticles)."#,
    },
    BuiltinSkillDef {
        id: "product-ui-brand-storytelling",
        name: "Product UI & Brand Storytelling",
        source: "brand-launch-video-star + skilldb.dev/motion-graphics-skills",
        category: "Brand & Produk",
        summary: "Cause -> Effect demo (browser URL mengetik + kursor klik CTA, perbandingan sebelum/sesudah, integrasi logo asli).",
        content: r#"# Skill: Product UI & Brand Storytelling
- Show real Cause -> Effect chains instead of abstract decorative boxes:
  * Website / CTA beats: render M.drawBrowserWindow typing the exact brand URL (e.g. junior.codepolitan.com), glide M.drawCursor along a curved arc to the CTA button, trigger click compression + expanding ripple + celebratory burst.
  * Before vs After / Value comparison: animated split divider or paired visual meters contrasting the pain point (muted/desaturated) against the solution (vibrant brand accent).
- Respect the user's CustomDesignDirection palette (`state.design.palette`) and typography (`state.design.typography`) on every element.
- When `state.hasBrandLogo` is true, showcase the authentic brand logo cleanly with `M.drawBrandLogo(...)` on intro or CTA payoff beats — NEVER invent a fake logo."#,
    },
    BuiltinSkillDef {
        id: "camera-match-transitions",
        name: "Virtual Camera & Match-Cut Continuity",
        source: "brand-launch-video-star + Disney Principles",
        category: "Kamera & Transisi",
        summary: "Virtual 2D camera rig (dolly zoom, whip-pan momentum, impact shake) dan exit momentum untuk sambungan halus.",
        content: r#"# Skill: Virtual Camera & Match-Cut Continuity
- Wrap the hero composition inside `M.withCamera(ctx, state, { zoom, panX, panY, rotateDeg, shake }, () => { ... })`.
- Entry (first 0.35s): subtle push-in settle (`zoom: M.interpolate(p, [0, 0.2], [1.06, 1.0], { easing: M.ease.outExpo })`) or directional arrival.
- Mid-beat: gentle continuous drift (`zoom` breathing `1.00 -> 1.03`) so the camera feels cinematic, never locked stiff.
- Impact moments: tiny 120ms camera recoil shake (`shake: 6 * u * decay`) synchronized with slam/stamp events.
- Exit (last 0.18s): subtle scale/drift momentum carrying energy cleanly into the next beat."#,
    },
    BuiltinSkillDef {
        id: "3d-diorama-storytelling",
        name: "3D Scene, Diorama & Character Storytelling",
        source: "Synkcut 3D Engine (Three.js PBR)",
        category: "3D Scene & Karakter",
        summary: "Dunia 3D PBR bebas sesuai prompt (siang/malam/neon/angkasa/studio), karakter 3D berpose opsional, kamera 3D kontinu, dan HUD 3D.",
        content: r#"# Skill: 3D Scene, Diorama & Character Storytelling (100% Prompt-Driven Three.js PBR)
- Follow the user's prompt and attached visual reference 100% — NEVER force a single preset look!
- Configure lighting & atmosphere to match the prompt with `D3.setupAtmosphere(world, { bgTop, bgMid, bgBottom, isDark, keyColor, fillColor, stars })` (bright daylight, dark cyberpunk neon, outer space with stars, warm sunset, cozy interior, or clean studio).
- Optional environment helpers (`D3.buildOceanCutaway`, `D3.buildGroundCutaway`, `D3.buildRoomCutaway`, `D3.buildStudioStage`) should ONLY be used when they genuinely fit the topic; otherwise construct a bespoke environment from scratch using `D3.THREE` and procedural primitives (`D3.box`, `D3.cylinder`, `D3.sphere`, `D3.cone`, `D3.torus`, `D3.tube`, `D3.truss`, `D3.particles3D`).
- Add articulated 3D characters (`D3.createCharacter` + `D3.poseCharacter`) ONLY when the story benefits from human actors.
- Choreograph smooth continuous 3D camera motion across beats via `D3.lerpCamera(world, keyframes, state.globalProgress)`.
- Layer 3D-tracked HUD graphics (`D3.drawBadgeAt3D`, `D3.drawCalloutAt3D`, `D3.drawRuler`, `D3.drawPopupTitle`) ONLY when relevant to the narration."#,
    },
    BuiltinSkillDef {
        id: "hyperframes-engine",
        name: "HyperFrames Deterministic HTML Video",
        source: "heygen-com/hyperframes",
        category: "HyperFrames v3",
        summary: "Write HTML, render video: komposisi HTML/CSS/SVG/GSAP/WebGL 1080×1920 deterministik via window.render(tSec).",
        content: r#"# Skill: HyperFrames Deterministic HTML Video (heygen-com/hyperframes)
- Author ONE self-contained 1080x1920 HTML5 composition driven strictly by `window.render(tSec)` (zero live `requestAnimationFrame` clocks, zero `setTimeout`, 100% deterministic at any timestamp).
- Register the master paused GSAP timeline at `window.__timelines = { main: masterTl }` and call `masterTl.time(tSec, false)` inside `window.render(tSec)`.
- Load ONLY local vendored runtimes (`./vendor/gsap.min.js`, `./vendor/three.module.js`, `./vendor/s3-kit.js`) so rendering works 100% offline with zero CDN timeouts.
- Read `const TRANSCRIPT = /*TRANSCRIPT*/null;` so act boundaries and karaoke subtitles stay 100% locked to the real Neural TTS voiceover."#,
    },
    BuiltinSkillDef {
        id: "threejs-skills-r187",
        name: "Three.js Architectural 3D & PBR (r187)",
        source: "CloudAI-X/threejs-skills",
        category: "3D WebGL & PBR",
        summary: "Three.js r187 modern PBR, LatheGeometry/TubeGeometry maquette, studio shadow floor, dan Gallery Rail anti-photobomb.",
        content: r#"# Skill: Three.js r187 Architectural Maquettes (CloudAI-X/threejs-skills)
- Use `S3.createStudioWorld(canvas, { fogHex, isDark, fov })` for calibrated ACESFilmic tone mapping, 2048px soft shadows, and seamless studio floor shadows.
- Place each act's 3D miniature diorama along a non-colliding horizontal Gallery Rail (`x = -13, 0, +13, +26`) so NO foreground prop ever photobombs another act's camera!
- Prefer sculpted tactile geometry (`S3.buildPlinth`, `S3.buildCoolingTower`, `S3.buildGlassBottle`, `S3.buildServerRack`, `S3.buildGpuModule`, `S3.buildSmartphone`, `S3.buildConduit`, `S3.buildGlobe`, `S3.buildBarMonolith`, or custom `LatheGeometry`/`TubeGeometry`) with procedural PBR textures (`S3.makeStoneTexture`, `S3.makeConcreteRibTexture`)."#,
    },
    BuiltinSkillDef {
        id: "gsap-timeline-choreography",
        name: "GSAP 3 Master Timeline Choreography",
        source: "GSAP GreenSock",
        category: "Animasi Timeline",
        summary: "Satu timeline GSAP paused sinkron dubbing dengan kurva easing editorial konsisten (expo.out & power3.inOut).",
        content: r#"# Skill: GSAP 3 Master Timeline Choreography
- Build ONE `const masterTl = gsap.timeline({ paused: true });` driving both 3D camera rig (`camX/Y/Z`, `lookX/Y/Z`, `fov`, physical parameters) and HTML/SVG editorial transitions.
- Stick to ONE cohesive easing family (`expo.out` for crisp entrances, `power3.inOut` for 3D camera crane glides, `power2.in` for clean exits). Avoid generic bouncy springs.
- Keep smooth continuous micro-motion on the hero 3D object during every hold so no frame ever looks frozen."#,
    },
    BuiltinSkillDef {
        id: "design-dna-tokens",
        name: "Design DNA Material Token System",
        source: "Design DNA Skill",
        category: "Sistem Desain",
        summary: "Ekstrak & terapkan CSS custom properties dari dunia material topik (Mineral Mist, Editorial Slate, Botanical Clay).",
        content: r#"# Skill: Design DNA Material Token System
- Define deliberate `:root` CSS tokens (`--paper`, `--paper-deep`, `--ink`, `--ink-secondary`, `--ink-muted`, `--hairline`, `--accent-primary`, `--accent-secondary`, `--font-serif`, `--font-sans`, `--font-mono`).
- Derive the surface palette from the physical world of the topic (e.g., Cool Architectural Mineral Mist `#EAEEF2` for concrete/water/infrastructure; Deep Charcoal Print `#12151B` ONLY when user explicitly asks for dark mode; Warm Botanical Linen for craft/food). NEVER default reflexively to dark-neon sci-fi or plain beige.
- Reserve chromatic accents strictly for physical meaning (max 1-2 purposeful accents); keep chrome quiet and neutral."#,
    },
    BuiltinSkillDef {
        id: "motion-design-svg",
        name: "Motion Design SVG & 3D Hairline Annotations",
        source: "LottieFiles Motion Design Skill",
        category: "Vektor & HUD",
        summary: "Layer SVG 1080×1920 untuk pointer museum 3D-tracked, kurva data keyframed, dan tabel perbandingan Swiss-editorial.",
        content: r#"# Skill: Motion Design SVG & 3D Hairline Annotations (LottieFiles)
- Layer `<svg id="hud-svg" viewBox="0 0 1080 1920">` above the WebGL canvas for crisp vector callouts and animated data graphics.
- Project real 3D coordinates via `S3.project3D(vec3, camera, 1080, 1920)` into clean museum-diagram hairline pointers (6px dot + 2px line + sentence-case label with contrast halo — NO heavy rounded sci-fi boxes!).
- Use tabular-nums (`font-variant-numeric: tabular-nums`) and Swiss-editorial horizontal comparison rules with ONE accent highlight bar."#,
    },
    BuiltinSkillDef {
        id: "genjutsu-impeccable-unslop",
        name: "Genjutsu + Impeccable Anti-AI-Slop Craft",
        source: "Genjutsu + Impeccable v4.11 + Unslop",
        category: "Kualitas & Anti-Slop",
        summary: "Larangan keras AI slop: 0% neon glow, 0% eyebrow pill, 0% blur kaca dekoratif, 0% emoji UI, WCAG AA ≥ 4.5:1.",
        content: r#"# Skill: Genjutsu + Impeccable + Unslop Anti-AI-Slop Floor (NON-NEGOTIABLE)
- ABSOLUTE BANS:
  1. NO eyebrow/kicker pill tags above headings (`FAKTA AI`, `STEP 01`, etc.) — let the headline carry its own weight!
  2. NO colored zero-offset neon glows (`box-shadow: 0 0 ...`, `text-shadow: 0 0 ...`) and NO decorative glassmorphism blur cards.
  3. NO HUD corner brackets, fake telemetry clocks (`00:03.5`), or emojis inside UI screens.
  4. NO identical repeated side-by-side stat card layouts across consecutive acts — give every act its own distinct editorial composition!
  5. NO overused AI fonts (`Inter`, `Plus Jakarta Sans`, `Space Grotesk`, `Instrument Serif`). Use distinctive editorial pairings: `Newsreader` or `Bricolage Grotesque` + `DM Sans` (400-600 weights) + `JetBrains Mono` strictly for numeric data.
- Keep display headlines balanced (`58px-72px`), sentence-case everywhere, WCAG AA contrast ≥ 4.5:1, and reserve `bottom: 190px..280px` cleanly for quiet underlined word-by-word karaoke subtitles."#,
    },
    BuiltinSkillDef {
        id: "kurzgesagt-flat-vector",
        name: "Kurzgesagt Flat-Vector Explainer",
        source: "artemnovitckii/claude-animation-skills (kurzgesagt)",
        category: "Animasi Interaktif",
        summary: "Ilustrasi vektor datar berlapis dengan cahaya satu sisi (crescent shadow), bintang/partikel lembut, dan tag payoff cerah.",
        content: r#"# Skill: Kurzgesagt Flat-Vector Explainer (artemnovitckii/claude-animation-skills)
- Ideal for science, education, tech concepts, scale comparisons, and "how things work" beats.
- Build layered flat-vector SVG scenes: rich deep navy/indigo or vibrant editorial backdrop, subtle twinkling micro-stars/dots, crisp geometric objects lit from one side with a clean dark crescent shadow and soft outer halo.
- Animate elements dropping or sliding into scale order with smooth overshoot (`back.out(1.4)`), paired with crisp rounded label tags and a bright celebratory payoff pill at the reveal."#,
    },
    BuiltinSkillDef {
        id: "dan-koe-minimal-lineart",
        name: "Dan Koe & Minimalistic Hairline Graphics",
        source: "artemnovitckii/claude-animation-skills (dan-koe + minimalistic-graphics)",
        category: "Animasi Interaktif",
        summary: "Seni garis monokrom elegan: tangga naik, titik melompat ke orbit puncak, pohon keputusan bercabang, dan kalimat reflektif.",
        content: r#"# Skill: Dan Koe & Minimalistic Hairline Graphics (artemnovitckii/claude-animation-skills)
- Ideal for mindset, productivity, strategy, life-lessons, and bold hook/turn beats.
- Use ultra-clean monochrome hairline SVG geometry (pure ink on warm white, or crisp white on matte obsidian):
  * Rising hairline stair-steps where ONE glowing focal dot hops up each step on parabolic arcs, reaching an orbit ring with subtle sparks at the top.
  * Or a hairline branching decision tree that splits outward recursively while active branch tips light up in the brand accent.
- Pair with ONE quiet, sharp lowercase/sentence-case statement that turns at the climax."#,
    },
    BuiltinSkillDef {
        id: "animated-data-graph",
        name: "Self-Drawing Data Graph & Live Counter",
        source: "artemnovitckii/claude-animation-skills (graph)",
        category: "Data & Grafik",
        summary: "Kurva grafik SVG yang menggambar dirinya sendiri halus disertai angka besar tabular-nums yang ikut naik di ujung garis.",
        content: r#"# Skill: Self-Drawing Data Graph & Live Counter (artemnovitckii/claude-animation-skills)
- Ideal for growth stories, pricing/ROI, statistics, before-vs-after metrics, and financial explainers.
- Draw a crisp smooth SVG spline (`stroke-dasharray` + animated `stroke-dashoffset`) with a glowing tracking dot moving along `path.getPointAtLength(len * progress)`.
- Sync ONE bold `tabular-nums` hero counter (`0 -> 100,000`, `Rp 0 -> Rp 1.5Jt`, `12% -> 94%`) directly to the curve progress so the number climbs alive with the tip and lands firmly on the payoff value."#,
    },
    BuiltinSkillDef {
        id: "3d-exploded-breakdown",
        name: "3D Exploded View & Product Teardown",
        source: "artemnovitckii/claude-animation-skills (breakdown)",
        category: "3D Scene & Karakter",
        summary: "Objek 3D atau komponen berlapis terpisah vertikal dengan garis penunjuk tipis dan label bernomor (01–06).",
        content: r#"# Skill: 3D Exploded View & Product Teardown (artemnovitckii/claude-animation-skills)
- Ideal for product showcases, hardware/app architecture, curriculum modules, or "what's inside" reveals.
- Stack 4-6 distinct layers of a device, stack, or system (Three.js meshes or isometric SVG cards) that separate smoothly along the Y-axis while gently rotating.
- Draw thin horizontal leader lines out from each separated layer to clean numbered mono labels (`01 Core`, `02 Engine`, `03 UI`, etc.) staggered in sequence."#,
    },
    BuiltinSkillDef {
        id: "map-route-tracker",
        name: "Animated Map Route & Journey Path",
        source: "artemnovitckii/claude-animation-skills (map-route)",
        category: "Animasi Interaktif",
        summary: "Peta kota/rute bergaya editorial dengan garis rute menggambar otomatis, kamera mengikuti, pin jatuh, dan kartu tujuan.",
        content: r#"# Skill: Animated Map Route & Journey Path (artemnovitckii/claude-animation-skills)
- Ideal for travel, offline class locations, delivery/logistics, step-by-step roadmaps, and customer journeys.
- Render a clean stylized road/grid map (SVG or 3D plane), animate a bold accent route path drawing itself from Origin to Destination while the virtual camera pans along the active head dot.
- Finish with a spring-bounced destination pin drop, distance/ETA ticker counting down to 0, and a crisp destination card."#,
    },
    BuiltinSkillDef {
        id: "stick-figure-whatif-story",
        name: "Stick-Figure, Voxel & 3D What-If Action",
        source: "artemnovitckii/claude-animation-skills (stick-figure + zach-d-films + minecraft + low-poly)",
        category: "Animasi Interaktif",
        summary: "Karakter stick-figure ekspresif, slow-motion impact ripple ala What-If 3D, atau rakitan blok voxel/low-poly interaktif.",
        content: r#"# Skill: Stick-Figure, Voxel & 3D What-If Action (artemnovitckii/claude-animation-skills)
- Ideal for storytelling, comedy hooks, kids coding, dramatic "what if" questions, and cause-and-effect demos.
- Pick the best interactive storytelling idiom for the scene:
  * Expressive Stick-Figure: clean vector stick actors with expressive faces/gestures interacting with real props, paired with snappy whip-pan transitions.
  * 3D What-If Impact: slow-motion collision moment with expanding crimson/accent force ripple rings and crisp vector callout arrows.
  * Block-by-Block Voxel / Low-Poly Build: modular blocks or faceted low-poly pieces snapping into place in rapid staggered slams until lights/highlights turn on."#,
    },
];

fn skills_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Gagal mengakses AppData: {e}"))?
        .join("motion_skills");
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Gagal membuat folder motion_skills: {e}"))?;
    Ok(dir)
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(skills_dir(app)?.join("config.json"))
}

fn read_skills_config(app: &AppHandle) -> SkillsConfig {
    let Ok(path) = config_path(app) else {
        return SkillsConfig::default();
    };
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<SkillsConfig>(&raw).ok())
        .unwrap_or_default()
}

fn write_skills_config(app: &AppHandle, cfg: &SkillsConfig) -> Result<(), String> {
    let path = config_path(app)?;
    let raw = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Gagal serialisasi konfigurasi skill: {e}"))?;
    std::fs::write(path, raw).map_err(|e| format!("Gagal menyimpan konfigurasi skill: {e}"))
}

pub fn sanitize_skill_id(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
            out.push(ch);
        } else if ch.is_whitespace() || ch == '.' || ch == '/' {
            if !out.ends_with('-') {
                out.push('-');
            }
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "custom-skill".to_string()
    } else {
        trimmed.chars().take(48).collect()
    }
}

pub fn resolve_skill_markdown_urls(raw_url: &str) -> Vec<String> {
    let trimmed = raw_url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Vec::new();
    }
    let normalized = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };

    // Convert GitHub repo/blob URLs directly to raw markdown candidates
    if let Some(after) = normalized
        .strip_prefix("https://github.com/")
        .or_else(|| normalized.strip_prefix("http://github.com/"))
    {
        let clean = after.trim_end_matches(".git");
        if clean.contains("/blob/") {
            let raw = format!(
                "https://raw.githubusercontent.com/{}",
                clean.replacen("/blob/", "/", 1)
            );
            return vec![raw];
        }
        let parts: Vec<&str> = clean.split('/').filter(|s| !s.is_empty()).collect();
        if parts.len() >= 2 {
            let owner = parts[0];
            let repo = parts[1];
            return vec![
                format!("https://raw.githubusercontent.com/{owner}/{repo}/main/SKILL.md"),
                format!("https://raw.githubusercontent.com/{owner}/{repo}/master/SKILL.md"),
                format!("https://raw.githubusercontent.com/{owner}/{repo}/main/README.md"),
                format!("https://raw.githubusercontent.com/{owner}/{repo}/master/README.md"),
            ];
        }
    }

    vec![normalized]
}

fn load_custom_skills(app: &AppHandle, disabled: &HashSet<String>) -> Vec<MotionSkillInfo> {
    let Ok(dir) = skills_dir(app) else {
        return Vec::new();
    };
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        if path.file_name().and_then(|n| n.to_str()) == Some("config.json") {
            continue;
        }
        if let Ok(raw) = std::fs::read_to_string(&path) {
            if let Ok(mut skill) = serde_json::from_str::<MotionSkillInfo>(&raw) {
                skill.built_in = false;
                skill.enabled = !disabled.contains(&skill.id);
                out.push(skill);
            }
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

pub fn load_all_skills(app: &AppHandle) -> Vec<MotionSkillInfo> {
    let cfg = read_skills_config(app);
    let disabled: HashSet<String> = cfg.disabled_ids.into_iter().collect();

    let mut list: Vec<MotionSkillInfo> = BUILTIN_SKILLS
        .iter()
        .map(|s| MotionSkillInfo {
            id: s.id.to_string(),
            name: s.name.to_string(),
            source: s.source.to_string(),
            category: s.category.to_string(),
            summary: s.summary.to_string(),
            enabled: !disabled.contains(s.id),
            built_in: true,
            content: s.content.to_string(),
        })
        .collect();

    list.extend(load_custom_skills(app, &disabled));
    list
}

/// Build a concise catalog string of enabled skills for the Storyboard Director to auto-route per beat.
pub fn build_skills_catalog_for_storyboard(app: &AppHandle) -> String {
    let enabled: Vec<MotionSkillInfo> = load_all_skills(app)
        .into_iter()
        .filter(|s| s.enabled)
        .collect();
    if enabled.is_empty() {
        return "- motion-craft-physics: spring physics & anticipation\n- procedural-illustration-svg: custom contextual visuals".to_string();
    }
    enabled
        .iter()
        .map(|s| format!("- `{}` ({}): {}", s.id, s.category, s.summary))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Build the concrete rulebook injected into the Beat Code Generator for a specific beat's selected skills.
pub fn build_active_skills_prompt(app: &AppHandle, requested_ids: &[String]) -> String {
    let enabled: Vec<MotionSkillInfo> = load_all_skills(app)
        .into_iter()
        .filter(|s| s.enabled)
        .collect();

    let mut chosen: Vec<&MotionSkillInfo> = Vec::new();
    // Always include motion-craft-physics + shortform-beat-choreography if enabled
    for core_id in ["motion-craft-physics", "shortform-beat-choreography"] {
        if let Some(sk) = enabled.iter().find(|s| s.id == core_id) {
            chosen.push(sk);
        }
    }
    for req_id in requested_ids {
        if let Some(sk) = enabled.iter().find(|s| s.id == *req_id) {
            if !chosen.iter().any(|c| c.id == sk.id) {
                chosen.push(sk);
            }
        }
    }
    // Include up to 2 user custom skills automatically so imported skills always take effect!
    for custom_sk in enabled.iter().filter(|s| !s.built_in).take(2) {
        if !chosen.iter().any(|c| c.id == custom_sk.id) {
            chosen.push(custom_sk);
        }
    }
    if chosen.len() < 3 {
        if let Some(illus) = enabled.iter().find(|s| s.id == "procedural-illustration-svg") {
            if !chosen.iter().any(|c| c.id == illus.id) {
                chosen.push(illus);
            }
        }
    }

    chosen
        .into_iter()
        .map(|s| {
            let trimmed: String = s.content.chars().take(1600).collect();
            format!("=== SKILL: {} ({}) ===\n{}", s.name, s.id, trimmed)
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

#[tauri::command]
pub fn list_motion_skills(app: AppHandle) -> Vec<MotionSkillInfo> {
    load_all_skills(&app)
}

#[tauri::command]
pub fn toggle_motion_skill(
    app: AppHandle,
    skill_id: String,
    enabled: bool,
) -> Result<Vec<MotionSkillInfo>, String> {
    let mut cfg = read_skills_config(&app);
    cfg.disabled_ids.retain(|id| id != &skill_id);
    if !enabled {
        cfg.disabled_ids.push(skill_id);
    }
    write_skills_config(&app, &cfg)?;
    Ok(load_all_skills(&app))
}

#[tauri::command]
pub fn save_custom_motion_skill(
    app: AppHandle,
    name: String,
    category: Option<String>,
    summary: Option<String>,
    source: Option<String>,
    content: String,
) -> Result<Vec<MotionSkillInfo>, String> {
    let trimmed_name = name.trim();
    let trimmed_content = content.trim();
    if trimmed_name.is_empty() || trimmed_content.is_empty() {
        return Err("Nama skill dan isi panduan markdown wajib diisi.".to_string());
    }

    let id = format!("custom-{}", sanitize_skill_id(trimmed_name));
    let skill = MotionSkillInfo {
        id: id.clone(),
        name: trimmed_name.to_string(),
        source: source
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Custom Skill".to_string()),
        category: category
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Kustom".to_string()),
        summary: summary
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| {
                trimmed_content
                    .lines()
                    .find(|l| !l.trim().is_empty() && !l.trim().starts_with('#') && !l.trim().starts_with("---"))
                    .unwrap_or("Skill motion kustom pengguna")
                    .chars()
                    .take(120)
                    .collect()
            }),
        enabled: true,
        built_in: false,
        content: trimmed_content.chars().take(6000).collect(),
    };

    let file_path = skills_dir(&app)?.join(format!("{id}.json"));
    let raw = serde_json::to_string_pretty(&skill)
        .map_err(|e| format!("Gagal serialisasi skill: {e}"))?;
    std::fs::write(file_path, raw).map_err(|e| format!("Gagal menyimpan skill: {e}"))?;

    Ok(load_all_skills(&app))
}

#[tauri::command]
pub async fn import_motion_skill_url(
    app: AppHandle,
    url: String,
) -> Result<Vec<MotionSkillInfo>, String> {
    let candidates = resolve_skill_markdown_urls(&url);
    if candidates.is_empty() {
        return Err("Masukkan URL GitHub repo atau link file SKILL.md yang valid.".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("Synkcut/2.0")
        .build()
        .map_err(|e| format!("Gagal membuat HTTP client: {e}"))?;

    let mut fetched_text: Option<(String, String)> = None;
    for cand in &candidates {
        // SSRF defense: block localhost, private LAN, and link-local addresses when importing remote skills
        if !crate::style_ref::is_safe_public_http_url(cand) {
            continue;
        }
        if let Ok(res) = client.get(cand).send().await {
            if res.status().is_success() {
                if let Ok(bytes) = crate::style_ref::read_body_bounded(res, 256 * 1024).await {
                    let txt = String::from_utf8_lossy(&bytes);
                    let trimmed = txt.trim();
                    if !trimmed.is_empty()
                        && !trimmed.starts_with("<!DOCTYPE html")
                        && !trimmed.starts_with("<html")
                    {
                        fetched_text = Some((cand.clone(), trimmed.to_string()));
                        break;
                    }
                }
            }
        }
    }

    let (used_url, markdown) = fetched_text.ok_or_else(|| {
        "Tidak menemukan file SKILL.md / README.md di URL tersebut. Coba tempel link raw markdown atau salin isinya manual.".to_string()
    })?;

    let inferred_name = markdown
        .lines()
        .find_map(|l| l.trim().strip_prefix("# ").map(|s| s.trim().to_string()))
        .or_else(|| {
            url.trim_end_matches('/')
                .trim_end_matches(".git")
                .split('/')
                .last()
                .map(|s| s.replace('-', " "))
        })
        .unwrap_or_else(|| "Imported Motion Skill".to_string());

    save_custom_motion_skill(
        app,
        inferred_name,
        Some("Imported Skill".to_string()),
        None,
        Some(used_url),
        markdown,
    )
}

#[tauri::command]
pub fn delete_custom_motion_skill(
    app: AppHandle,
    skill_id: String,
) -> Result<Vec<MotionSkillInfo>, String> {
    let path = skills_dir(&app)?.join(format!("{}.json", sanitize_skill_id(&skill_id)));
    if path.exists() {
        std::fs::remove_file(path).map_err(|e| format!("Gagal menghapus skill: {e}"))?;
    }
    let mut cfg = read_skills_config(&app);
    cfg.disabled_ids.retain(|id| id != &skill_id);
    let _ = write_skills_config(&app, &cfg);
    Ok(load_all_skills(&app))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_resolve_skill_markdown_urls_converts_github_repos() {
        let urls = resolve_skill_markdown_urls("https://github.com/LottieFiles/motion-design-skill.git");
        assert_eq!(
            urls[0],
            "https://raw.githubusercontent.com/LottieFiles/motion-design-skill/main/SKILL.md"
        );
        let blob = resolve_skill_markdown_urls(
            "https://github.com/iart-ai/motion-skills/blob/main/skills/kinetic/SKILL.md",
        );
        assert_eq!(
            blob[0],
            "https://raw.githubusercontent.com/iart-ai/motion-skills/main/skills/kinetic/SKILL.md"
        );
    }

    #[test]
    fn test_sanitize_skill_id() {
        assert_eq!(sanitize_skill_id("LottieFiles Motion Craft!"), "lottiefiles-motion-craft");
    }

    #[test]
    fn test_builtin_skills_include_3d_diorama_storytelling() {
        for required in [
            "3d-diorama-storytelling",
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
        ] {
            assert!(
                BUILTIN_SKILLS.iter().any(|s| s.id == required),
                "required skill `{required}` must be bundled offline"
            );
        }
        assert_eq!(BUILTIN_SKILLS.len(), 19);
    }
}
