// Capcom Street Fighter II Turbo Palette-Swap & Body Adaptation Engine
// Takes a real Capcom-style 6-pose SF2 template (color-coded by garment zone) and recolors
// EVERY pixel to match the user's photo (shirt, pants, shoes, skin, hair, power gloves)
// while preserving 100% of the authentic hand-drawn Capcom shading, muscle highlights, and black outlines!

import { processGeminiSpriteSheet } from './spriteProcessor.js';

export const SF2_TEMPLATES = {
  hombre_flaco: '/assets/tpl_hombre_flaco_raw.jpg',
  atletico: '/assets/tpl_atletico_raw.jpg',
  fuerte: '/assets/tpl_fuerte_raw.jpg',
  hombre_robusto: '/assets/tpl_hombre_robusto_raw.jpg',
  mujer_normal: '/assets/tpl_mujer_normal_raw.jpg',
  agil: '/assets/tpl_agil_raw.jpg',
  mujer_robusta: '/assets/tpl_mujer_robusta_raw.jpg'
};

export const PHYSIQUE_LABELS = {
  hombre_flaco: 'Hombre Delgado (Sin músculos)',
  atletico: 'Hombre Atlético / Normal',
  fuerte: 'Hombre Musculoso',
  hombre_robusto: 'Hombre Robusto / Con panza',
  mujer_normal: 'Mujer Común (Sin músculos)',
  agil: 'Mujer Atlética / Fitness',
  mujer_robusta: 'Mujer Robusta / Curvy'
};

const cleanTemplateCache = new Map();

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function hexToRgb(hex) {
  const clean = String(hex || '#888888').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

// Capcom-style cel-shaded recoloring: maps template pixel luminance (v) onto ANY target RGB
// (handles pure white shirts, pure black hoodies, light-blue jeans, bright red, etc. with crisp folds!)
function applyCapcomShade(targetRgb, pixelVal, refMid = 0.72) {
  const [tr, tg, tb] = targetRgb;
  const targetLum = (0.299 * tr + 0.587 * tg + 0.114 * tb) / 255;
  const rel = pixelVal / refMid; // ~0.35 in deep folds, ~1.0 midtone, ~1.35 highlight

  // Special shading curve for very white garments (like Ryu's white gi / white T-shirt!)
  if (targetLum > 0.80) {
    const fold = Math.max(0.50, Math.min(1.06, 0.42 + rel * 0.58));
    // Cool slight blue-gray tint in deep folds for authentic Capcom white fabric
    return [
      Math.min(255, Math.round(tr * fold * (rel < 0.8 ? 0.94 : 1))),
      Math.min(255, Math.round(tg * fold * (rel < 0.8 ? 0.96 : 1))),
      Math.min(255, Math.round(tb * fold))
    ];
  }

  // Special shading curve for very dark/black garments so folds stay visible
  if (targetLum < 0.22) {
    const lift = Math.max(0, (rel - 0.82) * 78);
    const mult = Math.max(0.45, Math.min(1.45, rel));
    return [
      Math.min(255, Math.round(tr * mult + lift)),
      Math.min(255, Math.round(tg * mult + lift)),
      Math.min(255, Math.round(tb * mult + lift * 1.08))
    ];
  }

  // Rich chromatic garments (jeans, jackets, sneakers, red/green/orange tops)
  const mult = Math.max(0.32, Math.min(1.38, rel));
  const hiBoost = rel > 1.12 ? (rel - 1.12) * 95 : 0;
  return [
    Math.min(255, Math.round(tr * mult + hiBoost)),
    Math.min(255, Math.round(tg * mult + hiBoost)),
    Math.min(255, Math.round(tb * mult + hiBoost))
  ];
}

async function getCleanTemplateCanvas(physique) {
  const key = SF2_TEMPLATES[physique] ? physique : 'atletico';
  if (cleanTemplateCache.has(key)) return cleanTemplateCache.get(key);

  const rawUrl = SF2_TEMPLATES[key];
  const processed = await processGeminiSpriteSheet(rawUrl, false);
  const img = await loadImage(processed.dataUrl);

  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  cleanTemplateCache.set(key, c);
  return c;
}

export async function buildAdaptiveSF2SpriteSheet({
  physique = 'atletico',
  colors = {},
  powerColor = '#38bdf8',
  uploadToServer = true
}) {
  const baseCanvas = await getCleanTemplateCanvas(physique);
  const w = baseCanvas.width;
  const h = baseCanvas.height;
  const cellW = w / 3;
  const cellH = h / 2;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(baseCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const topRgb = hexToRgb(colors.top || '#f1f5f9');
  const pantsRgb = hexToRgb(colors.pants || '#5b8dc9');
  const shoesRgb = hexToRgb(colors.shoes || '#f8fafc');
  const skinRgb = hexToRgb(colors.skin || '#dca67b');
  const hairRgb = hexToRgb(colors.hair || '#261a14');
  const gloveRgb = hexToRgb(powerColor || colors.accent || '#ef4444');

  // Target skin luminance shift ratio vs base warm tan template skin (#e4a878)
  const baseSkin = [228, 168, 120];
  const skinRatio = [
    Math.max(0.45, Math.min(1.25, skinRgb[0] / baseSkin[0])),
    Math.max(0.42, Math.min(1.25, skinRgb[1] / baseSkin[1])),
    Math.max(0.38, Math.min(1.32, skinRgb[2] / baseSkin[2]))
  ];

  for (let y = 0; y < h; y++) {
    const localY = (y % cellH) / cellH; // 0 (top of pose) -> 1 (feet)
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] < 60) continue;

      const r = d[idx], g = d[idx + 1], b = d[idx + 2];
      const [hue, sat, val] = rgbToHsv(r, g, b);

      // Protect crisp dark Capcom ink outlines!
      if (val < 0.16 && sat < 0.5) continue;

      let outRgb = null;

      // 1. TOP / SHIRT (Royal Blue band: 192°..258°)
      if (hue >= 192 && hue <= 258 && sat > 0.24) {
        outRgb = applyCapcomShade(topRgb, val, 0.78);
      }
      // 2. GLOVES / ACCENT (Purple / Magenta band: 262°..334°)
      else if (hue >= 262 && hue <= 334 && sat > 0.26) {
        outRgb = applyCapcomShade(gloveRgb, val, 0.76);
      }
      // 3. PANTS / SHORTS (Crimson Red band: >=336° or <=12°)
      else if ((hue >= 336 || hue <= 12) && sat > 0.34) {
        outRgb = applyCapcomShade(pantsRgb, val, 0.74);
      }
      // 4. SHOES / BOOTS (checked BEFORE skin so golden-amber shoes recolor 100% cleanly!)
      else if (
        (localY > 0.78 && hue >= 25 && hue <= 76 && sat > 0.32) ||
        (localY > 0.30 && hue >= 40 && hue <= 74 && sat > 0.40)
      ) {
        outRgb = applyCapcomShade(shoesRgb, val, 0.84);
      }
      // 5. SKIN (Warm peach/tan tones: 13°..41°, moderate saturation, brighter than dark hair)
      else if (hue >= 13 && hue <= 41 && sat >= 0.16 && sat <= 0.68 && val >= 0.34) {
        outRgb = [
          Math.min(255, Math.round(r * (0.35 + skinRatio[0] * 0.65))),
          Math.min(255, Math.round(g * (0.35 + skinRatio[1] * 0.65))),
          Math.min(255, Math.round(b * (0.35 + skinRatio[2] * 0.65)))
        ];
      }
      // 6. HAIR (Dark brown/charcoal tones near head region only)
      else if (localY < 0.34 && val >= 0.16 && val <= 0.42 && sat < 0.55) {
        outRgb = applyCapcomShade(hairRgb, val * 2.1, 0.68);
      }

      if (outRgb) {
        d[idx] = outRgb[0];
        d[idx + 1] = outRgb[1];
        d[idx + 2] = outRgb[2];
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Extract crisp SF2 arcade portrait from Frame 0 (IDLE stance head/shoulders)
  const port = document.createElement('canvas');
  port.width = 180;
  port.height = 180;
  const pctx = port.getContext('2d');
  const bgGrad = pctx.createLinearGradient(0, 0, 180, 180);
  bgGrad.addColorStop(0, '#1e1b4b');
  bgGrad.addColorStop(1, '#6b21a8');
  pctx.fillStyle = bgGrad;
  pctx.fillRect(0, 0, 180, 180);
  // Crop upper-center of cell (0,0)
  pctx.drawImage(out, cellW * 0.24, cellH * 0.04, cellW * 0.52, cellH * 0.52, 6, 6, 168, 168);
  const portrait = port.toDataURL('image/jpeg', 0.88);

  const dataUrl = out.toDataURL('image/png');

  let url = null;
  if (uploadToServer) {
    try {
      const resp = await fetch('/api/save-processed-sprite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl })
      });
      const json = await resp.json();
      if (json.ok && json.url) url = json.url;
    } catch {}
  }

  return { dataUrl, url, portrait };
}
