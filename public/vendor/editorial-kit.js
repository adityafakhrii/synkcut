// Synkcut v3.2 — Interactive Neo-Brutalist Editorial UI & Kodi Mascot Kit
// Bundled locally offline for 100% deterministic 60fps Studio preview & CDP MP4 export.

export const W = 1080;
export const H = 1920;

export const T = {
  stone: '#E2E3DF',
  charcoal: '#121211',
  vermilion: '#EE4E1B',
  cardWhite: '#FBFBF9',
  cardDark: '#1C1C1A',
  ink: '#141413',
  mutedLight: '#767671',
  mutedDark: '#94948E',
  cobalt: '#2563EB',
  cyan: '#38BDF8',
  green: '#16A34A',
  greenPill: '#153828',
  greenText: '#5CE0A6',
  amber: '#F59E0B',
  peachRow: '#FCEAE3',
};

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => (b <= a ? (x >= b ? 1 : 0) : clamp((x - a) / (b - a)));
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const easeInOutCubic = (t) => {
  const u = clamp(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
export const easeOutBack = (t, s = 1.55) => {
  const u = clamp(t);
  return 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
};
export const springPop = (t) => {
  const u = clamp(t);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return 1 - Math.exp(-6.5 * u) * Math.cos(11.5 * u);
};
export const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const cleanWord = (w) => String(w || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function createEditorialStage(opts = {}) {
  const canvas = opts.canvas || document.getElementById('viz');
  const ctx = canvas.getContext('2d');
  const elTopMeta = opts.elTopMeta || document.getElementById('topMeta');
  const elMetaBarFill = opts.elMetaBarFill || document.getElementById('metaBarFill');
  const elMetaLeft = opts.elMetaLeft || document.getElementById('metaLeft');
  const elMetaRight = opts.elMetaRight || document.getElementById('metaRight');
  const elCaption = opts.elCaption || document.getElementById('kineticCaption');

  // Live Custom Brand Mascot support (works immediately on new & already-generated videos!)
  const brandCfg = (typeof window !== 'undefined' && window.__SYNKCUT_BRAND__) || {};
  let customMascotImg = null;
  let lastRenderTime = 0.5;
  if (brandCfg.mascotMode === 'custom' && typeof brandCfg.mascotDataUrl === 'string' && brandCfg.mascotDataUrl.length > 30) {
    if (typeof window !== 'undefined') window.__SYNKCUT_ASSETS_READY__ = false;
    customMascotImg = new Image();
    const markMascotReady = () => {
      if (typeof window !== 'undefined') {
        window.__SYNKCUT_ASSETS_READY__ = true;
        if (typeof window.render === 'function') {
          try { window.render(lastRenderTime); } catch (_) {}
        }
      }
    };
    customMascotImg.onload = () => {
      if (typeof customMascotImg.decode === 'function') {
        customMascotImg.decode().catch(() => {}).finally(markMascotReady);
      } else {
        markMascotReady();
      }
    };
    customMascotImg.onerror = markMascotReady;
    customMascotImg.src = brandCfg.mascotDataUrl;
  } else if (typeof window !== 'undefined') {
    window.__SYNKCUT_ASSETS_READY__ = true;
  }

  function drawBackground(mode, t) {
    const bg = mode === 'dark' ? T.charcoal : mode === 'orange' ? T.vermilion : T.stone;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const driftX = (t * 14) % 44;
    const driftY = (t * 10) % 44;
    ctx.strokeStyle =
      mode === 'dark'
        ? 'rgba(255,255,255,0.032)'
        : mode === 'orange'
          ? 'rgba(20,20,19,0.055)'
          : 'rgba(20,20,19,0.038)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -44 + driftX; x < W + 44; x += 44) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = -44 + driftY; y < H + 44; y += 44) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    ctx.save();
    ctx.strokeStyle = mode === 'dark' ? 'rgba(238,78,27,0.22)' : 'rgba(20,20,19,0.12)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const px = 110 + ((i * 173) % 860);
      const py = 460 + ((i * 211 + Math.floor(t * 22)) % 880);
      const rot = t * (i % 2 === 0 ? 0.8 : -0.8) + i;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.moveTo(0, -7);
      ctx.lineTo(0, 7);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawHalftoneShadow(x, y, w, h, dotColor = 'rgba(20,20,19,0.22)', ox = 20, oy = 20) {
    ctx.save();
    ctx.fillStyle = dotColor;
    const spacing = 10;
    for (let py = y + oy; py < y + oy + h; py += spacing) {
      for (let px = x + ox; px < x + ox + w; px += spacing) {
        ctx.fillRect(px, py, 3.2, 3.2);
      }
    }
    ctx.restore();
  }

  function drawCard(x, y, w, h, cardOpts = {}) {
    const {
      r = 20,
      fill = T.cardWhite,
      stroke = T.ink,
      lw = 3.5,
      hardShadow = false,
      halftone = null,
    } = cardOpts;
    if (halftone) drawHalftoneShadow(x, y, w, h, halftone, 20, 20);
    ctx.save();
    if (hardShadow) {
      ctx.fillStyle = T.ink;
      ctx.beginPath();
      ctx.roundRect(x + 7, y + 7, w, h, r);
      ctx.fill();
    }
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    if (lw > 0) ctx.stroke();
    ctx.restore();
  }

  function drawLabel(text, x, y, labelOpts = {}) {
    const {
      size = 26,
      weight = 700,
      color = T.ink,
      align = 'left',
      baseline = 'middle',
      mono = false,
      alpha = 1,
    } = labelOpts;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    const fam = mono
      ? '"Cascadia Mono","Consolas",monospace'
      : '"Segoe UI Variable Display","Bahnschrift",sans-serif';
    ctx.font = `${weight} ${size}px ${fam}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(String(text ?? ''), x, y);
    ctx.restore();
  }

  function drawTiltedStamp(
    cx,
    cy,
    text,
    bg,
    fg,
    borderCol,
    angleDeg = -6,
    scale = 1,
    fontSize = 30
  ) {
    if (scale <= 0.01) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.font = `900 ${fontSize}px "Segoe UI Variable Display","Bahnschrift",sans-serif`;
    const tw = ctx.measureText(String(text)).width;
    const pw = tw + 46;
    const ph = fontSize + 28;
    ctx.fillStyle = T.ink;
    ctx.beginPath();
    ctx.roundRect(-pw / 2 + 5, -ph / 2 + 5, pw, ph, 12);
    ctx.fill();
    ctx.fillStyle = bg;
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(text), 0, 2);
    ctx.restore();
  }

  function drawInteractiveCursor(x, y, clickAge = -1, label = null) {
    ctx.save();
    if (clickAge >= 0 && clickAge < 0.55) {
      const u = clickAge / 0.55;
      ctx.strokeStyle = T.vermilion;
      ctx.lineWidth = 4 * (1 - u);
      ctx.globalAlpha = 1 - u;
      ctx.beginPath();
      ctx.arc(x, y, 12 + easeOutCubic(u) * 58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const pressScale =
      clickAge >= 0 && clickAge < 0.16 ? 1 - Math.sin((clickAge / 0.16) * Math.PI) * 0.24 : 1;

    ctx.translate(x, y);
    ctx.scale(pressScale, pressScale);

    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.moveTo(4, 6);
    ctx.lineTo(4, 46);
    ctx.lineTo(15, 36);
    ctx.lineTo(24, 52);
    ctx.lineTo(32, 47);
    ctx.lineTo(22, 31);
    ctx.lineTo(36, 31);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = T.ink;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 42);
    ctx.lineTo(12, 31);
    ctx.lineTo(21, 48);
    ctx.lineTo(29, 43);
    ctx.lineTo(19, 27);
    ctx.lineTo(34, 27);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (label) {
      ctx.font = '800 16px "Cascadia Mono","Consolas",monospace';
      const tw = ctx.measureText(String(label)).width;
      ctx.fillStyle = T.vermilion;
      ctx.strokeStyle = T.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(26, 36, tw + 22, 30, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(String(label), 37, 52);
    }
    ctx.restore();
  }

  function drawBurstParticles(cx, cy, age, color = T.vermilion) {
    if (age <= 0 || age > 0.7) return;
    const u = age / 0.7;
    ctx.save();
    ctx.globalAlpha = 1 - u;
    ctx.fillStyle = color;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const dist = 24 + easeOutCubic(u) * 78;
      const px = cx + Math.cos(a) * dist;
      const py = cy + Math.sin(a) * dist;
      ctx.beginPath();
      ctx.arc(px, py, 6 * (1 - u * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMiniFolderBadge(mode, t, badgeOpts = {}) {
    if (mode === 'orange') return;
    const handle = badgeOpts.handle ?? '@synkcut';
    const title = badgeOpts.title ?? 'DEEP DIVE';
    const subtitle = badgeOpts.subtitle ?? 'AI • TECH • LAB';
    if (!handle && !title) return;

    const x = 66;
    const y = 1435 + Math.sin(t * 2.4) * 4;
    const w = 242;
    const h = 132;
    drawHalftoneShadow(
      x,
      y + 16,
      w,
      h - 16,
      mode === 'dark' ? 'rgba(56,189,248,0.20)' : 'rgba(20,20,19,0.15)',
      12,
      14
    );

    ctx.save();
    ctx.fillStyle = T.cobalt;
    ctx.strokeStyle = T.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x + 12, y - 22, 126, 30, [8, 8, 0, 0]);
    ctx.fill();
    ctx.stroke();
    drawLabel(handle || 'STUDIO', x + 75, y - 7, {
      size: 12,
      weight: 700,
      color: '#FFFFFF',
      align: 'center',
      mono: true,
    });

    ctx.fillStyle = '#181817';
    ctx.beginPath();
    ctx.roundRect(x + 4, y + 4, w - 8, 42, 10);
    ctx.fill();
    ctx.stroke();

    ['#38BDF8', '#FDE047', '#EE4E1B', '#FBFBF9'].forEach((c, i) => {
      const lift = Math.sin(t * 3.5 + i) * 3;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.roundRect(x + 16 + i * 53, y + 12 + lift, 44, 28, 4);
      ctx.fill();
    });

    drawCard(x, y + 32, w, h - 32, { r: 12, fill: '#F4F3EE', stroke: T.ink, lw: 3 });
    ctx.fillStyle = T.cobalt;
    ctx.fillRect(x + w - 32, y + 34, 15, h - 36);
    ctx.strokeStyle = T.ink;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x + w - 32, y + 34, 15, h - 36);

    drawCard(x + 14, y + 46, 178, 68, { r: 8, fill: '#FFFFFF', stroke: T.ink, lw: 2.5 });
    drawLabel(String(title).slice(0, 14), x + 26, y + 68, { size: 18, weight: 900, color: T.ink });
    drawLabel(String(subtitle).slice(0, 18), x + 26, y + 92, {
      size: 11,
      weight: 700,
      color: T.mutedLight,
      mono: true,
    });
    ctx.restore();
  }

  function drawKodiMascot(pose, t, mode, lookTarget = { x: 480, y: 850 }, thinkText = 'kok bisa ya?') {
    // Allow user to hide mascot or swap in their own transparent PNG/WebP brand mascot live!
    if (brandCfg.mascotMode === 'none') return;

    const hover = Math.sin(t * 3.4) * 11;
    const tilt = Math.sin(t * 2.1) * 0.028 + (pose === 'shocked' ? 0.05 : 0);
    const bx = 815;
    const by = 1690 + hover;

    if (brandCfg.mascotMode === 'custom' && customMascotImg && customMascotImg.naturalWidth > 0) {
      const lookTilt = clamp((lookTarget.x - bx) / 900, -0.08, 0.08);
      const breathe = 1 + Math.sin(t * 4.2) * 0.022;
      const maxW = 340;
      const maxH = 340;
      const ratio = Math.min(maxW / customMascotImg.naturalWidth, maxH / customMascotImg.naturalHeight);
      const dw = customMascotImg.naturalWidth * ratio;
      const dh = customMascotImg.naturalHeight * ratio;

      // Ground shadow under custom mascot
      ctx.save();
      const shadowScale = 1 - hover * 0.012;
      ctx.fillStyle = mode === 'dark' ? 'rgba(0,0,0,0.48)' : 'rgba(20,20,19,0.18)';
      ctx.beginPath();
      ctx.ellipse(bx, 1882, (dw * 0.36) * shadowScale, 18 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Animated custom brand mascot (floating bob, subtle breathe & tilt toward cursor)
      ctx.save();
      ctx.translate(bx, by + 18);
      ctx.rotate(tilt + lookTilt);
      ctx.scale(breathe, 2 - breathe);
      ctx.shadowColor = mode === 'dark' ? 'rgba(0,0,0,0.5)' : 'rgba(20,20,19,0.22)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 10;
      ctx.drawImage(customMascotImg, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();

      // Keep think bubble support for custom mascot on 'think' pose!
      if (pose === 'think' && thinkText) {
        ctx.save();
        drawCard(bx - 210, by - dh * 0.5 - 66, 210, 56, {
          r: 18,
          fill: T.cardWhite,
          stroke: T.ink,
          lw: 3.5,
          shadow: true,
        });
        drawLabel(String(thinkText).slice(0, 18), bx - 105, by - dh * 0.5 - 38, {
          size: 20,
          weight: 800,
          color: T.ink,
          align: 'center',
        });
        ctx.restore();
      }
      return;
    }

    const gx = clamp((lookTarget.x - bx) / 450, -1, 1) * 10;
    const gy = clamp((lookTarget.y - by) / 700, -1, 1) * 7;

    ctx.save();
    const shadowScale = 1 - hover * 0.012;
    ctx.fillStyle = mode === 'dark' ? 'rgba(0,0,0,0.48)' : 'rgba(20,20,19,0.16)';
    ctx.beginPath();
    ctx.ellipse(bx, 1882, 138 * shadowScale, 20 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(tilt);

    drawCard(-95, 108, 190, 78, { r: 26, fill: '#27272A', stroke: T.ink, lw: 4.5 });
    drawCard(-56, 124, 112, 42, { r: 10, fill: '#18181B', stroke: T.cyan, lw: 2.5 });
    drawLabel('</> DEV', 0, 146, {
      size: 18,
      weight: 800,
      color: T.cyan,
      align: 'center',
      mono: true,
    });

    for (let r = 0; r < 2; r++) {
      const p = (t * 2.6 + r * 0.5) % 1;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.65;
      ctx.strokeStyle = mode === 'orange' ? '#FFFFFF' : T.cyan;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 194 + p * 30, 58 * (1 - p * 0.35), 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawCard(-194, -56, 38, 104, { r: 16, fill: T.cobalt, stroke: T.ink, lw: 4.5 });
    drawCard(156, -56, 38, 104, { r: 16, fill: T.cobalt, stroke: T.ink, lw: 4.5 });

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = mode === 'dark' ? '#CBD5E1' : T.ink;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, -20, 178, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -198);
    ctx.lineTo(0, -234);
    ctx.stroke();
    const antCol =
      pose === 'shocked'
        ? T.vermilion
        : pose === 'thumbsup' || pose === 'happy'
          ? '#4ADE80'
          : T.cyan;
    ctx.fillStyle = antCol;
    ctx.strokeStyle = T.ink;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, -246, 15 + Math.sin(t * 8) * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawCard(-166, -142, 332, 260, { r: 54, fill: '#F4F3EE', stroke: T.ink, lw: 5 });
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.roundRect(-142, -126, 130, 12, 6);
    ctx.fill();

    drawCard(-136, -104, 272, 178, { r: 34, fill: '#111318', stroke: T.ink, lw: 4 });

    const isBlink = t % 3.4 > 3.26 && pose !== 'shocked' && pose !== 'happy';
    const ledCol =
      pose === 'shocked'
        ? '#FF5454'
        : pose === 'thumbsup' || pose === 'happy'
          ? '#4ADE80'
          : T.cyan;

    ctx.save();
    ctx.shadowColor = ledCol;
    ctx.shadowBlur = 14;
    ctx.fillStyle = ledCol;
    ctx.strokeStyle = ledCol;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (pose === 'happy') {
      ctx.lineWidth = 9;
      [-62, 62].forEach((ex) => {
        ctx.beginPath();
        ctx.moveTo(ex - 22, -18);
        ctx.lineTo(ex, -46);
        ctx.lineTo(ex + 22, -18);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.arc(0, 12, 26, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else if (pose === 'shocked') {
      [-62, 62].forEach((ex) => {
        ctx.beginPath();
        ctx.roundRect(ex - 8 + gx * 0.4, -64, 16, 42, 8);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + gx * 0.4, -6, 8, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 42, 18, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      [-60, 60].forEach((ex) => {
        if (isBlink) {
          ctx.fillRect(ex - 22 + gx, -28 + gy, 44, 8);
        } else {
          ctx.beginPath();
          ctx.roundRect(ex - 18 + gx, -56 + gy, 36, 54, 14);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(ex - 6 + gx, -40 + gy, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = ledCol;
          ctx.shadowBlur = 14;
        }
      });

      ctx.lineWidth = 6.5;
      if (pose === 'think') {
        ctx.beginPath();
        ctx.moveTo(-22, 32);
        ctx.quadraticCurveTo(-8, 22, 4, 32);
        ctx.quadraticCurveTo(16, 42, 24, 30);
        ctx.stroke();
      } else if (pose === 'thumbsup') {
        ctx.beginPath();
        ctx.arc(0, 18, 22, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.roundRect(-20 + gx * 0.4, 24, 40, 10, 5);
        ctx.fill();
      }
    }
    ctx.restore();

    ctx.save();
    if (pose === 'point') {
      const wag = Math.sin(t * 5.5) * 8;
      ctx.translate(-225, -56 + wag);
      ctx.rotate(0.52);
      drawCard(-32, -24, 68, 48, { r: 18, fill: '#F4F3EE', stroke: T.ink, lw: 4.5 });
      drawCard(-64, -12, 38, 22, { r: 10, fill: T.cobalt, stroke: T.ink, lw: 4 });
    } else if (pose === 'thumbsup') {
      const bounce = Math.sin(t * 6) * 7;
      ctx.translate(-228, -22 + bounce);
      drawCard(-32, -24, 64, 52, { r: 16, fill: '#F4F3EE', stroke: T.ink, lw: 4.5 });
      drawCard(-14, -54, 26, 36, { r: 10, fill: T.cobalt, stroke: T.ink, lw: 4 });
    } else if (pose === 'think') {
      const tap = Math.sin(t * 7) * 4;
      ctx.translate(-115, 92 + tap);
      ctx.rotate(-0.3);
      drawCard(-28, -22, 62, 44, { r: 16, fill: '#F4F3EE', stroke: T.ink, lw: 4.5 });
    } else if (pose === 'shocked') {
      const shake = Math.sin(t * 24) * 5;
      ctx.translate(-222 + shake, -82);
      ctx.rotate(-0.4);
      drawCard(-28, -28, 56, 56, { r: 16, fill: '#F4F3EE', stroke: T.ink, lw: 4.5 });
    } else {
      ctx.translate(-222, -45 + Math.sin(t * 8) * 14);
      ctx.rotate(-0.45 + Math.sin(t * 8) * 0.22);
      drawCard(-28, -26, 58, 52, { r: 18, fill: '#F4F3EE', stroke: T.ink, lw: 4.5 });
    }
    ctx.restore();

    ctx.save();
    if (pose === 'shocked') {
      const shake = -Math.sin(t * 24) * 5;
      ctx.translate(222 + shake, -82);
      ctx.rotate(0.4);
      drawCard(-28, -28, 56, 56, { r: 16, fill: '#F4F3EE', stroke: T.ink, lw: 4.5 });
    } else if (pose === 'happy') {
      ctx.translate(222, -60 - Math.sin(t * 8) * 14);
      ctx.rotate(0.45 - Math.sin(t * 8) * 0.22);
      drawCard(-28, -26, 58, 52, { r: 18, fill: '#F4F3EE', stroke: T.ink, lw: 4.5 });
    } else {
      ctx.translate(216, 48 + Math.cos(t * 3.4) * 6);
      drawCard(-24, -24, 48, 48, { r: 16, fill: '#F4F3EE', stroke: T.ink, lw: 4.5 });
    }
    ctx.restore();

    ctx.restore();

    if (pose === 'think' && thinkText) {
      const bob = Math.sin(t * 4) * 5;
      ctx.save();
      drawCard(500, 1368 + bob, 265, 68, {
        r: 34,
        fill: '#FFFFFF',
        stroke: T.ink,
        lw: 3.5,
        hardShadow: true,
      });
      drawLabel(String(thinkText).slice(0, 18), 632, 1403 + bob, {
        size: 22,
        weight: 800,
        color: T.ink,
        align: 'center',
      });
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = T.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(738, 1462 + bob, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(760, 1488 + bob, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function updateKineticCaption(t, words, mode, serifSet) {
    if (!elCaption) return;
    if (!words || !words.length) {
      elCaption.innerHTML = '';
      return;
    }

    const PHRASE_SIZE = 4;
    let activeIdx = 0;
    for (let i = 0; i < words.length; i++) {
      if (t >= words[i].start - 0.04) activeIdx = i;
    }

    const phraseIdx = Math.floor(activeIdx / PHRASE_SIZE);
    const startIdx = phraseIdx * PHRASE_SIZE;
    const slice = words.slice(startIdx, startIdx + PHRASE_SIZE);

    const solidCol = mode === 'dark' ? '#F5F4EF' : '#141413';
    const ghostCol = mode === 'dark' ? 'rgba(245,244,239,0.20)' : 'rgba(20,20,19,0.20)';
    const serifCol = mode === 'orange' ? '#FFFFFF' : mode === 'dark' ? '#FF7849' : '#EE4E1B';

    let html = '';
    for (let i = 0; i < slice.length; i++) {
      const w = slice[i];
      const gIdx = startIdx + i;
      const revealed = gIdx <= activeIdx;
      const isCurrent = gIdx === activeIdx;
      const isSerif = serifSet.has(cleanWord(w.word));
      const color = revealed ? (isSerif ? serifCol : solidCol) : ghostCol;

      let transform = 'translateY(0px) scale(1)';
      if (isCurrent) {
        const wordAge = clamp((t - w.start) / 0.22);
        const lift = (1 - easeOutCubic(wordAge)) * 10;
        const sc = 1 + Math.sin(wordAge * Math.PI) * 0.065;
        transform = `translateY(${-lift.toFixed(1)}px) scale(${sc.toFixed(3)})`;
      }
      html += `<span class="kw${isSerif ? ' serif' : ''}" style="color:${color};transform:${transform}">${w.word}</span>`;
    }
    elCaption.innerHTML = html;
  }

  function mountEditorialRender({ transcript, serifWords = [], chapters = [], badge = {} }) {
    const tr = transcript || window.__SYNKCUT_TRANSCRIPT__ || { totalDurationSec: 30, beats: [], words: [] };
    const totalSec = Math.max(4, Number(tr.totalDurationSec) || 30);
    const allWords = Array.isArray(tr.words) ? tr.words : [];
    const srcBeats = Array.isArray(tr.beats) ? tr.beats : [];
    const serifSet = new Set(serifWords.map((w) => cleanWord(w)).filter(Boolean));
    const count = Math.max(1, chapters.length);

    // Map Synkcut's N voiceover beats evenly into the 5 rich interactive chapters
    const chapterWindows = chapters.map((ch, idx) => {
      let startSec = (idx / count) * totalSec;
      let endSec = ((idx + 1) / count) * totalSec;
      if (srcBeats.length >= count) {
        const bStart = Math.floor((idx * srcBeats.length) / count);
        const bEnd = Math.max(bStart + 1, Math.floor(((idx + 1) * srcBeats.length) / count)) - 1;
        startSec = Number(srcBeats[bStart]?.startSec ?? startSec);
        endSec = Number(srcBeats[Math.min(srcBeats.length - 1, bEnd)]?.endSec ?? endSec);
      }
      const chWords = allWords.filter((w) => w.end > startSec && w.start < endSec);
      return { ...ch, startSec, endSec: Math.max(startSec + 0.5, endSec), words: chWords };
    });

    function renderChapterLayer(idx, lt, bDur, globalT) {
      const cfg = chapterWindows[idx] || chapterWindows[0];
      drawBackground(cfg.mode || 'stone', globalT);
      const lookTarget = (typeof cfg.fn === 'function' ? cfg.fn(lt, bDur) : null) || { x: 540, y: 860 };
      drawMiniFolderBadge(cfg.mode || 'stone', globalT, badge);
      drawKodiMascot(cfg.pose || 'point', globalT, cfg.mode || 'stone', lookTarget, cfg.thinkText);
    }

    window.render = function (t) {
      const clampedT = clamp(Number(t) || 0, 0, totalSec);
      lastRenderTime = clampedT;
      if (elMetaBarFill) elMetaBarFill.style.width = `${(clampedT / totalSec) * 100}%`;

      let cIdx = chapterWindows.length - 1;
      for (let i = 0; i < chapterWindows.length; i++) {
        if (clampedT < chapterWindows[i].endSec) {
          cIdx = i;
          break;
        }
      }
      const ch = chapterWindows[cIdx];
      const lt = Math.max(0, clampedT - ch.startSec);
      const cDur = Math.max(0.5, ch.endSec - ch.startSec);

      if (elTopMeta) elTopMeta.style.color = ch.mode === 'dark' ? '#A8A8A2' : '#222220';
      if (elMetaBarFill) elMetaBarFill.style.background = ch.mode === 'orange' ? '#141413' : '#EE4E1B';
      if (elMetaLeft) elMetaLeft.textContent = ch.left || `// 0${cIdx + 1}`;
      if (elMetaRight) elMetaRight.innerHTML = ch.right || `FASE <span class="meta-accent">${cIdx + 1}</span>/${count}`;

      const TRANS_DUR = 0.48;
      if (cIdx > 0 && lt < TRANS_DUR) {
        const prev = chapterWindows[cIdx - 1];
        const prevDur = Math.max(0.5, prev.endSec - prev.startSec);
        const u = easeInOutCubic(lt / TRANS_DUR);

        renderChapterLayer(cIdx - 1, prevDur + lt, prevDur, clampedT);

        ctx.save();
        ctx.beginPath();
        if (cIdx % 2 === 1) {
          const sweepY = lerp(H + 260, -260, u);
          ctx.moveTo(0, sweepY + 180);
          ctx.lineTo(W, sweepY - 140);
          ctx.lineTo(W, H);
          ctx.lineTo(0, H);
          ctx.closePath();
        } else {
          ctx.arc(W / 2, 880, u * 1280, 0, Math.PI * 2);
        }
        ctx.clip();

        const inZoom = lerp(1.045, 1.0, u);
        ctx.translate(W / 2, H / 2);
        ctx.scale(inZoom, inZoom);
        ctx.translate(-W / 2, -H / 2);
        renderChapterLayer(cIdx, lt, cDur, clampedT);
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = T.vermilion;
        ctx.lineWidth = 8 * Math.sin(u * Math.PI);
        ctx.beginPath();
        if (cIdx % 2 === 1) {
          const sweepY = lerp(H + 260, -260, u);
          ctx.moveTo(0, sweepY + 180);
          ctx.lineTo(W, sweepY - 140);
        } else {
          ctx.arc(W / 2, 880, u * 1280, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.restore();
      } else {
        renderChapterLayer(cIdx, lt, cDur, clampedT);
      }

      updateKineticCaption(clampedT, ch.words.length ? ch.words : allWords, ch.mode || 'stone', serifSet);
    };

    window.render(0.5);
  }

  return {
    ctx,
    W,
    H,
    T,
    drawBackground,
    drawHalftoneShadow,
    drawCard,
    drawLabel,
    drawTiltedStamp,
    drawInteractiveCursor,
    drawBurstParticles,
    drawMiniFolderBadge,
    drawKodiMascot,
    mountEditorialRender,
  };
}
