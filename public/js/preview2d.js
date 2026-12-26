// Lightweight 2D Street Fighter II Turbo Fighter Previewer for the Character Creator
import { processGeminiSpriteSheet, generateArcadeFallbackSpriteSheet } from './spriteProcessor.js';

const FRAME_CELL = {
  idle: { c: 0, r: 0 },
  walk: { c: 1, r: 0 },
  punch: { c: 2, r: 0 },
  kick: { c: 0, r: 1 },
  special: { c: 1, r: 1 },
  hurt: { c: 2, r: 1 }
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

export class CharacterPreview2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.canvas.width = 420;
    this.canvas.height = 340;

    this.sheetImg = null;
    this.masterImg = null;
    this.stageImg = null;
    this.profile = null;
    this.currentAction = 'idle';
    this.actionTimer = 0;
    this.time = 0;
    this.running = true;

    loadImg('/assets/stage_lasvegas.jpg').then((img) => { this.stageImg = img; }).catch(() => {});
    this.animate();
  }

  async updateFighter(profile) {
    this.profile = profile;
    this.masterImg = null;

    // If user generated Step 1 Master Sprite (single pose) before Step 2 sheet, show it crisply!
    if (profile.masterSpriteDataUrl && !profile.spriteSheetDataUrl && profile.spriteSource === 'gemini_master') {
      try {
        this.masterImg = await loadImg(profile.masterSpriteDataUrl);
        this.sheetImg = null;
        return;
      } catch {}
    }

    let src = profile.spriteSheetDataUrl || profile.spriteSheetUrl;
    if (src) {
      try {
        if (src.includes('_raw.')) {
          const processed = await processGeminiSpriteSheet(src, false);
          this.sheetImg = await loadImg(processed.dataUrl);
        } else {
          this.sheetImg = await loadImg(src);
        }
        return;
      } catch {}
    }

    const fallback = await generateArcadeFallbackSpriteSheet(profile);
    this.sheetImg = await loadImg(fallback);
  }

  triggerPose(action) {
    this.currentAction = action;
    this.actionTimer = action === 'idle' ? 0 : 1.05;
  }

  resize() {}

  animate() {
    if (!this.running) return;
    requestAnimationFrame(() => this.animate());
    const dt = 0.016;
    this.time += dt;

    if (this.actionTimer > 0) {
      this.actionTimer -= dt;
      if (this.actionTimer <= 0) this.currentAction = 'idle';
    }

    const g = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.clearRect(0, 0, W, H);

    // Stage preview backdrop
    if (this.stageImg) {
      g.save();
      g.globalAlpha = 0.58;
      g.drawImage(this.stageImg, -100, 0, W + 200, H);
      g.restore();
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, 'rgba(10, 8, 24, 0.38)');
      grad.addColorStop(1, 'rgba(10, 8, 24, 0.65)');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    }

    // Classic arcade floor shadow + power glow
    const powerColor = this.profile?.power?.color || '#38bdf8';
    g.fillStyle = 'rgba(0,0,0,0.58)';
    g.beginPath();
    g.ellipse(W * 0.5, H - 30, 78, 16, 0, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = powerColor;
    g.globalAlpha = 0.55 + Math.sin(this.time * 6) * 0.2;
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(W * 0.5, H - 30, 88, 20, 0, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;

    const breathe = Math.sin(this.time * 7.5);
    const sy = 1 + breathe * 0.022;
    const sx = 1 - breathe * 0.012;

    if (this.masterImg) {
      g.save();
      g.translate(W * 0.5, H - 32);
      g.scale(sx, sy);
      g.drawImage(this.masterImg, -135, -268, 270, 270);
      g.restore();
      return;
    }

    if (this.sheetImg) {
      const cell = FRAME_CELL[this.currentAction] || FRAME_CELL.idle;
      const cw = this.sheetImg.width / 3;
      const ch = this.sheetImg.height / 2;
      const lunge = (this.currentAction === 'punch' || this.currentAction === 'kick' || this.currentAction === 'special') ? 16 : 0;

      const hScale = this.profile?.traits?.heightScale || 1;
      const wScale = this.profile?.traits?.widthScale || 1;
      g.save();
      g.translate(W * 0.5 + lunge, H - 32);
      g.scale(sx * wScale, sy * hScale);
      if (this.currentAction === 'special') {
        g.shadowColor = powerColor;
        g.shadowBlur = 22;
      }
      g.drawImage(
        this.sheetImg,
        cell.c * cw, cell.r * ch, cw, ch,
        -136, -264, 272, 272
      );
      g.restore();
    }
  }
}
