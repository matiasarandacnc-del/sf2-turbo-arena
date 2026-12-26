// Analyzes an uploaded full-body photo to extract key fighter traits:
// estimated height/build proportions (agil / atletico / fuerte), skin tone, hair color,
// and real clothing colors (top, pants, shoes) — handles white clothing on white backgrounds cleanly!

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function sampleRegion(ctx, x, y, w, h, bg = null, allowBgFallback = false) {
  const rx = Math.max(0, Math.floor(x));
  const ry = Math.max(0, Math.floor(y));
  const rw = Math.max(1, Math.floor(w));
  const rh = Math.max(1, Math.floor(h));
  const data = ctx.getImageData(rx, ry, rw, rh).data;

  let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
  let allR = 0, allG = 0, allB = 0, allCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 100) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    allR += r; allG += g; allB += b; allCount++;

    if (bg) {
      const dist = Math.hypot(r - bg[0], g - bg[1], b - bg[2]);
      if (dist < 30) continue;
      const weight = Math.min(3, dist / 45);
      rSum += r * weight; gSum += g * weight; bSum += b * weight; wSum += weight;
    } else {
      rSum += r; gSum += g; bSum += b; wSum += 1;
    }
  }

  // If almost every pixel in the garment center matched the background (e.g. WHITE shirt on WHITE studio backdrop!)
  // use the actual sampled center color instead of throwing it away!
  if (wSum < Math.max(6, allCount * 0.14)) {
    if (allowBgFallback && allCount > 0) {
      return [allR / allCount, allG / allCount, allB / allCount];
    }
    return null;
  }
  return [rSum / wSum, gSum / wSum, bSum / wSum];
}

function sampleBackground(ctx, w, h) {
  const c1 = sampleRegion(ctx, 2, 2, w * 0.12, h * 0.12) || [245, 245, 245];
  const c2 = sampleRegion(ctx, w * 0.86, 2, w * 0.12, h * 0.12) || c1;
  return [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2, (c1[2] + c2[2]) / 2];
}

export function describeColorEs(hex) {
  const clean = String(hex || '#888888').replace('#', '');
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = (r + g + b) / 3;

  if (lum > 215 && sat < 0.22) return 'Blanco';
  if (lum < 55 && sat < 0.35) return 'Negro';
  if (sat < 0.18) return lum > 140 ? 'Gris claro' : 'Gris oscuro';

  let hue = 0;
  const d = max - min || 1;
  if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) hue = ((b - r) / d + 2) * 60;
  else hue = ((r - g) / d + 4) * 60;

  if (hue < 18 || hue >= 342) return lum < 110 ? 'Bordó' : 'Rojo';
  if (hue < 44) return lum < 145 ? 'Marrón / Caqui' : 'Naranja';
  if (hue < 78) return lum < 125 ? 'Verde oliva' : 'Amarillo';
  if (hue < 165) return lum < 100 ? 'Verde militar' : 'Verde';
  if (hue < 210) return 'Celeste';
  if (hue < 258) return lum > 155 ? 'Celeste / Jean' : 'Azul';
  if (hue < 305) return 'Violeta';
  return 'Rosa';
}

export function analyzeFullBodyPhoto(img) {
  const maxDim = 420;
  const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
  const cw = Math.max(64, Math.round(img.width * scale));
  const ch = Math.max(64, Math.round(img.height * scale));

  const work = document.createElement('canvas');
  work.width = cw;
  work.height = ch;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  wctx.drawImage(img, 0, 0, cw, ch);

  const bg = sampleBackground(wctx, cw, ch);
  const fullData = wctx.getImageData(0, 0, cw, ch).data;

  // Find vertical & horizontal bounds of the person (checking distance from background)
  let topY = Math.floor(ch * 0.04);
  let bottomY = Math.floor(ch * 0.96);
  let leftX = Math.floor(cw * 0.25);
  let rightX = Math.floor(cw * 0.75);

  const isFg = (x, y) => {
    const idx = (y * cw + x) * 4;
    if (fullData[idx + 3] < 100) return false;
    return Math.hypot(fullData[idx] - bg[0], fullData[idx + 1] - bg[1], fullData[idx + 2] - bg[2]) > 32;
  };

  for (let y = 0; y < ch * 0.45; y++) {
    let cnt = 0;
    for (let x = Math.floor(cw * 0.2); x < Math.floor(cw * 0.8); x++) if (isFg(x, y)) cnt++;
    if (cnt > cw * 0.04) { topY = Math.max(0, y - 2); break; }
  }
  for (let y = ch - 1; y > ch * 0.55; y--) {
    let cnt = 0;
    for (let x = Math.floor(cw * 0.15); x < Math.floor(cw * 0.85); x++) if (isFg(x, y)) cnt++;
    if (cnt > cw * 0.03) { bottomY = Math.min(ch - 1, y + 4); break; }
  }

  const bodyH = Math.max(ch * 0.52, bottomY - topY);

  // Find central torso X first using median foreground X across the head & upper chest (immune to rifles/bags!)
  let centerSumX = 0, centerCount = 0;
  for (let y = Math.floor(topY + bodyH * 0.05); y < Math.floor(topY + bodyH * 0.30); y += 2) {
    for (let x = 2; x < cw - 2; x += 2) {
      if (isFg(x, y)) {
        centerSumX += x;
        centerCount++;
      }
    }
  }
  const cx = centerCount > 10 ? centerSumX / centerCount : cw * 0.5;

  // Measure SOLID CONTIGUOUS body width crossing center X (ignores detached arms, rifles, bags!)
  // Uses median across rows so a single protruding object or elbow cannot skew the build!
  const measureSolidBand = (pStart, pEnd) => {
    const y1 = Math.floor(topY + bodyH * pStart);
    const y2 = Math.floor(topY + bodyH * pEnd);
    const widths = [];
    const midX = Math.max(2, Math.min(cw - 3, Math.round(cx)));

    for (let y = y1; y < y2; y += 2) {
      // Find contiguous foreground span around midX (allowing tiny 2px internal white/gap tolerance)
      let lx = midX;
      let rx = midX;
      let gap = 0;
      for (let x = midX; x >= 1; x--) {
        if (isFg(x, y)) { lx = x; gap = 0; }
        else { gap++; if (gap > 3) break; }
      }
      gap = 0;
      for (let x = midX; x < cw - 1; x++) {
        if (isFg(x, y)) { rx = x; gap = 0; }
        else { gap++; if (gap > 3) break; }
      }
      const wSpan = rx - lx;
      if (wSpan > 8) widths.push(wSpan);
    }

    if (widths.length === 0) return cw * 0.24;
    widths.sort((a, b) => a - b);
    // Use 45th percentile (robust against rifles/elbows sticking out on some rows!)
    return widths[Math.floor(widths.length * 0.45)];
  };

  const shoulderW = measureSolidBand(0.22, 0.34);
  const waistW = measureSolidBand(0.40, 0.52);
  const hipW = measureSolidBand(0.55, 0.67);

  const bodyW = Math.max(cw * 0.16, Math.max(shoulderW, waistW));
  const shoulderToH = shoulderW / bodyH;
  const waistToH = waistW / bodyH;
  const hipToH = hipW / bodyH;
  const waistToShoulder = waistW / Math.max(1, shoulderW);
  const hipToShoulder = hipW / Math.max(1, shoulderW);

  // Auto-detect body shape accurately:
  // Heavyset/chubby requires BOTH solid wide waist AND solid wide hips (prevents soldiers/jackets triggering false chubby!)
  let physique = 'atletico';
  let heightScale = 1.0;
  let widthScale = 1.0;
  let estHeightCm = 177;
  let estWeightKg = 76;

  if (waistToH >= 0.305 && hipToH >= 0.275 && waistToShoulder >= 0.80) {
    // Genuinely heavyset / round-bellied everyday build (e.g. chubby police officer)
    physique = 'hombre_robusto';
    heightScale = 1.02;
    widthScale = 1.08;
    estHeightCm = 179;
    estWeightKg = Math.min(132, Math.round(98 + Math.max(0, waistToH - 0.30) * 180));
  } else if (shoulderToH >= 0.35 && waistToShoulder < 0.80) {
    // Broad V-taper shoulders + narrower waist -> muscular fighter
    physique = 'fuerte';
    heightScale = 1.04;
    widthScale = 1.05;
    estHeightCm = 183;
    estWeightKg = 92;
  } else if (shoulderToH < 0.24 && waistToH < 0.20) {
    // Slim / slender non-muscular build
    physique = hipToShoulder > 0.98 ? 'mujer_normal' : 'hombre_flaco';
    heightScale = 0.97;
    widthScale = 0.94;
    estHeightCm = 171;
    estWeightKg = 62;
  } else {
    physique = 'atletico';
    heightScale = 0.98 + (bodyH / ch) * 0.05;
    widthScale = 0.97 + Math.max(0, waistToH - 0.22) * 0.45;
    estHeightCm = Math.round(172 + (bodyH / ch) * 10);
    estWeightKg = Math.round(70 + Math.max(0, waistToH - 0.20) * 95);
  }

  // Sample garment & body colors cleanly (allowBgFallback=true for top/shoes so WHITE clothes stay WHITE!)
  const hairRgb = sampleRegion(wctx, cx - bodyW * 0.22, topY + bodyH * 0.01, bodyW * 0.44, bodyH * 0.06, bg, false);
  const skinRgb = sampleRegion(wctx, cx - bodyW * 0.18, topY + bodyH * 0.07, bodyW * 0.36, bodyH * 0.08, bg, false);
  const topRgb = sampleRegion(wctx, cx - bodyW * 0.26, topY + bodyH * 0.24, bodyW * 0.52, bodyH * 0.20, bg, true);
  const pantsRgb = sampleRegion(wctx, cx - bodyW * 0.26, topY + bodyH * 0.56, bodyW * 0.52, bodyH * 0.22, bg, true);
  const shoesRgb = sampleRegion(wctx, cx - bodyW * 0.34, topY + bodyH * 0.88, bodyW * 0.68, bodyH * 0.10, bg, true);

  const skinHex = skinRgb ? rgbToHex(skinRgb[0], skinRgb[1], skinRgb[2]) : '#dca67b';
  const hairHex = hairRgb ? rgbToHex(hairRgb[0], hairRgb[1], hairRgb[2]) : '#2a1d17';
  const topHex = topRgb ? rgbToHex(topRgb[0], topRgb[1], topRgb[2]) : '#e8ecf2';
  const pantsHex = pantsRgb ? rgbToHex(pantsRgb[0], pantsRgb[1], pantsRgb[2]) : '#4b7bb5';
  const shoesHex = shoesRgb ? rgbToHex(shoesRgb[0], shoesRgb[1], shoesRgb[2]) : '#f1f5f9';

  // Quick square portrait of uploaded photo
  const port = document.createElement('canvas');
  port.width = 180;
  port.height = 180;
  const pctx = port.getContext('2d');
  const side = Math.min(cw * 0.55, bodyH * 0.26);
  pctx.drawImage(
    work,
    Math.max(0, Math.min(cw - side, cx - side * 0.5)),
    Math.max(0, topY - side * 0.04),
    side, side,
    0, 0, 180, 180
  );

  return {
    portrait: port.toDataURL('image/jpeg', 0.84),
    physique,
    traits: {
      heightCm: estHeightCm,
      weightKg: estWeightKg,
      heightScale: Number(heightScale.toFixed(2)),
      widthScale: Number(widthScale.toFixed(2)),
      topLabel: describeColorEs(topHex),
      pantsLabel: describeColorEs(pantsHex),
      shoesLabel: describeColorEs(shoesHex),
      hairLabel: describeColorEs(hairHex)
    },
    colors: {
      skin: skinHex,
      hair: hairHex,
      top: topHex,
      accent: '#38bdf8',
      pants: pantsHex,
      shoes: shoesHex
    }
  };
}

export function createSamplePhotoDataUrl(variant = 'street') {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 480;
  const g = c.getContext('2d');
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 300, 480);

  const isRed = variant === 'rival';
  const skin = isRed ? '#d99e73' : '#e0ac84';
  const hair = isRed ? '#2b1810' : '#241812';
  const top = isRed ? '#dc2626' : '#f1f5f9';
  const pants = isRed ? '#1f2937' : '#7cb0dc';
  const shoe = isRed ? '#92400e' : '#f8fafc';

  g.fillStyle = skin; g.beginPath(); g.arc(150, 76, 30, 0, Math.PI * 2); g.fill();
  g.fillStyle = hair; g.beginPath(); g.arc(150, 66, 31, Math.PI, Math.PI * 2.02); g.fill();
  g.fillStyle = top; g.beginPath(); g.roundRect(102, 114, 96, 134, 18); g.fill();
  g.fillStyle = skin; g.fillRect(78, 126, 22, 116); g.fillRect(200, 126, 22, 116);
  g.fillStyle = pants; g.fillRect(108, 246, 38, 174); g.fillRect(154, 246, 38, 174);
  g.fillStyle = shoe; g.fillRect(102, 418, 46, 24); g.fillRect(152, 418, 46, 24);
  return c.toDataURL('image/jpeg', 0.9);
}
