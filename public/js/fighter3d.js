import * as THREE from '/vendor/three/three.module.min.js';

function loadDataTexture(dataUrl, isSRGB = true) {
  if (!dataUrl) return null;
  const tex = new THREE.TextureLoader().load(dataUrl);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class Fighter3D {
  constructor(profile, facing = 1) {
    this.profile = profile;
    this.facing = facing;
    this.root = new THREE.Group();
    this.modelPivot = new THREE.Group();
    this.root.add(this.modelPivot);

    this.parts = {};
    this.materials = {};
    this.buildBody(profile);
    this.applyFacing(facing);
  }

  buildBody(profile) {
    const colors = profile.colors || {};
    const skinCol = new THREE.Color(colors.skin || '#d9a477');
    const hairCol = new THREE.Color(colors.hair || '#1c1917');
    const topCol = new THREE.Color(colors.top || '#1e293b');
    const accentCol = new THREE.Color(colors.accent || '#38bdf8');
    const pantsCol = new THREE.Color(colors.pants || '#1d4ed8');
    const shoesCol = new THREE.Color(colors.shoes || '#f8fafc');
    const powerCol = new THREE.Color(profile.power?.color || '#38bdf8');

    const physique = profile.physique || 'atletico';
    const wScale = physique === 'fuerte' ? 1.18 : physique === 'agil' ? 0.9 : 1.04;
    const hScale = physique === 'fuerte' ? 1.04 : physique === 'agil' ? 0.98 : 1.0;

    // Materials (PBR Street Fighter 6 stylized sheen)
    const skinMat = new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.48, metalness: 0.04 });
    const hairMat = new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.55, metalness: 0.1 });
    const topTex = loadDataTexture(profile.torsoTexture);
    const topMat = new THREE.MeshStandardMaterial({
      color: topTex ? 0xffffff : topCol,
      map: topTex || null,
      roughness: 0.62,
      metalness: 0.08
    });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: topCol, roughness: 0.62, metalness: 0.08 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentCol,
      roughness: 0.35,
      metalness: 0.3,
      emissive: accentCol,
      emissiveIntensity: 0.18
    });
    const pantsMat = new THREE.MeshStandardMaterial({ color: pantsCol, roughness: 0.72, metalness: 0.05 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: shoesCol, roughness: 0.42, metalness: 0.12 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.2 });

    const faceTex = loadDataTexture(profile.faceTexture);
    const headMat = new THREE.MeshStandardMaterial({
      color: faceTex ? 0xffffff : skinCol,
      map: faceTex || null,
      roughness: 0.45,
      metalness: 0.03
    });

    this.materials = { skinMat, topMat, sleeveMat, accentMat, pantsMat, shoeMat, headMat };

    const cast = (mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    // Hips root (center of gravity at y=0.98)
    const hips = new THREE.Group();
    hips.position.y = 0.98 * hScale;
    this.modelPivot.add(hips);
    this.parts.hips = hips;

    const pelvis = cast(new THREE.Mesh(new THREE.BoxGeometry(0.44 * wScale, 0.22, 0.26), pantsMat));
    hips.add(pelvis);

    // Belt accent
    const belt = cast(new THREE.Mesh(new THREE.BoxGeometry(0.46 * wScale, 0.055, 0.28), accentMat));
    belt.position.y = 0.09;
    hips.add(belt);

    // Torso pivot
    const torso = new THREE.Group();
    torso.position.y = 0.12;
    hips.add(torso);
    this.parts.torso = torso;

    const chest = cast(new THREE.Mesh(new THREE.BoxGeometry(0.54 * wScale, 0.56 * hScale, 0.31), topMat));
    chest.position.y = 0.29 * hScale;
    torso.add(chest);

    // Heroic athletic shoulder pads / collar
    const collar = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.16 * wScale, 0.22 * wScale, 0.11, 14), sleeveMat));
    collar.position.y = 0.58 * hScale;
    torso.add(collar);

    const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.14, 12), skinMat));
    neck.position.y = 0.66 * hScale;
    torso.add(neck);

    // Head pivot
    const headGroup = new THREE.Group();
    headGroup.position.y = 0.81 * hScale;
    torso.add(headGroup);
    this.parts.head = headGroup;

    // Sphere rotated so u=0.5 faces +X (towards opponent!)
    const headGeo = new THREE.SphereGeometry(0.185, 24, 18);
    const headMesh = cast(new THREE.Mesh(headGeo, headMat));
    headMesh.scale.set(0.95, 1.08, 0.92);
    headMesh.rotation.y = Math.PI * 0.5;
    headGroup.add(headMesh);

    // Hair volume cap on top/back so silhouette looks stylish in 3D
    const hairCap = cast(new THREE.Mesh(
      new THREE.SphereGeometry(0.193, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat
    ));
    hairCap.position.y = 0.025;
    hairCap.rotation.z = 0.18;
    headGroup.add(hairCap);

    // Subtle fighting headband accent
    const headband = cast(new THREE.Mesh(new THREE.TorusGeometry(0.176, 0.018, 8, 24), accentMat));
    headband.rotation.x = Math.PI / 2;
    headband.position.y = 0.065;
    headGroup.add(headband);

    // Helper for arms (side: +1 front/right, -1 back/left in local Z)
    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0, 0.5 * hScale, side * 0.32 * wScale);
      torso.add(shoulder);

      const deltoid = cast(new THREE.Mesh(new THREE.SphereGeometry(0.11 * wScale, 12, 10), sleeveMat));
      shoulder.add(deltoid);

      const upperArm = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.078 * wScale, 0.24, 6, 10), sleeveMat));
      upperArm.position.y = -0.17;
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.y = -0.34;
      shoulder.add(elbow);

      const forearm = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.066 * wScale, 0.22, 6, 10), skinMat));
      forearm.position.y = -0.15;
      elbow.add(forearm);

      const fist = cast(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.11), gloveMat));
      fist.position.y = -0.31;
      elbow.add(fist);

      const wrap = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.072 * wScale, 0.072 * wScale, 0.07, 10), accentMat));
      wrap.position.y = -0.23;
      elbow.add(wrap);

      // Elemental energy aura sphere on fist (hidden unless attacking)
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(0.19, 12, 10),
        new THREE.MeshBasicMaterial({ color: powerCol, transparent: true, opacity: 0 })
      );
      aura.position.y = -0.31;
      elbow.add(aura);

      return { shoulder, elbow, fist, aura };
    };

    this.parts.frontArm = buildArm(1);
    this.parts.backArm = buildArm(-1);

    // Helper for legs
    const buildLeg = (side) => {
      const hipJoint = new THREE.Group();
      hipJoint.position.set(0, -0.06, side * 0.14 * wScale);
      hips.add(hipJoint);

      const thigh = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.105 * wScale, 0.34 * hScale, 6, 12), pantsMat));
      thigh.position.y = -0.22 * hScale;
      hipJoint.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.44 * hScale;
      hipJoint.add(knee);

      const shin = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.085 * wScale, 0.34 * hScale, 6, 12), pantsMat));
      shin.position.y = -0.22 * hScale;
      knee.add(shin);

      const foot = new THREE.Group();
      foot.position.y = -0.44 * hScale;
      knee.add(foot);

      const sneaker = cast(new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.11, 0.14), shoeMat));
      sneaker.position.set(0.06, -0.02, 0);
      foot.add(sneaker);

      const sole = cast(new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.035, 0.145), soleMat));
      sole.position.set(0.06, -0.075, 0);
      foot.add(sole);

      const kickAura = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 12, 10),
        new THREE.MeshBasicMaterial({ color: powerCol, transparent: true, opacity: 0 })
      );
      kickAura.position.set(0.1, -0.02, 0);
      foot.add(kickAura);

      return { hip: hipJoint, knee, foot, kickAura };
    };

    this.parts.frontLeg = buildLeg(1);
    this.parts.backLeg = buildLeg(-1);

    // Status visual: ice crystal block for freeze effect
    this.freezeCage = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.12, 0),
      new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x0891b2,
        emissiveIntensity: 0.45,
        roughness: 0.12,
        metalness: 0.2,
        transparent: true,
        opacity: 0.36
      })
    );
    this.freezeCage.position.y = 1.02;
    this.freezeCage.visible = false;
    this.root.add(this.freezeCage);

    // Status visual: personal power aura ring under feet
    this.groundRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 28),
      new THREE.MeshBasicMaterial({
        color: powerCol,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35
      })
    );
    this.groundRing.rotation.x = -Math.PI / 2;
    this.groundRing.position.y = 0.025;
    this.root.add(this.groundRing);
  }

  applyFacing(facing) {
    this.facing = facing >= 0 ? 1 : -1;
    // Slight 3/4 heroic SF6 angle toward camera so chest & face read dramatically!
    this.modelPivot.rotation.y = this.facing === 1 ? -0.32 : Math.PI + 0.32;
  }

  updateVisuals(state, time) {
    this.root.position.set(state.x, state.y, 0);
    this.applyFacing(state.facing);

    const p = this.parts;
    const lerp = (cur, target, s = 0.28) => cur + (target - cur) * s;

    // Reset default target pose (heroic fighting guard stance)
    let hipsY = 0.98 + Math.sin(time * 7.5) * 0.032;
    let torsoRotZ = -0.1;
    let torsoRotY = 0.18;
    let fArmS = 1.05, fArmE = 1.25;
    let bArmS = 0.85, bArmE = 1.45;
    let fLegH = 0.38, fLegK = -0.52;
    let bLegH = -0.42, bLegK = -0.35;
    let modelRotZ = 0;
    let auraIntensity = 0;
    let kickAuraIntensity = 0;

    const act = state.action;
    const prog = state.actionProgress || 0;

    if (act === 'walk_fwd' || act === 'walk_back') {
      const dir = act === 'walk_fwd' ? 1 : -1;
      const cyc = Math.sin(time * 14 * dir);
      fLegH = cyc * 0.65;
      bLegH = -cyc * 0.65;
      fLegK = -Math.abs(cyc) * 0.45 - 0.15;
      bLegK = -Math.abs(-cyc) * 0.45 - 0.15;
      hipsY = 0.98 + Math.abs(Math.cos(time * 14)) * 0.05;
      torsoRotZ = act === 'walk_fwd' ? -0.18 : 0.06;
    } else if (act === 'jump') {
      fLegH = 0.95; fLegK = -1.25;
      bLegH = -0.25; bLegK = -0.9;
      fArmS = 1.4; bArmS = 1.1;
    } else if (act === 'block') {
      hipsY = 0.86;
      torsoRotZ = 0.12;
      fArmS = 1.55; fArmE = 1.65;
      bArmS = 1.45; bArmE = 1.6;
      fLegH = 0.55; fLegK = -0.82;
      bLegH = -0.52; bLegK = -0.68;
    } else if (act === 'punch') {
      const ext = Math.sin(Math.min(1, prog) * Math.PI);
      torsoRotZ = -0.26 * ext;
      torsoRotY = -0.45 * ext;
      fArmS = 1.55 * ext + 0.5 * (1 - ext);
      fArmE = 0.12 * ext + 1.2 * (1 - ext);
      bArmS = 0.4; bArmE = 1.5;
      auraIntensity = ext * 0.55;
    } else if (act === 'kick') {
      const ext = Math.sin(Math.min(1, prog) * Math.PI);
      torsoRotZ = 0.34 * ext;
      torsoRotY = -0.5 * ext;
      fLegH = 1.68 * ext + 0.2 * (1 - ext);
      fLegK = -0.05 * ext - 0.5 * (1 - ext);
      bLegH = -0.15; bLegK = -0.12;
      fArmS = 0.3; bArmS = 1.2;
      kickAuraIntensity = ext * 0.72;
    } else if (act === 'special') {
      const arch = this.profile.power?.archetype || 'projectile';
      const ext = Math.sin(Math.min(1, prog) * Math.PI);
      if (arch === 'dash') {
        // Dramatic flying kick like Street Fighter 6 / Patada Fénix!
        torsoRotZ = 0.52;
        fLegH = 1.78; fLegK = -0.05;
        bLegH = -0.6; bLegK = -1.35;
        fArmS = -0.5; bArmS = 1.4;
        kickAuraIntensity = 0.92;
      } else if (arch === 'ground_wave') {
        hipsY = 0.72;
        torsoRotZ = -0.45;
        fArmS = 0.25; fArmE = 0.2;
        bArmS = 0.25; bArmE = 0.2;
        auraIntensity = 0.9;
      } else if (arch === 'nova') {
        hipsY = 1.08;
        torsoRotZ = 0.18;
        fArmS = 2.2; fArmE = 0.2;
        bArmS = -0.9; bArmE = 0.2;
        auraIntensity = 0.95;
      } else {
        // Hadouken / Rayo Tormenta double-palm thrust!
        hipsY = 0.88;
        torsoRotZ = -0.32;
        torsoRotY = 0;
        fArmS = 1.58; fArmE = 0.12;
        bArmS = 1.52; bArmE = 0.18;
        fLegH = 0.65; fLegK = -0.82;
        bLegH = -0.68; bLegK = -0.45;
        auraIntensity = 0.95 * Math.max(0.35, ext);
      }
    } else if (act === 'hurt') {
      torsoRotZ = 0.42;
      fArmS = 0.4; fArmE = 0.5;
      bArmS = 0.2; bArmE = 0.4;
      hipsY = 0.94;
    } else if (act === 'ko') {
      // Dramatic SF6 airborne tumble -> flat on cobblestones
      const fall = Math.min(1, prog);
      modelRotZ = fall * Math.PI * 0.52;
      hipsY = Math.max(0.28, 0.98 * (1 - fall * 0.72));
      fArmS = 2.1; bArmS = 1.8;
      fLegH = 0.4; bLegH = -0.3;
    } else if (act === 'victory') {
      hipsY = 1.02 + Math.sin(time * 5) * 0.03;
      fArmS = 2.65; fArmE = 0.35;
      bArmS = 0.6; bArmE = 1.3;
      auraIntensity = 0.45;
    }

    const s = act === 'ko' ? 0.18 : 0.32;
    p.hips.position.y = lerp(p.hips.position.y, hipsY, s);
    this.modelPivot.rotation.z = lerp(this.modelPivot.rotation.z, modelRotZ, s);
    p.torso.rotation.z = lerp(p.torso.rotation.z, torsoRotZ, s);
    p.torso.rotation.y = lerp(p.torso.rotation.y, torsoRotY, s);

    p.frontArm.shoulder.rotation.z = lerp(p.frontArm.shoulder.rotation.z, fArmS, s);
    p.frontArm.elbow.rotation.z = lerp(p.frontArm.elbow.rotation.z, fArmE, s);
    p.backArm.shoulder.rotation.z = lerp(p.backArm.shoulder.rotation.z, bArmS, s);
    p.backArm.elbow.rotation.z = lerp(p.backArm.elbow.rotation.z, bArmE, s);

    p.frontLeg.hip.rotation.z = lerp(p.frontLeg.hip.rotation.z, fLegH, s);
    p.frontLeg.knee.rotation.z = lerp(p.frontLeg.knee.rotation.z, fLegK, s);
    p.backLeg.hip.rotation.z = lerp(p.backLeg.hip.rotation.z, bLegH, s);
    p.backLeg.knee.rotation.z = lerp(p.backLeg.knee.rotation.z, bLegK, s);

    // Energy glow on fists & kicks
    p.frontArm.aura.material.opacity = auraIntensity;
    p.backArm.aura.material.opacity = auraIntensity * 0.85;
    p.frontLeg.kickAura.material.opacity = kickAuraIntensity;

    // Status overlays
    this.freezeCage.visible = (state.frozenTimer || 0) > 0;
    if (this.freezeCage.visible) {
      this.freezeCage.rotation.y = time * 1.4;
    }

    // Hurt emissive flash
    const hurtFlash = state.hurtTimer > 0.16 ? 0.55 : (state.burnTimer > 0 ? 0.25 : 0);
    this.materials.topMat.emissive.setHex(state.burnTimer > 0 && state.hurtTimer <= 0.16 ? 0xf97316 : 0xffffff);
    this.materials.topMat.emissiveIntensity = hurtFlash;

    // Ground aura pulses when super is charged
    const charged = (state.power || 0) >= (this.profile.power?.energyCost || 35);
    this.groundRing.material.opacity = charged ? 0.35 + Math.sin(time * 8) * 0.2 : 0.12;
    this.groundRing.scale.setScalar(charged ? 1.05 + Math.sin(time * 6) * 0.08 : 0.85);
  }
}
