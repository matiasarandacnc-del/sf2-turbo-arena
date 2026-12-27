// Pure 2D Street Fighter II Turbo Arcade Engine (60 FPS on any PC or mobile, zero GPU required)
import { processGeminiSpriteSheet, generateArcadeFallbackSpriteSheet } from './spriteProcessor.js';

const LOGIC_W = 960;
const LOGIC_H = 540;
const GROUND_Y = 472;
const WORLD_TO_PX = 68; // maps combatEngine world X [-5.9..5.9] -> screen space

// 3x2 grid frame mapping (col, row from top-left)
const FRAME_CELL = {
  idle: { c: 0, r: 0 },
  walk: { c: 1, r: 0 },
  block: { c: 1, r: 0 },
  punch: { c: 2, r: 0 },
  kick: { c: 0, r: 1 },
  special: { c: 1, r: 1 },
  hurt: { c: 2, r: 1 },
  ko: { c: 2, r: 1 },
  victory: { c: 0, r: 0 }
};

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export class Arena2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.canvas.width = LOGIC_W;
    this.canvas.height = LOGIC_H;

    this.smoothFilter = true; // matches the smooth HD upscaled look in the user's SF2 Turbo video!
    this.stageImg = null;
    this.loadStage('/assets/stage_lasvegas.jpg');

    this.sheets = { p1: null, p2: null };
    this.profiles = { p1: null, p2: null };
    this.sparks = [];
    this.spikes = [];
    this.novas = [];
    this.afterimages = [];
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '#ffffff';
    this.cameraX = 0;
    this.time = 0;
  }

  loadStage(url) {
    loadImg(url)
      .then((img) => { this.stageImg = img; })
      .catch(() => { this.stageImg = null; });
  }

  async resolveSheetImage(profile) {
    if (profile.spriteSheetDataUrl) {
      try { return await loadImg(profile.spriteSheetDataUrl); } catch {}
    }
    if (profile.spriteSheetUrl) {
      try {
        // Raw demo assets ending in _raw.jpg get auto chroma-keyed once in browser
        if (profile.spriteSheetUrl.includes('_raw.')) {
          const processed = await processGeminiSpriteSheet(profile.spriteSheetUrl, false);
          return await loadImg(processed.dataUrl);
        }
        return await loadImg(profile.spriteSheetUrl);
      } catch {}
    }
    const fallbackUrl = await generateArcadeFallbackSpriteSheet(profile);
    return await loadImg(fallbackUrl);
  }

  async setFighters(p1Profile, p2Profile) {
    this.profiles.p1 = p1Profile;
    this.profiles.p2 = p2Profile;
    this.clearVfx();
    this.sheets.p1 = null;
    this.sheets.p2 = null;

    const [s1, s2] = await Promise.all([
      this.resolveSheetImage(p1Profile),
      this.resolveSheetImage(p2Profile)
    ]);
    this.sheets.p1 = s1;
    this.sheets.p2 = s2;
  }

  clearVfx() {
    this.sparks = [];
    this.spikes = [];
    this.novas = [];
    this.afterimages = [];
  }

  worldToScreenX(wx) {
    return LOGIC_W * 0.5 + (wx - this.cameraX) * WORLD_TO_PX;
  }

  worldToScreenY(wy) {
    return GROUND_Y - wy * 92;
  }

  triggerShake(amount = 0.35, colorHex = 0xffffff) {
    this.shake = Math.max(this.shake, amount * 26);
    this.flash = 0.25;
    this.flashColor = '#' + (colorHex >>> 0).toString(16).padStart(6, '0');
  }

  spawnImpactBurst(wx, wy, colorHex, count = 16, scale = 1) {
    const col = '#' + (colorHex >>> 0).toString(16).padStart(6, '0');
    const sx = this.worldToScreenX(wx);
    const sy = this.worldToScreenY(wy);

    // Classic Capcom SF2 jagged hit-spark star!
    this.sparks.push({
      type: 'star',
      x: sx,
      y: sy,
      color: col,
      radius: 44 * scale,
      life: 0.22,
      maxLife: 0.22,
      rot: Math.random() * Math.PI
    });

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (140 + Math.random() * 280) * scale;
      this.sparks.push({
        type: 'dot',
        x: sx,
        y: sy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        size: (3 + Math.random() * 5) * scale,
        color: i % 3 === 0 ? '#ffffff' : col,
        life: 0.26 + Math.random() * 0.2,
        maxLife: 0.46
      });
    }
  }

  spawnGroundSpike(wx, colorHex, height = 1.4) {
    const col = '#' + (colorHex >>> 0).toString(16).padStart(6, '0');
    this.spikes.push({
      wx,
      color: col,
      maxH: height * 92,
      life: 0.58,
      maxLife: 0.58
    });
    this.spawnImpactBurst(wx, 0.25, colorHex, 10, 0.8);
  }

  spawnNovaWave(wx, wy, colorHex) {
    const col = '#' + (colorHex >>> 0).toString(16).padStart(6, '0');
    this.novas.push({
      x: this.worldToScreenX(wx),
      y: this.worldToScreenY(wy),
      color: col,
      radius: 30,
      maxRadius: 230,
      life: 0.42,
      maxLife: 0.42
    });
    this.spawnImpactBurst(wx, wy, colorHex, 24, 1.3);
  }

  drawFallbackStage(g) {
    const sky = g.createLinearGradient(0, 0, 0, 355);
    sky.addColorStop(0, '#090617');
    sky.addColorStop(0.6, '#1f1035');
    sky.addColorStop(1, '#3b1544');
    g.fillStyle = sky;
    g.fillRect(0, 0, LOGIC_W, 360);

    // Las Vegas golden neon sign
    g.fillStyle = '#422006';
    g.fillRect(310, 88, 340, 120);
    g.strokeStyle = '#facc15';
    g.lineWidth = 4;
    g.strokeRect(310, 88, 340, 120);
    g.fillStyle = '#fde047';
    g.font = '900 38px Impact, sans-serif';
    g.textAlign = 'center';
    g.fillText('LAS VEGAS ARENA', 480, 160);

    // Purple-magenta Las Vegas floor
    const fl = g.createLinearGradient(0, 355, 0, LOGIC_H);
    fl.addColorStop(0, '#581c5c');
    fl.addColorStop(1, '#270e33');
    g.fillStyle = fl;
    g.fillRect(0, 355, LOGIC_W, LOGIC_H - 355);
  }

  drawStage(g) {
    if (this.stageImg) {
      // Smooth 2D Capcom parallax scrolling across the Las Vegas street!
      const overscan = 160;
      const drawW = LOGIC_W + overscan * 2;
      const drawH = LOGIC_H;
      const panOffset = Math.max(-overscan, Math.min(overscan, -this.cameraX * 30));
      g.imageSmoothingEnabled = this.smoothFilter;
      g.drawImage(this.stageImg, -overscan + panOffset, 0, drawW, drawH);

      // Subtle atmospheric bottom floor contrast vignette so fighters pop crisply
      const vig = g.createLinearGradient(0, 380, 0, LOGIC_H);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(10,4,18,0.42)');
      g.fillStyle = vig;
      g.fillRect(0, 380, LOGIC_W, LOGIC_H - 380);
    } else {
      this.drawFallbackStage(g);
    }
  }

  drawFighter(g, fState, sheet, profile) {
    if (!fState) return;
    const sx = this.worldToScreenX(fState.x);
    const sy = this.worldToScreenY(fState.y);
    const facing = fState.facing >= 0 ? 1 : -1;

    // 1. Classic Street Fighter II dark oval floor shadow
    const shadowScale = Math.max(0.42, 1 - fState.y * 0.16);
    g.save();
    g.fillStyle = 'rgba(6, 4, 14, 0.62)';
    g.beginPath();
    g.ellipse(sx, GROUND_Y + 4, 72 * shadowScale, 15 * shadowScale, 0, 0, Math.PI * 2);
    g.fill();

    // Subtle elemental aura ring under feet when Special Power is charged
    const charged = (fState.power || 0) >= (profile?.power?.energyCost || 35);
    if (charged) {
      const pulse = 0.55 + Math.sin(this.time * 9) * 0.25;
      g.strokeStyle = profile?.power?.color || '#38bdf8';
      g.globalAlpha = pulse;
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(sx, GROUND_Y + 4, 80 * shadowScale, 18 * shadowScale, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();

    if (!sheet) return;

    // Pick animation frame from 3x2 grid
    let frameKey = 'idle';
    const act = fState.action;
    if (act === 'walk_fwd' || act === 'walk_back') {
      frameKey = Math.floor(this.time * 10) % 2 === 0 ? 'walk' : 'idle';
    } else if (act === 'jump') {
      frameKey = 'kick';
    } else if (FRAME_CELL[act]) {
      frameKey = act;
    }
    const cell = FRAME_CELL[frameKey] || FRAME_CELL.idle;
    const cellW = sheet.width / 3;
    const cellH = sheet.height / 2;

    // Dynamic SF2 arcade motion feel
    let drawScaleX = 1;
    let drawScaleY = 1;
    let lungeX = 0;
    let rot = 0;
    let extraY = 0;

    if (act === 'idle') {
      const b = Math.sin(this.time * 8);
      drawScaleY = 1 + b * 0.022;
      drawScaleX = 1 - b * 0.012;
    } else if (act === 'walk_fwd' || act === 'walk_back') {
      extraY = -Math.abs(Math.sin(this.time * 14)) * 6;
    } else if (act === 'punch' || act === 'kick') {
      const ext = Math.sin(Math.min(1, fState.actionProgress || 0) * Math.PI);
      lungeX = facing * ext * 26;
      drawScaleX = 1 + ext * 0.06;
    } else if (act === 'special') {
      const ext = Math.sin(Math.min(1, fState.actionProgress || 0) * Math.PI);
      lungeX = facing * ext * 30;
      drawScaleX = 1 + ext * 0.08;
      drawScaleY = 1 + ext * 0.05;
      // Leave blazing afterimages during dash special!
      if (profile?.power?.archetype === 'dash' && Math.random() < 0.55) {
        this.afterimages.push({
          sheet, cell, x: sx, y: sy, facing, color: profile.power.color, life: 0.22, maxLife: 0.22
        });
      }
    } else if (act === 'hurt') {
      lungeX = Math.sin(this.time * 58) * 9;
      rot = -facing * 0.14;
    } else if (act === 'ko') {
      const fall = Math.min(1, fState.actionProgress || 0);
      rot = -facing * fall * Math.PI * 0.48;
      extraY = fall * 36;
    } else if (act === 'victory') {
      extraY = -Math.abs(Math.sin(this.time * 6)) * 12;
    }

    const spriteSize = 276; // Heroic SF2 Ryu/Balrog screen scale!
    const hScale = profile?.traits?.heightScale || 1;
    const wScale = profile?.traits?.widthScale || 1;

    g.save();
    g.translate(sx + lungeX, sy + extraY);
    g.rotate(rot);
    g.scale(facing * drawScaleX * wScale, drawScaleY * hScale);
    g.imageSmoothingEnabled = this.smoothFilter;

    // Fast mobile-safe elemental back aura during Special (avoids slow canvas shadowBlur on phones!)
    if (act === 'special') {
      const auraCol = profile?.power?.color || '#38bdf8';
      g.save();
      g.globalAlpha = 0.34;
      g.fillStyle = auraCol;
      g.beginPath();
      g.ellipse(0, -132, 92, 118, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    g.drawImage(
      sheet,
      cell.c * cellW, cell.r * cellH, cellW, cellH,
      -spriteSize * 0.5, -spriteSize + 14, spriteSize, spriteSize
    );

    // Fast mobile-safe Hit / Freeze / Burn overlays (no slow ctx.filter on mobile browsers!)
    if (fState.hurtTimer > 0.12) {
      g.fillStyle = 'rgba(255, 255, 255, 0.48)';
      g.beginPath();
      g.ellipse(0, -135, 68, 108, 0, 0, Math.PI * 2);
      g.fill();
    } else if (fState.burnTimer > 0) {
      g.fillStyle = 'rgba(249, 115, 22, 0.28)';
      g.beginPath();
      g.ellipse(0, -135, 72, 110, 0, 0, Math.PI * 2);
      g.fill();
    }

    // Guard flash ring when blocking
    if (act === 'block') {
      g.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(46, -135, 54, -Math.PI * 0.45, Math.PI * 0.45);
      g.stroke();
    }

    // Ice crystal overlay if frozen
    if (fState.frozenTimer > 0) {
      g.fillStyle = 'rgba(103, 232, 249, 0.28)';
      g.strokeStyle = '#cffafe';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(-64, -10); g.lineTo(-76, -145); g.lineTo(-18, -238);
      g.lineTo(54, -222); g.lineTo(72, -120); g.lineTo(58, -10);
      g.closePath();
      g.fill();
      g.stroke();
    }

    g.restore();
  }

  drawProjectiles(g, projectiles) {
    for (const pr of projectiles || []) {
      const sx = this.worldToScreenX(pr.x);
      const sy = this.worldToScreenY(pr.y);
      const dir = pr.vx >= 0 ? 1 : -1;
      const col = '#' + (pr.colorHex >>> 0).toString(16).padStart(6, '0');

      g.save();
      // Classic Hadouken energy wave trail
      const trailGrad = g.createLinearGradient(sx - dir * 125, sy, sx + dir * 24, sy);
      trailGrad.addColorStop(0, 'rgba(255,255,255,0)');
      trailGrad.addColorStop(0.65, col);
      trailGrad.addColorStop(1, '#ffffff');
      g.fillStyle = trailGrad;
      g.beginPath();
      g.ellipse(sx - dir * 42, sy, 82, 28, 0, 0, Math.PI * 2);
      g.fill();

      // Glowing outer aura (fast radial circles instead of slow shadowBlur on mobile)
      g.globalAlpha = 0.35;
      g.fillStyle = col;
      g.beginPath();
      g.arc(sx + dir * 10, sy, 46, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.fillStyle = col;
      g.beginPath();
      g.arc(sx + dir * 10, sy, 30, 0, Math.PI * 2);
      g.fill();

      // White hot core
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(sx + dir * 12, sy, 18, 0, Math.PI * 2);
      g.fill();

      // Electric crackle arcs
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(sx - dir * 90, sy);
      for (let i = 1; i <= 5; i++) {
        g.lineTo(sx - dir * (90 - i * 20), sy + (Math.random() - 0.5) * 42);
      }
      g.stroke();
      g.restore();
    }
  }

  drawVfx(g, dt) {
    // Afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) { this.afterimages.splice(i, 1); continue; }
      const cw = a.sheet.width / 3;
      const ch = a.sheet.height / 2;
      g.save();
      g.globalAlpha = (a.life / a.maxLife) * 0.45;
      g.translate(a.x, a.y);
      g.scale(a.facing, 1);
      g.drawImage(a.sheet, a.cell.c * cw, a.cell.r * ch, cw, ch, -138, -262, 276, 276);
      g.restore();
    }

    // Ground wave spikes
    for (let i = this.spikes.length - 1; i >= 0; i--) {
      const sp = this.spikes[i];
      sp.life -= dt;
      if (sp.life <= 0) { this.spikes.splice(i, 1); continue; }
      const sx = this.worldToScreenX(sp.wx);
      const t = 1 - sp.life / sp.maxLife;
      const h = sp.maxH * Math.min(1, t * 4.5);
      g.save();
      g.globalAlpha = Math.min(1, sp.life * 2.5);
      const grad = g.createLinearGradient(sx, GROUND_Y - h, sx, GROUND_Y);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, sp.color);
      grad.addColorStop(1, '#0f172a');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(sx - 28, GROUND_Y + 6);
      g.lineTo(sx, GROUND_Y - h);
      g.lineTo(sx + 28, GROUND_Y + 6);
      g.closePath();
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    }

    // Nova rings
    for (let i = this.novas.length - 1; i >= 0; i--) {
      const n = this.novas[i];
      n.life -= dt;
      if (n.life <= 0) { this.novas.splice(i, 1); continue; }
      const p = 1 - n.life / n.maxLife;
      const r = n.radius + (n.maxRadius - n.radius) * p;
      g.save();
      g.globalAlpha = 1 - p;
      g.strokeStyle = n.color;
      g.lineWidth = 14 * (1 - p) + 3;
      g.beginPath();
      g.arc(n.x, n.y, r, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }

    // SF2 Impact Stars & Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
      const alpha = Math.max(0, s.life / s.maxLife);

      if (s.type === 'star') {
        const grow = 1 + (1 - alpha) * 0.8;
        const rOut = s.radius * grow;
        const rIn = rOut * 0.32;
        g.save();
        g.translate(s.x, s.y);
        g.rotate(s.rot);
        g.globalAlpha = alpha;
        g.fillStyle = s.color;
        g.beginPath();
        for (let k = 0; k < 16; k++) {
          const r = k % 2 === 0 ? rOut : rIn;
          const a = (k * Math.PI) / 8;
          if (k === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath();
        g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(0, 0, rIn * 0.85, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 420 * dt;
        g.save();
        g.globalAlpha = alpha;
        g.fillStyle = s.color;
        g.fillRect(s.x - s.size * 0.5, s.y - s.size * 0.5, s.size, s.size);
        g.restore();
      }
    }
  }

  render(dt, matchState) {
    this.time += dt;
    const g = this.ctx;

    // Smooth camera tracking between both fighters
    if (matchState.p1 && matchState.p2) {
      const midX = (matchState.p1.x + matchState.p2.x) * 0.5;
      this.cameraX += (midX - this.cameraX) * 0.14;
    }

    this.shake = Math.max(0, this.shake - dt * 52);
    this.flash = Math.max(0, this.flash - dt * 1.6);

    const ox = (Math.random() - 0.5) * this.shake;
    const oy = (Math.random() - 0.5) * this.shake;

    g.save();
    g.clearRect(0, 0, LOGIC_W, LOGIC_H);
    g.translate(ox, oy);

    // Subtle K.O. dramatic zoom-in
    if (matchState.koSlowMo) {
      g.translate(LOGIC_W * 0.5, LOGIC_H * 0.54);
      g.scale(1.12, 1.12);
      g.translate(-LOGIC_W * 0.5, -LOGIC_H * 0.54);
    }

    this.drawStage(g);

    // Draw attacking fighter on top
    const p1Atk = ['punch', 'kick', 'special'].includes(matchState.p1?.action);
    if (p1Atk) {
      this.drawFighter(g, matchState.p2, this.sheets.p2, this.profiles.p2);
      this.drawFighter(g, matchState.p1, this.sheets.p1, this.profiles.p1);
    } else {
      this.drawFighter(g, matchState.p1, this.sheets.p1, this.profiles.p1);
      this.drawFighter(g, matchState.p2, this.sheets.p2, this.profiles.p2);
    }

    this.drawProjectiles(g, matchState.projectiles);
    this.drawVfx(g, dt);

    if (this.flash > 0) {
      g.fillStyle = this.flashColor;
      g.globalAlpha = this.flash * 0.4;
      g.fillRect(-30, -30, LOGIC_W + 60, LOGIC_H + 60);
    }

    g.restore();
  }

  resize() {
    // Canvas uses fixed 960x540 arcade aspect ratio scaled cleanly via CSS object-fit
  }
}
