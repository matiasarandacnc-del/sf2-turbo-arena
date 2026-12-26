import * as THREE from '/vendor/three/three.module.min.js';
import { generateArcadeFallbackSpriteSheet } from './spriteProcessor.js';

// Renders a Street Fighter II / III style 2.5D multi-pose sprite fighter inside our 3D arena.
// Sprite sheet layout: 3 columns x 2 rows
//   (0, row 1 top): IDLE     | (1, row 1 top): WALK/GUARD | (2, row 1 top): PUNCH
//   (0, row 0 bot): KICK     | (1, row 0 bot): SPECIAL    | (2, row 0 bot): HURT/KO

const FRAME_MAP = {
  idle: { col: 0, row: 1 },
  walk: { col: 1, row: 1 },
  block: { col: 1, row: 1 },
  punch: { col: 2, row: 1 },
  kick: { col: 0, row: 0 },
  special: { col: 1, row: 0 },
  hurt: { col: 2, row: 0 },
  ko: { col: 2, row: 0 },
  victory: { col: 0, row: 1 }
};

export class FighterSprite25D {
  constructor(profile, facing = 1) {
    this.profile = profile;
    this.facing = facing;
    this.root = new THREE.Group();
    this.spritePivot = new THREE.Group();
    this.root.add(this.spritePivot);

    const powerCol = new THREE.Color(profile.power?.color || '#38bdf8');

    // Main 2.5D sprite billboard plane (anchored at feet y=0)
    this.spriteGeo = new THREE.PlaneGeometry(2.65, 2.65);
    this.spriteMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      alphaTest: 0.12,
      side: THREE.DoubleSide
    });
    this.spriteMesh = new THREE.Mesh(this.spriteGeo, this.spriteMat);
    this.spriteMesh.position.y = 1.24;
    this.spritePivot.add(this.spriteMesh);

    // Classic Street Fighter II dark oval contact shadow on the cobblestones
    this.shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.68, 24),
      new THREE.MeshBasicMaterial({ color: 0x09080c, transparent: true, opacity: 0.58 })
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.scale.set(1.25, 0.55, 1);
    this.shadowMesh.position.y = 0.015;
    this.root.add(this.shadowMesh);

    // Glowing floor aura when Special Power is charged
    this.groundRing = new THREE.Mesh(
      new THREE.RingGeometry(0.54, 0.72, 28),
      new THREE.MeshBasicMaterial({ color: powerCol, side: THREE.DoubleSide, transparent: true, opacity: 0.25 })
    );
    this.groundRing.rotation.x = -Math.PI / 2;
    this.groundRing.position.y = 0.025;
    this.root.add(this.groundRing);

    // Ice freeze crystal cage for freeze status effect
    this.freezeCage = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.18, 0),
      new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x0891b2,
        emissiveIntensity: 0.5,
        roughness: 0.15,
        transparent: true,
        opacity: 0.36
      })
    );
    this.freezeCage.position.y = 1.1;
    this.freezeCage.visible = false;
    this.root.add(this.freezeCage);

    // Subtle guard energy shield when blocking
    this.guardShield = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.72, 20),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    this.guardShield.position.set(0.55, 1.25, 0.15);
    this.spritePivot.add(this.guardShield);

    this.texture = null;
    this.loadSpriteTexture(profile);
  }

  async loadSpriteTexture(profile) {
    let src = profile.spriteSheetDataUrl || profile.spriteSheetUrl;
    if (!src) {
      src = await generateArcadeFallbackSpriteSheet(profile);
    }

    const loader = new THREE.TextureLoader();
    loader.load(src, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = profile.spriteSource === 'gemini' ? THREE.LinearFilter : THREE.NearestFilter;
      tex.repeat.set(1 / 3, 1 / 2);
      this.texture = tex;
      this.spriteMat.map = tex;
      this.spriteMat.needsUpdate = true;
      this.setFrame('idle', this.facing);
    });
  }

  setFrame(frameKey, facing) {
    if (!this.texture) return;
    const f = FRAME_MAP[frameKey] || FRAME_MAP.idle;
    const cw = 1 / 3;
    const ch = 1 / 2;

    if (facing >= 0) {
      this.texture.repeat.set(cw, ch);
      this.texture.offset.set(f.col * cw, f.row * ch);
    } else {
      // Mirror sprite horizontally to face LEFT
      this.texture.repeat.set(-cw, ch);
      this.texture.offset.set((f.col + 1) * cw, f.row * ch);
    }
  }

  updateVisuals(state, time) {
    this.root.position.set(state.x, 0, 0);
    this.facing = state.facing >= 0 ? 1 : -1;

    // Contact shadow shrinks smoothly as fighter jumps higher
    const jumpScale = Math.max(0.45, 1 - state.y * 0.16);
    this.shadowMesh.scale.set(1.25 * jumpScale, 0.55 * jumpScale, 1);

    // Select sprite frame
    let frameKey = 'idle';
    const act = state.action;
    if (act === 'walk_fwd' || act === 'walk_back') {
      frameKey = Math.floor(time * 9) % 2 === 0 ? 'walk' : 'idle';
    } else if (act === 'jump') {
      frameKey = 'kick';
    } else if (FRAME_MAP[act]) {
      frameKey = act;
    }
    this.setFrame(frameKey, this.facing);

    // Dynamic SF2 arcade squash, stretch, lunge & K.O. tumble!
    let sx = 1;
    let sy = 1;
    let rotZ = 0;
    let offX = 0;
    let offY = state.y;

    if (act === 'idle') {
      const breathe = Math.sin(time * 7.5);
      sy = 1 + breathe * 0.024;
      sx = 1 - breathe * 0.014;
    } else if (act === 'walk_fwd' || act === 'walk_back') {
      offY += Math.abs(Math.sin(time * 14)) * 0.08;
    } else if (act === 'punch' || act === 'kick') {
      const ext = Math.sin(Math.min(1, state.actionProgress || 0) * Math.PI);
      offX = this.facing * ext * 0.28;
      sx = 1 + ext * 0.08;
    } else if (act === 'special') {
      const ext = Math.sin(Math.min(1, state.actionProgress || 0) * Math.PI);
      offX = this.facing * ext * 0.34;
      sx = 1 + ext * 0.1;
      sy = 1 + ext * 0.06;
    } else if (act === 'hurt') {
      offX = Math.sin(time * 55) * 0.11;
      rotZ = this.facing * 0.14;
    } else if (act === 'ko') {
      const fall = Math.min(1, state.actionProgress || 0);
      rotZ = this.facing * fall * Math.PI * 0.48;
      offY = Math.max(0, state.y) - fall * 0.45;
    } else if (act === 'victory') {
      offY += Math.abs(Math.sin(time * 6)) * 0.14;
    }

    this.spritePivot.position.set(offX, offY, 0);
    this.spritePivot.scale.set(sx, sy, 1);
    this.spritePivot.rotation.z = rotZ;

    // Guard shield indicator
    this.guardShield.position.x = this.facing * 0.62;
    this.guardShield.material.opacity = act === 'block' ? 0.65 : 0;

    // Hit flash / burn tint / special glow tint
    if (state.hurtTimer > 0.14) {
      this.spriteMat.color.setHex(0xffb4b4);
    } else if (state.frozenTimer > 0) {
      this.spriteMat.color.setHex(0x99f6e4);
    } else if (state.burnTimer > 0) {
      this.spriteMat.color.setHex(0xfdba74);
    } else if (act === 'special') {
      this.spriteMat.color.setHex(0xe0f2fe);
    } else {
      this.spriteMat.color.setHex(0xffffff);
    }

    // Freeze cage & power-ready floor ring
    this.freezeCage.visible = (state.frozenTimer || 0) > 0;
    this.freezeCage.position.y = state.y + 1.1;
    if (this.freezeCage.visible) this.freezeCage.rotation.y = time * 1.5;

    const charged = (state.power || 0) >= (this.profile.power?.energyCost || 35);
    this.groundRing.material.opacity = charged ? 0.38 + Math.sin(time * 8) * 0.2 : 0.1;
    this.groundRing.scale.setScalar(charged ? 1.08 + Math.sin(time * 6) * 0.08 : 0.88);
  }
}
