// Precision chroma-key background remover + frame auto-aligner for Gemini 3x2 sprite sheets,
// plus a richly shaded Capcom Street Fighter II / III style fallback sprite sheet generator.

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function colorDist(r1, g1, b1, r2, g2, b2) {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

// Flood-fill from all 4 edges of a cell to remove solid chroma-green/white/magenta background
// cleanly without eating interior character details.
function removeCellBackground(imgData, w, h) {
  const data = imgData.data;

  // Sample average background color from the 4 corners of this cell
  const samplePts = [
    [2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3],
    [Math.floor(w * 0.5), 2], [2, Math.floor(h * 0.5)], [w - 3, Math.floor(h * 0.5)]
  ];
  let bgR = 0, bgG = 0, bgB = 0;
  for (const [sx, sy] of samplePts) {
    const idx = (Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))) * 4;
    bgR += data[idx];
    bgG += data[idx + 1];
    bgB += data[idx + 2];
  }
  bgR /= samplePts.length;
  bgG /= samplePts.length;
  bgB /= samplePts.length;

  const isChromaGreenBg = bgG > bgR + 40 && bgG > bgB + 40;
  const threshold = isChromaGreenBg ? 115 : 68;

  const isBgPixel = (idx) => {
    const r = data[idx], g = data[idx + 1], b = data[idx + 2], a = data[idx + 3];
    if (a < 30) return true;
    if (colorDist(r, g, b, bgR, bgG, bgB) < threshold) return true;
    if (isChromaGreenBg && g > 135 && g - Math.max(r, b) > 52) return true;
    return false;
  };

  // BFS flood fill from cell perimeter
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0, qTail = 0;

  const enqueue = (x, y) => {
    const p = y * w + x;
    if (visited[p]) return;
    if (!isBgPixel(p * 4)) return;
    visited[p] = 1;
    queue[qTail++] = p;
  };

  for (let x = 0; x < w; x++) {
    enqueue(x, 0);
    enqueue(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  while (qHead < qTail) {
    const p = queue[qHead++];
    const x = p % w;
    const y = (p - x) / w;
    data[p * 4 + 3] = 0;

    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }

  // Also knock out trapped pure-green interior holes (e.g. between legs/arms) if chroma green
  if (isChromaGreenBg) {
    for (let i = 0; i < w * h; i++) {
      const idx = i * 4;
      if (data[idx + 3] === 0) continue;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      if (g > 155 && g - Math.max(r, b) > 65) {
        data[idx + 3] = 0;
      } else if (g > Math.max(r, b) + 28) {
        // Green spill suppression on sprite edge pixels
        data[idx + 1] = Math.round((r + b) * 0.5 + 14);
      }
    }
  }
}

const processedCache = new Map();

export async function processMasterSprite(rawDataUrl) {
  const img = await loadImage(rawDataUrl);
  const w = img.width;
  const h = img.height;
  const temp = document.createElement('canvas');
  temp.width = w;
  temp.height = h;
  const tctx = temp.getContext('2d', { willReadFrequently: true });
  tctx.drawImage(img, 0, 0);

  const imgData = tctx.getImageData(0, 0, w, h);
  removeCellBackground(imgData, w, h);
  tctx.putImageData(imgData, 0, 0);

  const d = imgData.data;
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 60) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const outSize = 384;
  const out = document.createElement('canvas');
  out.width = outSize;
  out.height = outSize;
  const octx = out.getContext('2d');

  let portrait = null;
  if (maxX > minX + 10 && maxY > minY + 10) {
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const scale = Math.min((outSize * 0.9) / bw, (outSize * 0.9) / bh);
    const dw = bw * scale;
    const dh = bh * scale;
    octx.drawImage(temp, minX, minY, bw, bh, (outSize - dw) * 0.5, (outSize - 12) - dh, dw, dh);

    const pCanvas = document.createElement('canvas');
    pCanvas.width = 180;
    pCanvas.height = 180;
    const pctx = pCanvas.getContext('2d');
    const bgGrad = pctx.createLinearGradient(0, 0, 180, 180);
    bgGrad.addColorStop(0, '#1e1b4b');
    bgGrad.addColorStop(1, '#701a75');
    pctx.fillStyle = bgGrad;
    pctx.fillRect(0, 0, 180, 180);
    const side = Math.min(bw, bh * 0.42);
    pctx.drawImage(temp, minX + (bw - side) * 0.5, Math.max(0, minY - side * 0.04), side, side, 6, 6, 168, 168);
    portrait = pCanvas.toDataURL('image/jpeg', 0.88);
  } else {
    octx.drawImage(temp, 0, 0, outSize, outSize);
  }

  return { dataUrl: out.toDataURL('image/png'), portrait };
}

export async function processGeminiSpriteSheet(rawDataUrl, uploadToServer = true) {
  if (!uploadToServer && processedCache.has(rawDataUrl)) {
    return processedCache.get(rawDataUrl);
  }
  const img = await loadImage(rawDataUrl);
  const cols = 3;
  const rows = 2;
  const srcCellW = Math.floor(img.width / cols);
  const srcCellH = Math.floor(img.height / rows);

  // Standardized clean transparent 3x2 sheet (256x256 per pose -> 768x512)
  const cellSize = 256;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = cellSize * cols;
  outCanvas.height = cellSize * rows;
  const octx = outCanvas.getContext('2d');

  const temp = document.createElement('canvas');
  temp.width = srcCellW;
  temp.height = srcCellH;
  const tctx = temp.getContext('2d', { willReadFrequently: true });

  let arcadePortrait = null;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tctx.clearRect(0, 0, srcCellW, srcCellH);
      tctx.drawImage(img, c * srcCellW, r * srcCellH, srcCellW, srcCellH, 0, 0, srcCellW, srcCellH);

      const cellData = tctx.getImageData(0, 0, srcCellW, srcCellH);
      removeCellBackground(cellData, srcCellW, srcCellH);
      tctx.putImageData(cellData, 0, 0);

      // Compute tight opaque bounding box to bottom-align feet identically across all 6 poses
      const d = cellData.data;
      let minX = srcCellW, minY = srcCellH, maxX = 0, maxY = 0;
      for (let y = 0; y < srcCellH; y++) {
        for (let x = 0; x < srcCellW; x++) {
          if (d[(y * srcCellW + x) * 4 + 3] > 60) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX > minX + 10 && maxY > minY + 10) {
        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const targetH = cellSize * 0.88;
        const targetW = cellSize * 0.88;
        const scale = Math.min(targetW / bw, targetH / bh);
        const drawW = bw * scale;
        const drawH = bh * scale;
        const dx = c * cellSize + (cellSize - drawW) * 0.5;
        const dy = r * cellSize + (cellSize - 10) - drawH; // Align feet to bottom baseline

        octx.imageSmoothingEnabled = true;
        octx.drawImage(temp, minX, minY, bw, bh, dx, dy, drawW, drawH);

        // Extract crisp SF2 arcade portrait from cell 0 (IDLE stance upper torso/head)
        if (r === 0 && c === 0) {
          const pCanvas = document.createElement('canvas');
          pCanvas.width = 180;
          pCanvas.height = 180;
          const pctx = pCanvas.getContext('2d');
          const bgGrad = pctx.createLinearGradient(0, 0, 180, 180);
          bgGrad.addColorStop(0, '#1e1b4b');
          bgGrad.addColorStop(1, '#4c1d95');
          pctx.fillStyle = bgGrad;
          pctx.fillRect(0, 0, 180, 180);

          const headSide = Math.min(bw, bh * 0.44);
          const hx = minX + (bw - headSide) * 0.5;
          const hy = Math.max(0, minY - headSide * 0.06);
          pctx.drawImage(temp, hx, hy, headSide, headSide, 8, 8, 164, 164);
          arcadePortrait = pCanvas.toDataURL('image/jpeg', 0.88);
        }
      }
    }
  }

  const processedDataUrl = outCanvas.toDataURL('image/png');

  // Persist transparent PNG on Drive D so PC & Mobile load it fast by URL
  let savedUrl = null;
  if (uploadToServer) {
    try {
      const resp = await fetch('/api/save-processed-sprite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl: processedDataUrl })
      });
      const json = await resp.json();
      if (json.ok && json.url) savedUrl = json.url;
    } catch {
      // fallback to inline dataUrl
    }
  }

  const res = {
    dataUrl: processedDataUrl,
    url: savedUrl,
    portrait: arcadePortrait
  };
  if (!uploadToServer) processedCache.set(rawDataUrl, res);
  return res;
}

// =========================================================================
// High-Detail Street Fighter II / III Arcade Fallback Sprite Generator
// Gives an immediate, dramatic, hand-shaded 16-bit/32-bit Capcom aesthetic
// using the user's real photo face & clothing palette even before Gemini AI!
// =========================================================================

function shadeHex(hex, percent) {
  const clean = String(hex || '#888888').replace('#', '');
  const num = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + percent));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + percent));
  const b = Math.max(0, Math.min(255, (num & 255) + percent));
  return `rgb(${r},${g},${b})`;
}

function drawMuscularLimb(g, x1, y1, x2, y2, thickness, baseColor, darkColor, hiColor) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.hypot(x2 - x1, y2 - y1);

  g.save();
  g.translate(x1, y1);
  g.rotate(angle);

  // Bold dark Capcom outline
  g.fillStyle = '#0c0a09';
  g.beginPath();
  g.ellipse(len * 0.5, 0, len * 0.56 + 2.5, thickness * 0.56 + 2.5, 0, 0, Math.PI * 2);
  g.fill();

  // Base muscle/cloth fill
  g.fillStyle = baseColor;
  g.beginPath();
  g.ellipse(len * 0.5, 0, len * 0.55, thickness * 0.54, 0, 0, Math.PI * 2);
  g.fill();

  // Bottom shadow crescent (SF2 cel shading)
  g.fillStyle = darkColor;
  g.beginPath();
  g.ellipse(len * 0.5, thickness * 0.16, len * 0.46, thickness * 0.34, 0, 0, Math.PI * 2);
  g.fill();

  // Top muscular specular highlight
  g.fillStyle = hiColor;
  g.beginPath();
  g.ellipse(len * 0.44, -thickness * 0.2, len * 0.32, thickness * 0.18, 0, 0, Math.PI * 2);
  g.fill();

  g.restore();
}

function drawArcadeFighterPose(g, cx, footY, poseId, profile, faceImg) {
  const c = profile.colors || {};
  const skin = c.skin || '#d9a477';
  const skinDark = shadeHex(skin, -42);
  const skinHi = shadeHex(skin, 34);
  const top = c.top || '#1e293b';
  const topDark = shadeHex(top, -36);
  const topHi = shadeHex(top, 30);
  const pants = c.pants || '#1d4ed8';
  const pantsDark = shadeHex(pants, -36);
  const pantsHi = shadeHex(pants, 28);
  const shoes = c.shoes || '#f8fafc';
  const hair = c.hair || '#1c1917';
  const powerCol = profile.power?.color || '#38bdf8';

  const bulk = profile.physique === 'fuerte' ? 1.18 : profile.physique === 'agil' ? 0.9 : 1.04;

  // Pose joint coordinates (all facing RIGHT, anchored relative to cx, footY)
  const poses = {
    idle: {
      hip: [0, -86], shoulder: [6, -142], head: [14, -170],
      bKnee: [-24, -46], bFoot: [-36, -6],
      fKnee: [26, -46], fFoot: [34, -6],
      bElbow: [-14, -116], bHand: [18, -126],
      fElbow: [20, -112], fHand: [48, -134]
    },
    walk: {
      hip: [4, -84], shoulder: [14, -138], head: [22, -166],
      bKnee: [-10, -44], bFoot: [-28, -8],
      fKnee: [36, -48], fFoot: [44, -14],
      bElbow: [-8, -114], bHand: [26, -134],
      fElbow: [30, -116], fHand: [42, -146]
    },
    punch: {
      hip: [10, -84], shoulder: [26, -138], head: [32, -165],
      bKnee: [-28, -46], bFoot: [-46, -6],
      fKnee: [34, -46], fFoot: [44, -6],
      bElbow: [-10, -122], bHand: [8, -118],
      fElbow: [62, -136], fHand: [102, -138]
    },
    kick: {
      hip: [-6, -92], shoulder: [-22, -144], head: [-24, -172],
      bKnee: [-12, -46], bFoot: [-16, -6],
      fKnee: [38, -108], fFoot: [94, -128],
      bElbow: [-42, -126], bHand: [-18, -120],
      fElbow: [8, -118], fHand: [28, -132]
    },
    special: {
      hip: [2, -78], shoulder: [18, -132], head: [26, -158],
      bKnee: [-32, -42], bFoot: [-48, -6],
      fKnee: [32, -44], fFoot: [44, -6],
      bElbow: [38, -124], bHand: [74, -126],
      fElbow: [44, -134], fHand: [80, -132]
    },
    hurt: {
      hip: [-10, -86], shoulder: [-28, -138], head: [-42, -164],
      bKnee: [-30, -44], bFoot: [-42, -6],
      fKnee: [14, -48], fFoot: [24, -10],
      bElbow: [-46, -112], bHand: [-60, -138],
      fElbow: [-4, -118], fHand: [16, -144]
    }
  };

  const p = poses[poseId] || poses.idle;
  const pt = (arr) => [cx + arr[0], footY + arr[1]];

  const hip = pt(p.hip);
  const sh = pt(p.shoulder);
  const hd = pt(p.head);
  const bK = pt(p.bKnee), bF = pt(p.bFoot);
  const fK = pt(p.fKnee), fF = pt(p.fFoot);
  const bE = pt(p.bElbow), bH = pt(p.bHand);
  const fE = pt(p.fElbow), fH = pt(p.fHand);

  // Back arm
  drawMuscularLimb(g, sh[0] - 6, sh[1] + 6, bE[0], bE[1], 19 * bulk, topDark, '#0f172a', top);
  drawMuscularLimb(g, bE[0], bE[1], bH[0], bH[1], 16 * bulk, skinDark, '#3b2416', skin);

  // Back leg + sneaker/boot
  drawMuscularLimb(g, hip[0] - 6, hip[1], bK[0], bK[1], 24 * bulk, pantsDark, '#0f172a', pants);
  drawMuscularLimb(g, bK[0], bK[1], bF[0], bF[1], 19 * bulk, pantsDark, '#0f172a', pants);
  drawBoot(g, bF[0], bF[1], shoes, 1);

  // Heroic muscular torso / jacket with Capcom shading
  g.save();
  const torsoAngle = Math.atan2(sh[1] - hip[1], sh[0] - hip[0]) + Math.PI / 2;
  g.translate((hip[0] + sh[0]) * 0.5, (hip[1] + sh[1]) * 0.5);
  g.rotate(torsoAngle);
  g.fillStyle = '#0c0a09';
  g.beginPath();
  g.moveTo(-24 * bulk, -34); g.lineTo(26 * bulk, -34);
  g.lineTo(20 * bulk, 32); g.lineTo(-18 * bulk, 32);
  g.closePath();
  g.fill();

  g.fillStyle = top;
  g.beginPath();
  g.moveTo(-21 * bulk, -31); g.lineTo(23 * bulk, -31);
  g.lineTo(17 * bulk, 29); g.lineTo(-15 * bulk, 29);
  g.closePath();
  g.fill();

  // Dramatic diagonal jacket/gi fold shading
  g.fillStyle = topDark;
  g.beginPath();
  g.moveTo(-21 * bulk, -31); g.lineTo(2 * bulk, -12);
  g.lineTo(14 * bulk, 29); g.lineTo(-15 * bulk, 29);
  g.closePath();
  g.fill();

  // Chest highlight & belt
  g.fillStyle = topHi;
  g.fillRect(2 * bulk, -26, 16 * bulk, 18);
  g.fillStyle = '#0f172a';
  g.fillRect(-18 * bulk, 22, 36 * bulk, 9);
  g.fillStyle = powerCol;
  g.fillRect(-5, 23, 12, 7);
  g.restore();

  // Front leg + boot
  drawMuscularLimb(g, hip[0] + 6, hip[1], fK[0], fK[1], 25 * bulk, pants, pantsDark, pantsHi);
  drawMuscularLimb(g, fK[0], fK[1], fF[0], fF[1], 20 * bulk, pants, pantsDark, pantsHi);
  drawBoot(g, fF[0], fF[1], shoes, poseId === 'kick' ? 1.15 : 1);

  // Head (with user's real face projected cleanly inside arcade shaded head!)
  g.save();
  g.translate(hd[0], hd[1]);
  g.fillStyle = '#0c0a09';
  g.beginPath(); g.arc(0, 0, 21, 0, Math.PI * 2); g.fill();
  g.fillStyle = skin;
  g.beginPath(); g.arc(0, 0, 18.5, 0, Math.PI * 2); g.fill();

  if (faceImg) {
    g.save();
    g.beginPath(); g.arc(2, 1, 16.5, 0, Math.PI * 2); g.clip();
    g.drawImage(faceImg, -15, -16, 34, 34);
    g.restore();
  } else {
    g.fillStyle = skinDark;
    g.beginPath(); g.arc(-4, 4, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0f172a';
    g.fillRect(6, -5, 6, 4);
  }

  // Stylized SF2 hair & headband
  g.fillStyle = '#0c0a09';
  g.beginPath(); g.arc(-2, -5, 19.5, Math.PI * 0.92, Math.PI * 2.08); g.fill();
  g.fillStyle = hair;
  g.beginPath(); g.arc(-2, -5, 17, Math.PI * 0.95, Math.PI * 2.04); g.fill();
  g.strokeStyle = powerCol;
  g.lineWidth = 4.5;
  g.beginPath(); g.moveTo(-17, -7); g.lineTo(17, -6); g.stroke();
  g.restore();

  // Front muscular arm + red/accent fighting glove
  drawMuscularLimb(g, sh[0] + 6, sh[1] + 4, fE[0], fE[1], 21 * bulk, top, topDark, topHi);
  drawMuscularLimb(g, fE[0], fE[1], fH[0], fH[1], 18 * bulk, skin, skinDark, skinHi);
  drawGlove(g, bH[0], bH[1], '#b91c1c', 12 * bulk);
  drawGlove(g, fH[0], fH[1], '#dc2626', (poseId === 'punch' ? 15.5 : 13) * bulk);

  // Special pose energy flare around hands
  if (poseId === 'special') {
    const grd = g.createRadialGradient(fH[0] + 8, fH[1], 4, fH[0] + 8, fH[1], 36);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.45, powerCol);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(fH[0] + 8, fH[1], 36, 0, Math.PI * 2); g.fill();
  }
}

function drawGlove(g, x, y, color, r) {
  g.save();
  g.fillStyle = '#0c0a09';
  g.beginPath(); g.arc(x, y, r + 2.2, 0, Math.PI * 2); g.fill();
  g.fillStyle = color;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.beginPath(); g.arc(x - r * 0.25, y - r * 0.28, r * 0.36, 0, Math.PI * 2); g.fill();
  g.restore();
}

function drawBoot(g, x, y, color, scale = 1) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.fillStyle = '#0c0a09';
  g.beginPath(); g.roundRect(-14, -12, 36, 17, 6); g.fill();
  g.fillStyle = color;
  g.beginPath(); g.roundRect(-12, -10, 32, 12, 5); g.fill();
  g.fillStyle = '#1e293b';
  g.fillRect(-12, 0, 32, 4);
  g.restore();
}

export async function generateArcadeFallbackSpriteSheet(profile) {
  const cellSize = 256;
  const cols = 3;
  const rows = 2;
  const canvas = document.createElement('canvas');
  canvas.width = cellSize * cols;
  canvas.height = cellSize * rows;
  const g = canvas.getContext('2d');

  let faceImg = null;
  if (profile.portrait) {
    try {
      faceImg = await loadImage(profile.portrait);
    } catch {
      faceImg = null;
    }
  }

  const order = ['idle', 'walk', 'punch', 'kick', 'special', 'hurt'];
  order.forEach((poseId, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = col * cellSize + cellSize * 0.46;
    const footY = row * cellSize + cellSize - 14;
    drawArcadeFighterPose(g, cx, footY, poseId, profile, faceImg);
  });

  // Slight Capcom 16-bit crisp pixel-art crunch pass for authentic SF2 feel!
  const pix = document.createElement('canvas');
  pix.width = 432;
  pix.height = 288;
  const pg = pix.getContext('2d');
  pg.drawImage(canvas, 0, 0, pix.width, pix.height);

  g.clearRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingEnabled = false;
  g.drawImage(pix, 0, 0, canvas.width, canvas.height);
  g.imageSmoothingEnabled = true;

  return canvas.toDataURL('image/png');
}
