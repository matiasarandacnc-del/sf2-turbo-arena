import * as THREE from '/vendor/three/three.module.min.js';
import { FighterSprite25D } from './fighterSprite25d.js';
import { Fighter3D } from './fighter3d.js';

// Live animated fighter preview inside the Character Creator screen
// Displays the 2.5D Street Fighter II/III sprite (Gemini AI or Arcade fallback) with live pose testing!
export class CharacterPreview3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    this.camera.position.set(0, 1.45, 4.4);
    this.camera.lookAt(0, 1.15, 0);

    const hemi = new THREE.HemisphereLight(0xffe6c2, 0x261f3d, 1.25);
    const key = new THREE.DirectionalLight(0xffcf96, 2.0);
    key.position.set(2.5, 4.5, 4);
    const rim = new THREE.PointLight(0x38bdf8, 5, 8);
    rim.position.set(-2.2, 2.1, -1.6);
    this.rimLight = rim;
    this.scene.add(hemi, key, rim);

    // Pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.25, 0.14, 32),
      new THREE.MeshStandardMaterial({ color: 0x181b2c, roughness: 0.35, metalness: 0.7 })
    );
    ped.position.y = -0.07;
    this.scene.add(ped);

    this.pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.13, 0.03, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    this.pedRing.rotation.x = Math.PI / 2;
    this.pedRing.position.y = 0.01;
    this.scene.add(this.pedRing);

    this.fighter = null;
    this.currentAction = 'idle';
    this.actionTimer = 0;
    this.running = true;
    this.time = 0;
    this.resize();
    this.animate();
  }

  updateFighter(profile) {
    if (this.fighter) {
      this.scene.remove(this.fighter.root);
    }
    this.fighter = profile.renderMode === '3d'
      ? new Fighter3D(profile, 1)
      : new FighterSprite25D(profile, 1);
    this.scene.add(this.fighter.root);

    const glowHex = profile.power?.glowHex || 0x38bdf8;
    this.rimLight.color.setHex(glowHex);
    this.pedRing.material.color.setHex(glowHex);
  }

  triggerPose(action) {
    this.currentAction = action;
    this.actionTimer = action === 'idle' ? 0 : 1.1;
  }

  resize() {
    const p = this.canvas.parentElement;
    const w = p ? p.clientWidth : 320;
    const h = p ? p.clientHeight : 320;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  animate() {
    if (!this.running) return;
    requestAnimationFrame(() => this.animate());
    const dt = 0.016;
    this.time += dt;

    if (this.actionTimer > 0) {
      this.actionTimer -= dt;
      if (this.actionTimer <= 0) {
        this.currentAction = 'idle';
      }
    }

    if (this.fighter) {
      const prog = this.actionTimer > 0 ? 1 - (this.actionTimer / 1.1) : 0;
      this.fighter.updateVisuals({
        x: 0,
        y: 0,
        facing: 1,
        action: this.currentAction,
        actionProgress: prog,
        power: 100,
        hurtTimer: this.currentAction === 'hurt' ? 0.2 : 0
      }, this.time);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
