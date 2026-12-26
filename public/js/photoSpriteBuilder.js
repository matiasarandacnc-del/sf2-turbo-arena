// Instant Local Full-Body Photo -> 6-Pose Arcade Sprite Sheet Converter (Zero API Key Needed!)
// Cuts out the background around the uploaded person, applies a vibrant Capcom-style arcade
// shading + dark ink outline filter, and articulates the real photo body into 6 fighting poses.

function colorDist(r1, g1, b1, r2, g2, b2) {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

// Removes background starting from all outer edges using multi-seed border sampling + BFS flood fill
function cutOutPerson(img, tolerance = 54) {
  const maxH = 420;
  const scale = Math.min(maxH / img.height, 360 / img.width, 1);
  const w = Math.max(48, Math.round(img.width * scale));
  const h = Math.max(64, Math.round(img.height * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample border palette along top, left, and right edges (handles slightly uneven walls/lighting)
  const bgSamples = [];
  const stepX = Math.max(4, Math.floor(w / 10));
  const stepY = Math.max(4, Math.floor(h / 10));
  for (let x = 0; x < w; x += stepX) {
    const i = x * 4;
    bgSamples.push([data[i], data[i + 1], data[i + 2]]);
  }
  for (let y = 0; y < h; y += stepY) {
    const il = (y * w) * 4;
    const ir = (y * w + (w - 1)) * 4;
    bgSamples.push([data[il], data[il + 1], data[il + 2]]);
    bgSamples.push([data[ir], data[ir + 1], data[ir + 2]]);
  }

  const matchesBg = (r, g, b, a) => {
    if (a < 30) return true;
    for (let s = 0; s < bgSamples.length; s++) {
      const sp = bgSamples[s];
      if (colorDist(r, g, b, sp[0], sp[1], sp[2]) < tolerance) return true;
    }
    return false;
  };

  // BFS flood fill from image border + local neighbor smoothness check
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  const tryPush = (x, y, refR, refG, refB, isBorder) => {
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2], a = data[idx + 3];
    const ok = isBorder
      ? matchesBg(r, g, b, a)
      : (matchesBg(r, g, b, a) || colorDist(r, g, b, refR, refG, refB) < tolerance * 0.42);
    if (!ok) return;
    visited[p] = 1;
    queue[tail++] = p;
  };

  for (let x = 0; x < w; x++) {
    tryPush(x, 0, 0, 0, 0, true);
    tryPush(x, h - 1, 0, 0, 0, true);
  }
  for (let y = 0; y < h; y++) {
    tryPush(0, y, 0, 0, 0, true);
    tryPush(w - 1, y, 0, 0, 0, true);
  }

  // Only erase if we don't accidentally erase >88% of the photo (protects high-tolerance cases)
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    const idx = p * 4;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];

    if (x > 0) tryPush(x - 1, y, r, g, b, false);
    if (x < w - 1) tryPush(x + 1, y, r, g, b, false);
    if (y > 0) tryPush(x, y - 1, r, g, b, false);
    if (y < h - 1) tryPush(x, y + 1, r, g, b, false);
  }

  const removedRatio = tail / (w * h);
  if (removedRatio < 0.88) {
    for (let i = 0; i < tail; i++) {
      data[queue[i] * 4 + 3] = 0;
    }
  }

  // Apply crisp Capcom 16-bit arcade cel-shading / vibrant color posterization to opaque pixels
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 40) continue;
    let r = data[i], g = data[i + 1], b = data[i + 2];

    // Boost saturation & arcade contrast
    const avg = (r + g + b) / 3;
    r = avg + (r - avg) * 1.28;
    g = avg + (g - avg) * 1.28;
    b = avg + (b - avg) * 1.28;
    r = (r - 128) * 1.12 + 128;
    g = (g - 128) * 1.12 + 128;
    b = (b - 128) * 1.12 + 128;

    // Gentle 16-bit arcade palette ramp quantization (14 levels per channel)
    const quant = (v) => Math.max(0, Math.min(255, Math.round(v / 18) * 18));
    data[i] = quant(r);
    data[i + 1] = quant(g);
    data[i + 2] = quant(b);
  }

  ctx.putImageData(imgData, 0, 0);

  // Tight bounding box around the person
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 60) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX + 12 || maxY <= minY + 20) {
    minX = 0; minY = 0; maxX = w - 1; maxY = h - 1;
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const cropped = document.createElement('canvas');
  cropped.width = bw;
  cropped.height = bh;
  cropped.getContext('2d').drawImage(c, minX, minY, bw, bh, 0, 0, bw, bh);
  return cropped;
}

function sliceRegion(src, rx, ry, rw, rh) {
  const sx = Math.max(0, Math.floor(src.width * rx));
  const sy = Math.max(0, Math.floor(src.height * ry));
  const sw = Math.max(4, Math.min(src.width - sx, Math.floor(src.width * rw)));
  const sh = Math.max(4, Math.min(src.height - sy, Math.floor(src.height * rh)));
  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

// Adds a crisp dark Capcom arcade outline around any transparent sprite canvas
function addArcadeOutline(srcCanvas, thickness = 2) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d');

  // Create dark silhouette copy
  const sil = document.createElement('canvas');
  sil.width = w;
  sil.height = h;
  const sg = sil.getContext('2d');
  sg.drawImage(srcCanvas, 0, 0);
  sg.globalCompositeOperation = 'source-in';
  sg.fillStyle = '#0c0814';
  sg.fillRect(0, 0, w, h);

  // Stamp outline offsets
  const dirs = [
    [-thickness, 0], [thickness, 0], [0, -thickness], [0, thickness],
    [-thickness, -thickness], [thickness, -thickness], [-thickness, thickness], [thickness, thickness]
  ];
  for (const [dx, dy] of dirs) {
    g.drawImage(sil, dx, dy);
  }
  g.drawImage(srcCanvas, 0, 0);
  return out;
}

function drawArcadeGlove(g, x, y, r = 13, color = '#dc2626') {
  g.save();
  g.fillStyle = '#0c0814';
  g.beginPath(); g.arc(x, y, r + 2.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = color;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.42)';
  g.beginPath(); g.arc(x - r * 0.28, y - r * 0.28, r * 0.34, 0, Math.PI * 2); g.fill();
  g.restore();
}

function drawActionArm(g, x1, y1, x2, y2, sleeveColor, skinColor, width = 16) {
  const mx = x1 + (x2 - x1) * 0.48;
  const my = y1 + (y2 - y1) * 0.48;
  g.save();
  g.lineCap = 'round';
  // Outline
  g.strokeStyle = '#0c0814';
  g.lineWidth = width + 5;
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  // Upper sleeve
  g.strokeStyle = sleeveColor;
  g.lineWidth = width;
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(mx, my); g.stroke();
  // Forearm skin
  g.strokeStyle = skinColor;
  g.lineWidth = width * 0.86;
  g.beginPath(); g.moveTo(mx, my); g.lineTo(x2, y2); g.stroke();
  g.restore();
}

function drawPoseIntoCell(parts, poseId, colors, powerColor) {
  const size = 256;
  const cell = document.createElement('canvas');
  cell.width = size;
  cell.height = size;
  const g = cell.getContext('2d');

  // Target total height ~220px standing cleanly near bottom (y=244)
  const footY = 244;
  const legH = 104;
  const torsoH = 78;
  const headH = 54;

  const legW = Math.min(54, Math.max(30, legH * (parts.leftLeg.width / parts.leftLeg.height)));
  const torsoW = Math.min(96, Math.max(54, torsoH * (parts.torso.width / parts.torso.height)));
  const headW = Math.min(64, Math.max(40, headH * (parts.head.width / parts.head.height)));

  const sleeveCol = colors?.top || '#1e293b';
  const skinCol = colors?.skin || '#d9a477';
  const cx = 122;

  const drawLimb = (img, x, y, w, h, rot = 0, pivotY = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.drawImage(img, -w * 0.5, -pivotY, w, h);
    g.restore();
  };

  if (poseId === 'idle') {
    // Grounded Street Fighter fighting stance with real photo legs, torso & head
    drawLimb(parts.leftLeg, cx - 18, footY - legH + 6, legW, legH, 0.14);
    drawLimb(parts.rightLeg, cx + 18, footY - legH + 6, legW, legH, -0.14);
    drawActionArm(g, cx - 12, footY - legH - torsoH + 22, cx + 22, footY - legH - torsoH + 24, sleeveCol, skinCol, 14);
    drawArcadeGlove(g, cx + 24, footY - legH - torsoH + 20, 12, '#b91c1c');
    drawLimb(parts.torso, cx, footY - legH - torsoH + 14, torsoW, torsoH, 0.06);
    drawLimb(parts.head, cx + 6, footY - legH - torsoH - headH + 26, headW, headH, 0.04);
    drawActionArm(g, cx - 8, footY - legH - torsoH + 26, cx + 44, footY - legH - torsoH + 18, sleeveCol, skinCol, 16);
    drawArcadeGlove(g, cx + 48, footY - legH - torsoH + 14, 13, '#dc2626');
  } else if (poseId === 'walk') {
    // Advancing high-guard combat step
    drawLimb(parts.leftLeg, cx - 26, footY - legH + 6, legW, legH, 0.24);
    drawLimb(parts.rightLeg, cx + 24, footY - legH + 2, legW, legH, -0.22);
    drawLimb(parts.torso, cx + 4, footY - legH - torsoH + 16, torsoW, torsoH, 0.1);
    drawLimb(parts.head, cx + 12, footY - legH - torsoH - headH + 28, headW, headH, 0.06);
    drawActionArm(g, cx + 6, footY - legH - torsoH + 28, cx + 38, footY - legH - torsoH + 6, sleeveCol, skinCol, 16);
    drawArcadeGlove(g, cx + 40, footY - legH - torsoH + 2, 13.5, '#dc2626');
  } else if (poseId === 'punch') {
    // Explosive straight power punch lunging forward!
    drawLimb(parts.leftLeg, cx - 28, footY - legH + 8, legW, legH, 0.28);
    drawLimb(parts.rightLeg, cx + 24, footY - legH + 8, legW, legH, -0.2);
    drawLimb(parts.torso, cx + 10, footY - legH - torsoH + 18, torsoW, torsoH, 0.22);
    drawLimb(parts.head, cx + 22, footY - legH - torsoH - headH + 30, headW, headH, 0.12);
    drawActionArm(g, cx + 14, footY - legH - torsoH + 28, cx + 104, footY - legH - torsoH + 20, sleeveCol, skinCol, 18);
    drawArcadeGlove(g, cx + 108, footY - legH - torsoH + 20, 16, '#ef4444');
    // Punch speed streaks
    g.strokeStyle = '#fef08a';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx + 52, footY - legH - torsoH + 10); g.lineTo(cx + 96, footY - legH - torsoH + 10);
    g.moveTo(cx + 58, footY - legH - torsoH + 30); g.lineTo(cx + 98, footY - legH - torsoH + 30);
    g.stroke();
  } else if (poseId === 'kick') {
    // Dynamic high martial-arts kick using user's REAL photo leg!
    drawLimb(parts.leftLeg, cx - 10, footY - legH + 4, legW, legH, 0.06);
    drawLimb(parts.torso, cx - 14, footY - legH - torsoH + 14, torsoW, torsoH, -0.26);
    drawLimb(parts.head, cx - 24, footY - legH - torsoH - headH + 26, headW, headH, -0.16);
    // Extended kicking leg rotated upward & right!
    drawLimb(parts.rightLeg, cx + 6, footY - legH + 12, legW * 1.05, legH * 1.06, -1.78);
    drawActionArm(g, cx - 16, footY - legH - torsoH + 26, cx + 24, footY - legH - torsoH + 18, sleeveCol, skinCol, 15);
    drawArcadeGlove(g, cx + 26, footY - legH - torsoH + 16, 12.5, '#dc2626');
  } else if (poseId === 'special') {
    // Dramatic Hadouken / power unleash pose with elemental glow!
    drawLimb(parts.leftLeg, cx - 32, footY - legH + 12, legW, legH, 0.34);
    drawLimb(parts.rightLeg, cx + 26, footY - legH + 12, legW, legH, -0.28);
    drawLimb(parts.torso, cx + 8, footY - legH - torsoH + 24, torsoW, torsoH, 0.24);
    drawLimb(parts.head, cx + 20, footY - legH - torsoH - headH + 34, headW, headH, 0.14);
    drawActionArm(g, cx + 10, footY - legH - torsoH + 30, cx + 76, footY - legH - torsoH + 24, sleeveCol, skinCol, 15);
    drawActionArm(g, cx + 14, footY - legH - torsoH + 36, cx + 82, footY - legH - torsoH + 34, sleeveCol, skinCol, 16);
    drawArcadeGlove(g, cx + 80, footY - legH - torsoH + 24, 12, '#dc2626');
    drawArcadeGlove(g, cx + 84, footY - legH - torsoH + 36, 12.5, '#dc2626');
    // Glowing power charge core
    const grd = g.createRadialGradient(cx + 96, footY - legH - torsoH + 30, 4, cx + 96, footY - legH - torsoH + 30, 34);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.5, powerColor || '#38bdf8');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(cx + 96, footY - legH - torsoH + 30, 34, 0, Math.PI * 2); g.fill();
  } else {
    // HURT / knockback recoil pose
    drawLimb(parts.leftLeg, cx - 18, footY - legH + 6, legW, legH, 0.18);
    drawLimb(parts.rightLeg, cx + 16, footY - legH + 2, legW, legH, -0.24);
    drawLimb(parts.torso, cx - 16, footY - legH - torsoH + 18, torsoW, torsoH, -0.34);
    drawLimb(parts.head, cx - 34, footY - legH - torsoH - headH + 32, headW, headH, -0.38);
    drawActionArm(g, cx - 14, footY - legH - torsoH + 26, cx + 18, footY - legH - torsoH + 6, sleeveCol, skinCol, 15);
    drawArcadeGlove(g, cx + 22, footY - legH - torsoH + 4, 12, '#dc2626');
  }

  return addArcadeOutline(cell, 2);
}

export async function buildPhotoArcadeSpriteSheet(img, colors, powerColor = '#38bdf8', tolerance = 54, uploadToServer = true) {
  const person = cutOutPerson(img, tolerance);

  // Segment the real person photo proportionally into articulated body parts
  const parts = {
    head: sliceRegion(person, 0.22, 0.0, 0.56, 0.23),
    torso: sliceRegion(person, 0.18, 0.20, 0.64, 0.35),
    leftLeg: sliceRegion(person, 0.12, 0.50, 0.40, 0.50),
    rightLeg: sliceRegion(person, 0.48, 0.50, 0.40, 0.50)
  };

  // Build standardized 768x512 3x2 transparent sprite sheet
  const cellSize = 256;
  const sheet = document.createElement('canvas');
  sheet.width = cellSize * 3;
  sheet.height = cellSize * 2;
  const sctx = sheet.getContext('2d');

  const poses = ['idle', 'walk', 'punch', 'kick', 'special', 'hurt'];
  poses.forEach((poseId, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const frame = drawPoseIntoCell(parts, poseId, colors, powerColor);
    sctx.drawImage(frame, col * cellSize, row * cellSize);
  });

  // Extract sharp arcade portrait from user's cut-out head
  const port = document.createElement('canvas');
  port.width = 180;
  port.height = 180;
  const pctx = port.getContext('2d');
  const pGrad = pctx.createLinearGradient(0, 0, 180, 180);
  pGrad.addColorStop(0, '#1e1b4b');
  pGrad.addColorStop(1, '#701a75');
  pctx.fillStyle = pGrad;
  pctx.fillRect(0, 0, 180, 180);
  const headFramed = addArcadeOutline(parts.head, 2);
  const hScale = Math.min(164 / headFramed.width, 164 / headFramed.height);
  const hw = headFramed.width * hScale;
  const hh = headFramed.height * hScale;
  pctx.drawImage(headFramed, (180 - hw) * 0.5, (180 - hh) * 0.5 + 4, hw, hh);
  const portrait = port.toDataURL('image/jpeg', 0.88);

  const dataUrl = sheet.toDataURL('image/png');

  // Persist on Drive D so PC & Mobile multiplayer rooms share your real photo fighter instantly!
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
    } catch {
      // fallback to inline dataUrl
    }
  }

  return { dataUrl, url, portrait };
}
