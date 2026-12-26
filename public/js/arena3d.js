import * as THREE from '/vendor/three/three.module.min.js';
import { Fighter3D } from './fighter3d.js';
import { FighterSprite25D } from './fighterSprite25d.js';

function createCobblestoneTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#3b332e';
  g.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 16; row++) {
    const offset = (row % 2) * 20;
    for (let col = -1; col < 14; col++) {
      const shade = 68 + Math.floor(Math.random() * 44);
      const warm = Math.floor(Math.random() * 18);
      g.fillStyle = `rgb(${shade + warm}, ${shade + Math.floor(warm * 0.5)}, ${shade - 8})`;
      g.beginPath();
      g.roundRect(col * 40 + offset + 3, row * 32 + 3, 34, 26, 5);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrickTexture(baseHex = '#6b4738') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#352620';
  g.fillRect(0, 0, 256, 256);

  const col = new THREE.Color(baseHex);
  for (let row = 0; row < 12; row++) {
    const off = (row % 2) * 22;
    for (let k = -1; k < 7; k++) {
      const v = 0.85 + Math.random() * 0.3;
      const r = Math.min(255, Math.round(col.r * 255 * v));
      const gr = Math.min(255, Math.round(col.g * 255 * v));
      const b = Math.min(255, Math.round(col.b * 255 * v));
      g.fillStyle = `rgb(${r},${gr},${b})`;
      g.fillRect(k * 44 + off + 2, row * 21 + 2, 40, 17);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Arena3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2d1f2d);
    this.scene.fog = new THREE.FogExp2(0xd89d6a, 0.022);

    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 90);
    this.camera.position.set(0, 2.55, 8.6);

    this.fighters = { p1: null, p2: null };
    this.crowd = [];
    this.pennants = [];
    this.dustPoints = null;
    this.particles = [];
    this.vfxMeshes = [];
    this.projectileMeshes = new Map();
    this.shake = 0;
    this.cameraTarget = new THREE.Vector3(0, 1.35, 0);
    this.time = 0;

    this.buildLighting();
    this.buildStage();
    this.resize();
  }

  buildLighting() {
    // Warm golden-hour hemisphere light (SF6 market alley vibe)
    const hemi = new THREE.HemisphereLight(0xffdfb0, 0x3b2a4a, 0.92);
    this.scene.add(hemi);

    // Dramatic late-afternoon sun streaming down the alley
    const sun = new THREE.DirectionalLight(0xffc987, 2.3);
    sun.position.set(-6, 11, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 32;
    sun.shadow.camera.left = -10;
    sun.shadow.camera.right = 10;
    sun.shadow.camera.top = 7;
    sun.shadow.camera.bottom = -4;
    sun.shadow.bias = -0.001;
    this.scene.add(sun);

    // Cool urban cyan/magenta street rim lights
    const rimLeft = new THREE.PointLight(0x38bdf8, 4.5, 14);
    rimLeft.position.set(-6.5, 3.2, -1.5);
    this.scene.add(rimLeft);

    const rimRight = new THREE.PointLight(0xf97316, 4.5, 14);
    rimRight.position.set(6.5, 3.2, -1.5);
    this.scene.add(rimRight);

    // Dynamic impact flash light
    this.flashLight = new THREE.PointLight(0x38bdf8, 0, 12);
    this.flashLight.position.set(0, 1.6, 1.8);
    this.scene.add(this.flashLight);
  }

  buildStage() {
    // Golden-hour sky dome backdrop
    const skyGeo = new THREE.PlaneGeometry(55, 28);
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 32; skyCanvas.height = 256;
    const sg = skyCanvas.getContext('2d');
    const grad = sg.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#3b2645');
    grad.addColorStop(0.42, '#b95c48');
    grad.addColorStop(0.75, '#f6b873');
    grad.addColorStop(1, '#fde6bd');
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 32, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyMesh = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: skyTex, fog: false }));
    skyMesh.position.set(0, 8.5, -24);
    this.scene.add(skyMesh);

    // Cobblestone fighting floor
    const cobbleTex = createCobblestoneTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 18),
      new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.72, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Curb sidewalk in background
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.22, 4.5),
      new THREE.MeshStandardMaterial({ color: 0x574c46, roughness: 0.85 })
    );
    curb.position.set(0, 0.11, -4.6);
    curb.receiveShadow = true;
    this.scene.add(curb);

    // Urban brick buildings framing the market alley
    const brickWarm = createBrickTexture('#7c4d3b');
    const brickTan = createBrickTexture('#8c6a52');
    const brickSlate = createBrickTexture('#584b4d');

    const bSpecs = [
      { x: -9.5, z: -8.5, w: 6.5, h: 10, tex: brickWarm },
      { x: -3.8, z: -10.2, w: 5.2, h: 11.5, tex: brickTan },
      { x: 3.8, z: -10.2, w: 5.2, h: 11, tex: brickSlate },
      { x: 9.5, z: -8.5, w: 6.5, h: 9.8, tex: brickWarm },
      { x: -12.5, z: -3.2, w: 4.5, h: 9, tex: brickTan },
      { x: 12.5, z: -3.2, w: 4.5, h: 9, tex: brickSlate }
    ];

    const winMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.6 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.7 });

    for (const b of bSpecs) {
      const bMesh = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, 4),
        new THREE.MeshStandardMaterial({ map: b.tex, roughness: 0.88 })
      );
      bMesh.position.set(b.x, b.h / 2, b.z);
      bMesh.receiveShadow = true;
      this.scene.add(bMesh);

      // Lit upper windows
      for (let wy = 3.2; wy < b.h - 1.5; wy += 2.2) {
        for (let wx = -b.w * 0.3; wx <= b.w * 0.3; wx += b.w * 0.3) {
          const wMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.25, 0.15), winMat);
          wMesh.position.set(b.x + wx, wy, b.z + 2.02);
          this.scene.add(wMesh);
        }
      }

      // Balcony railings
      const balc = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.7, 0.12, 0.9), frameMat);
      balc.position.set(b.x, 3.8, b.z + 2.4);
      this.scene.add(balc);
    }

    // Market awnings (colorful street stalls)
    const awnings = [
      { x: -6.8, z: -5.4, color: 0x0f766e },
      { x: -2.6, z: -6.2, color: 0xd97706 },
      { x: 2.8, z: -6.2, color: 0xbe123c },
      { x: 6.8, z: -5.4, color: 0x1d4ed8 }
    ];
    for (const a of awnings) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 0.16, 1.8),
        new THREE.MeshStandardMaterial({ color: a.color, roughness: 0.75 })
      );
      mesh.position.set(a.x, 3.05, a.z);
      mesh.rotation.x = 0.28;
      this.scene.add(mesh);

      // Wooden produce crates underneath
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.58, 0.65),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 })
      );
      crate.position.set(a.x, 0.5, a.z + 0.8);
      crate.castShadow = true;
      this.scene.add(crate);

      // Spilled fruit pops of red/orange color
      for (let f = 0; f < 4; f++) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshStandardMaterial({ color: f % 2 === 0 ? 0xdc2626 : 0xf97316, roughness: 0.4 })
        );
        fruit.position.set(a.x - 0.25 + f * 0.17, 0.84, a.z + 0.8 + (f % 2) * 0.12);
        this.scene.add(fruit);
      }
    }

    // Overhead hanging festival pennants strung across the street
    const flagColors = [0xf43f5e, 0xfacc15, 0x38bdf8, 0x22c55e, 0xf97316, 0xa855f7];
    for (let row = 0; row < 2; row++) {
      const zPos = -4.2 - row * 3.0;
      const yBase = 5.4 + row * 0.5;
      for (let i = -7; i <= 7; i++) {
        const flag = new THREE.Mesh(
          new THREE.PlaneGeometry(0.45, 0.58),
          new THREE.MeshStandardMaterial({
            color: flagColors[Math.abs(i + row * 3) % flagColors.length],
            side: THREE.DoubleSide,
            roughness: 0.6
          })
        );
        const sag = (i * i) * 0.018;
        flag.position.set(i * 1.05, yBase - 0.9 + sag, zPos);
        this.scene.add(flag);
        this.pennants.push({ mesh: flag, phase: i * 0.5 + row });
      }
    }

    // Metal crowd barricades
    const railMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.65 });
    for (const bx of [-5.8, -2.8, 2.8, 5.8]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 0.08), railMat);
      bar.position.set(bx, 0.62, -3.25);
      this.scene.add(bar);
    }

    // Animated 3D cheering crowd behind barricades
    const shirtCols = [0xe2e8f0, 0x2563eb, 0xdc2626, 0x16a34a, 0xeab308, 0x9333ea, 0xf97316, 0x0ea5e9];
    const crowdXs = [-6.6, -5.5, -4.4, -3.1, -1.9, 1.9, 3.1, 4.4, 5.5, 6.6];
    crowdXs.forEach((cx, idx) => {
      const person = new THREE.Group();
      const sCol = shirtCols[idx % shirtCols.length];
      const torso = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.65, 0.25),
        new THREE.MeshStandardMaterial({ color: sCol, roughness: 0.75 })
      );
      torso.position.y = 1.08;
      person.add(torso);

      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0xd9a477 : 0x9c6b49, roughness: 0.6 })
      );
      head.position.y = 1.56;
      person.add(head);

      const legs = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.75, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
      );
      legs.position.y = 0.38;
      person.add(legs);

      person.position.set(cx, 0.22, -3.85 - (idx % 2) * 0.45);
      this.scene.add(person);
      this.crowd.push({ group: person, baseY: 0.22, phase: idx * 0.9 });
    });

    // Floating sunlit dust motes in the golden-hour haze
    const dustCount = 90;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 18;
      dustPos[i * 3 + 1] = 0.4 + Math.random() * 5.2;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({ color: 0xfef3c7, size: 0.06, transparent: true, opacity: 0.45 })
    );
    this.scene.add(this.dustPoints);
  }

  setFighters(p1Profile, p2Profile) {
    if (this.fighters.p1) this.scene.remove(this.fighters.p1.root);
    if (this.fighters.p2) this.scene.remove(this.fighters.p2.root);
    this.clearVfx();

    const makeFighter = (prof, facing) =>
      prof.renderMode === '3d' ? new Fighter3D(prof, facing) : new FighterSprite25D(prof, facing);

    this.fighters.p1 = makeFighter(p1Profile, 1);
    this.fighters.p2 = makeFighter(p2Profile, -1);
    this.scene.add(this.fighters.p1.root);
    this.scene.add(this.fighters.p2.root);
  }

  clearVfx() {
    for (const m of this.projectileMeshes.values()) this.scene.remove(m);
    this.projectileMeshes.clear();
    for (const v of this.vfxMeshes) this.scene.remove(v.mesh);
    this.vfxMeshes = [];
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];
  }

  triggerShake(amount = 0.35, colorHex = 0xffffff) {
    this.shake = Math.max(this.shake, amount);
    this.flashLight.color.setHex(colorHex);
    this.flashLight.intensity = 10;
  }

  spawnImpactBurst(x, y, colorHex, count = 18, scale = 1) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
    for (let i = 0; i < count; i++) {
      const geo = i % 3 === 0
        ? new THREE.OctahedronGeometry(0.11 * scale, 0)
        : new THREE.BoxGeometry(0.24 * scale, 0.05 * scale, 0.05 * scale);
      const mesh = new THREE.Mesh(geo, mat.clone());
      mesh.position.set(x, y, (Math.random() - 0.5) * 0.4);
      const angle = Math.random() * Math.PI * 2;
      const spd = (2.8 + Math.random() * 5.2) * scale;
      mesh.rotation.z = angle;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd + 1.2,
        vz: (Math.random() - 0.5) * 2.5,
        life: 0.36 + Math.random() * 0.24,
        maxLife: 0.6
      });
    }

    // Street Fighter 6 neon graffiti splash ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.15 * scale, 0.34 * scale, 18),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    ring.position.set(x, y, 0.35);
    this.scene.add(ring);
    this.vfxMeshes.push({ mesh: ring, life: 0.32, maxLife: 0.32, grow: 5.5 * scale });
  }

  spawnGroundSpike(x, colorHex, height = 1.45) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, height, 6),
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.65,
        roughness: 0.25
      })
    );
    cone.position.set(x, height * 0.42, 0);
    cone.castShadow = true;
    this.scene.add(cone);
    this.vfxMeshes.push({ mesh: cone, life: 0.62, maxLife: 0.62, grow: 0.2 });
    this.spawnImpactBurst(x, 0.3, colorHex, 8, 0.75);
  }

  spawnNovaWave(x, y, colorHex) {
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.14, 12, 28),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 })
    );
    torus.position.set(x, y, 0.1);
    this.scene.add(torus);
    this.vfxMeshes.push({ mesh: torus, life: 0.45, maxLife: 0.45, grow: 7.5 });
    this.spawnImpactBurst(x, y, colorHex, 26, 1.35);
  }

  syncProjectiles(projectiles) {
    const activeIds = new Set();
    for (const pr of projectiles) {
      activeIds.add(pr.id);
      let grp = this.projectileMeshes.get(pr.id);
      if (!grp) {
        grp = new THREE.Group();
        const core = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 14, 12),
          new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(0.46, 14, 12),
          new THREE.MeshBasicMaterial({ color: pr.colorHex, transparent: true, opacity: 0.68 })
        );
        const tail = new THREE.Mesh(
          new THREE.ConeGeometry(0.36, 1.3, 10),
          new THREE.MeshBasicMaterial({ color: pr.colorHex, transparent: true, opacity: 0.55 })
        );
        tail.rotation.z = pr.vx >= 0 ? Math.PI / 2 : -Math.PI / 2;
        tail.position.x = pr.vx >= 0 ? -0.65 : 0.65;
        const light = new THREE.PointLight(pr.colorHex, 6, 7);
        grp.add(core, halo, tail, light);
        this.scene.add(grp);
        this.projectileMeshes.set(pr.id, grp);
      }
      grp.position.set(pr.x, pr.y, 0.05);
      grp.rotation.x += 0.22;
      if (Math.random() < 0.5) {
        this.spawnImpactBurst(pr.x, pr.y, pr.colorHex, 1, 0.45);
      }
    }

    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }
  }

  render(dt, matchState) {
    this.time += dt;

    // Update fighters
    if (this.fighters.p1 && matchState.p1) {
      this.fighters.p1.updateVisuals(matchState.p1, this.time);
    }
    if (this.fighters.p2 && matchState.p2) {
      this.fighters.p2.updateVisuals(matchState.p2, this.time);
    }

    // Sync active projectiles
    this.syncProjectiles(matchState.projectiles || []);

    // Animate crowd cheering (extra excited on hits/KO)
    const excitement = this.shake > 0.05 || matchState.koSlowMo ? 2.6 : 1.0;
    for (const c of this.crowd) {
      c.group.position.y = c.baseY + Math.abs(Math.sin(this.time * 5.2 * excitement + c.phase)) * 0.16 * excitement;
    }

    // Gentle wind on festival pennants
    for (const p of this.pennants) {
      p.mesh.rotation.x = Math.sin(this.time * 2.5 + p.phase) * 0.22;
    }

    // Drift dust motes
    if (this.dustPoints) {
      this.dustPoints.rotation.y = Math.sin(this.time * 0.12) * 0.08;
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.vy -= 9.8 * dt;
      pt.mesh.material.opacity = Math.max(0, pt.life / pt.maxLife);
    }

    // Update growing VFX rings & ground spikes
    for (let i = this.vfxMeshes.length - 1; i >= 0; i--) {
      const v = this.vfxMeshes[i];
      v.life -= dt;
      if (v.life <= 0) {
        this.scene.remove(v.mesh);
        this.vfxMeshes.splice(i, 1);
        continue;
      }
      if (v.grow) {
        v.mesh.scale.addScalar(v.grow * dt);
      }
      if (v.mesh.material) {
        v.mesh.material.opacity = Math.max(0, v.life / v.maxLife);
      }
    }

    // Decay impact flash light & camera shake
    if (this.flashLight.intensity > 0) {
      this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 38);
    }
    this.shake = Math.max(0, this.shake - dt * 1.9);

    // Dynamic Street Fighter 6 2.5D camera tracking both fighters
    if (matchState.p1 && matchState.p2) {
      const midX = (matchState.p1.x + matchState.p2.x) * 0.5;
      const midY = 1.25 + Math.max(matchState.p1.y, matchState.p2.y) * 0.35;
      const dist = Math.abs(matchState.p1.x - matchState.p2.x);
      const desiredZ = matchState.koSlowMo ? 6.1 : Math.max(6.8, Math.min(10.2, 5.4 + dist * 0.68));

      const sx = (Math.random() - 0.5) * this.shake;
      const sy = (Math.random() - 0.5) * this.shake;

      this.camera.position.x += (midX - this.camera.position.x) * 0.1 + sx;
      this.camera.position.y += (midY + 1.05 - this.camera.position.y) * 0.1 + sy;
      this.camera.position.z += (desiredZ - this.camera.position.z) * 0.08;

      this.cameraTarget.x += (midX - this.cameraTarget.x) * 0.14;
      this.cameraTarget.y += (midY - this.cameraTarget.y) * 0.14;
      this.camera.lookAt(this.cameraTarget);
    }

    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }
}
