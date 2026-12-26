// Authoritative 60 FPS 2.5D fighting game combat engine
// Runs locally in Solo vs CPU, and on Host (P1) during Online 1v1 matches.

const STAGE_LIMIT = 5.9;
const GRAVITY = 22;
const MOVE_SPEED = 4.4;
const JUMP_VEL = 9.4;

function createFighterState(x, facing) {
  return {
    x,
    y: 0,
    vx: 0,
    vy: 0,
    facing,
    hp: 100,
    trailHp: 100,
    drive: 6, // 6 SF6 green drive segments
    power: 45, // 0..100 super meter
    action: 'idle',
    actionTimer: 0,
    actionDuration: 0.01,
    actionProgress: 0,
    attackDidHit: false,
    hurtTimer: 0,
    frozenTimer: 0,
    burnTimer: 0,
    burnTick: 0,
    combo: 0,
    comboTimer: 0,
    roundsWon: 0,
    pendingSpecial: null
  };
}

export class CombatEngine {
  constructor(p1Profile, p2Profile, callbacks = {}) {
    this.profiles = { p1: p1Profile, p2: p2Profile };
    this.cb = callbacks; // onEvent(ev)
    this.nextProjId = 1;
    this.resetMatch();
  }

  resetMatch() {
    this.round = 1;
    this.p1 = createFighterState(-2.4, 1);
    this.p2 = createFighterState(2.4, -1);
    this.projectiles = [];
    this.timer = 99;
    this.timerAccum = 0;
    this.phase = 'intro'; // intro, fight, ko, match_over
    this.phaseTimer = 1.65;
    this.hitStop = 0;
    this.koSlowMo = false;
    this.winner = null;
    this.aiDecisionTimer = 0.25;
    this.aiInput = this.emptyInput();
    this.emit({ type: 'banner', text: `ROUND ${this.round}`, sub: 'PREPÁRATE', color: '#facc15' });
  }

  startNextRound() {
    this.round++;
    const p1Wins = this.p1.roundsWon;
    const p2Wins = this.p2.roundsWon;
    this.p1 = createFighterState(-2.4, 1);
    this.p2 = createFighterState(2.4, -1);
    this.p1.roundsWon = p1Wins;
    this.p2.roundsWon = p2Wins;
    this.projectiles = [];
    this.timer = 99;
    this.timerAccum = 0;
    this.phase = 'intro';
    this.phaseTimer = 1.6;
    this.koSlowMo = false;
    this.emit({ type: 'banner', text: `ROUND ${this.round}`, sub: 'PREPÁRATE', color: '#facc15' });
  }

  emptyInput() {
    return { left: false, right: false, jump: false, block: false, punch: false, kick: false, special: false };
  }

  emit(ev) {
    if (this.cb.onEvent) this.cb.onEvent(ev);
  }

  computeCpuInput(dt) {
    this.aiDecisionTimer -= dt;
    if (this.aiDecisionTimer > 0) return this.aiInput;

    this.aiDecisionTimer = 0.14 + Math.random() * 0.2;
    const inp = this.emptyInput();
    const dx = this.p1.x - this.p2.x;
    const dist = Math.abs(dx);
    const dirToP1 = dx < 0 ? 'left' : 'right';
    const dirAway = dx < 0 ? 'right' : 'left';
    const p2PowerCost = this.profiles.p2.power?.energyCost || 36;

    // React defensively if P1 is attacking nearby or projectile incoming
    const incomingProj = this.projectiles.some((pr) => pr.owner === 'p1' && Math.abs(pr.x - this.p2.x) < 2.6);
    if ((incomingProj || (this.p1.action === 'punch' || this.p1.action === 'kick' || this.p1.action === 'special') && dist < 2.3) && Math.random() < 0.45) {
      if (incomingProj && Math.random() < 0.45) {
        inp.jump = true;
      } else {
        inp.block = true;
      }
      this.aiInput = inp;
      return inp;
    }

    // Fire custom special power if charged
    if (this.p2.power >= p2PowerCost && dist < 6.4 && Math.random() < 0.28) {
      inp.special = true;
      this.aiInput = inp;
      return inp;
    }

    if (dist > 1.7) {
      inp[dirToP1] = true;
      if (Math.random() < 0.1) inp.jump = true;
    } else {
      const r = Math.random();
      if (r < 0.38) inp.punch = true;
      else if (r < 0.7) inp.kick = true;
      else if (r < 0.84) inp.block = true;
      else inp[dirAway] = true;
    }

    this.aiInput = inp;
    return inp;
  }

  step(rawDt, p1Input, p2Input, useCpu = false) {
    const dt = Math.min(0.05, rawDt);

    // Hit-stop micro-freeze for juicy SF6 impact feel
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      return this.getSnapshot();
    }

    const simDt = this.koSlowMo ? dt * 0.34 : dt;

    // Smooth red damage trail on HP bars
    this.p1.trailHp += (this.p1.hp - this.p1.trailHp) * Math.min(1, dt * 6);
    this.p2.trailHp += (this.p2.hp - this.p2.trailHp) * Math.min(1, dt * 6);

    if (this.phase === 'intro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0.55 && this.phaseTimer + dt > 0.55) {
        this.emit({ type: 'banner', text: 'FIGHT!', sub: '', color: '#38bdf8', sfx: 'round' });
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'fight';
        this.emit({ type: 'clear_banner' });
      }
      return this.getSnapshot();
    }

    if (this.phase === 'ko') {
      this.phaseTimer -= dt;
      this.updatePhysics(this.p1, this.emptyInput(), simDt, 'p1', this.p2);
      this.updatePhysics(this.p2, this.emptyInput(), simDt, 'p2', this.p1);
      if (this.phaseTimer <= 0) {
        if (this.p1.roundsWon >= 2 || this.p2.roundsWon >= 2) {
          this.phase = 'match_over';
          this.koSlowMo = false;
          this.winner = this.p1.roundsWon >= 2 ? 'p1' : 'p2';
          const winName = this.profiles[this.winner].name;
          this.emit({
            type: 'match_over',
            winner: this.winner,
            text: `¡${winName} GANA!`,
            sub: `${this.p1.roundsWon} - ${this.p2.roundsWon}`
          });
        } else {
          this.startNextRound();
        }
      }
      return this.getSnapshot();
    }

    if (this.phase === 'match_over') {
      return this.getSnapshot();
    }

    // Active fighting phase
    const in1 = p1Input || this.emptyInput();
    const in2 = useCpu ? this.computeCpuInput(simDt) : (p2Input || this.emptyInput());

    // Round countdown timer
    this.timerAccum += simDt;
    if (this.timerAccum >= 1) {
      this.timerAccum -= 1;
      this.timer = Math.max(0, this.timer - 1);
      if (this.timer === 0) {
        const winnerKey = this.p1.hp >= this.p2.hp ? 'p1' : 'p2';
        this.finishRound(winnerKey, '¡TIEMPO!');
        return this.getSnapshot();
      }
    }

    // Auto-face opponent when idle/moving on ground
    if (this.p1.y <= 0.01 && !['special', 'hurt', 'ko'].includes(this.p1.action)) {
      this.p1.facing = this.p2.x >= this.p1.x ? 1 : -1;
    }
    if (this.p2.y <= 0.01 && !['special', 'hurt', 'ko'].includes(this.p2.action)) {
      this.p2.facing = this.p1.x >= this.p2.x ? 1 : -1;
    }

    this.updateFighter(this.p1, in1, simDt, 'p1', this.p2, this.profiles.p1);
    this.updateFighter(this.p2, in2, simDt, 'p2', this.p1, this.profiles.p2);

    // Prevent fighters overlapping on ground (pushbox)
    const minDist = 0.92;
    const dx = this.p2.x - this.p1.x;
    if (Math.abs(dx) < minDist && Math.abs(this.p1.y - this.p2.y) < 1.1) {
      const push = (minDist - Math.abs(dx)) * 0.5;
      const sign = dx >= 0 ? 1 : -1;
      this.p1.x = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, this.p1.x - sign * push));
      this.p2.x = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, this.p2.x + sign * push));
    }

    // Update projectiles
    this.updateProjectiles(simDt);

    return this.getSnapshot();
  }

  updatePhysics(f, _input, dt) {
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.y > 0) {
      f.vy -= GRAVITY * dt;
    }
    if (f.y <= 0) {
      f.y = 0;
      f.vy = 0;
      f.vx *= 0.78;
    }
    f.x = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, f.x));
    if (f.action === 'ko') {
      f.actionProgress = Math.min(1, f.actionProgress + dt * 1.9);
    }
  }

  updateFighter(f, inp, dt, key, opp, profile) {
    // Passive drive & super meter regeneration
    f.drive = Math.min(6, f.drive + dt * 0.45);
    f.power = Math.min(100, f.power + dt * 3.8);

    // Status timers
    if (f.comboTimer > 0) {
      f.comboTimer -= dt;
      if (f.comboTimer <= 0) f.combo = 0;
    }
    if (f.burnTimer > 0) {
      f.burnTimer -= dt;
      f.burnTick -= dt;
      if (f.burnTick <= 0 && f.hp > 1) {
        f.burnTick = 0.45;
        f.hp = Math.max(1, f.hp - 2);
        this.emit({ type: 'burst', x: f.x, y: f.y + 1.1, colorHex: 0xf97316, count: 6, scale: 0.65 });
      }
    }
    if (f.frozenTimer > 0) {
      f.frozenTimer -= dt;
      f.vx *= 0.85;
      this.updatePhysics(f, inp, dt);
      return;
    }
    if (f.hurtTimer > 0) {
      f.hurtTimer -= dt;
      f.action = 'hurt';
      this.updatePhysics(f, inp, dt);
      if (f.hurtTimer <= 0) f.action = 'idle';
      return;
    }

    // Active attack / special timer
    if (f.actionTimer > 0) {
      f.actionTimer -= dt;
      f.actionProgress = 1 - Math.max(0, f.actionTimer / f.actionDuration);

      // Melee hit frames (peak of swing)
      if ((f.action === 'punch' || f.action === 'kick') && !f.attackDidHit && f.actionProgress >= 0.34 && f.actionProgress <= 0.72) {
        const reach = f.action === 'kick' ? 1.85 : 1.48;
        const dx = (opp.x - f.x) * f.facing;
        const dy = Math.abs(opp.y - f.y);
        if (dx > -0.25 && dx <= reach && dy < 1.2) {
          f.attackDidHit = true;
          const isKick = f.action === 'kick';
          this.applyHit(key, f, opp, {
            damage: isKick ? 11 : 7,
            knockback: isKick ? 2.1 : 1.1,
            heavy: isKick,
            colorHex: isKick ? 0xfacc15 : 0x38bdf8
          });
        }
      }

      // Active special power execution
      if (f.action === 'special' && f.pendingSpecial) {
        this.processSpecial(key, f, opp, profile);
      }

      if (f.actionTimer <= 0) {
        f.action = f.y > 0.01 ? 'jump' : 'idle';
        f.pendingSpecial = null;
      }
      this.updatePhysics(f, inp, dt);
      return;
    }

    // Can initiate new action
    const powerSpec = profile.power;
    const powerCost = powerSpec?.energyCost || 36;

    if (inp.special && f.power >= powerCost) {
      f.power -= powerCost;
      f.action = 'special';
      f.actionDuration = powerSpec.archetype === 'dash' ? 0.62 : 0.52;
      f.actionTimer = f.actionDuration;
      f.actionProgress = 0;
      f.attackDidHit = false;
      f.pendingSpecial = { fired: false, step: 0, spec: powerSpec };
      f.vx = 0;

      this.emit({
        type: 'special_callout',
        owner: key,
        name: powerSpec.name,
        color: powerSpec.color,
        element: powerSpec.element
      });
      this.updatePhysics(f, inp, dt);
      return;
    }

    if (inp.punch) {
      f.action = 'punch';
      f.actionDuration = 0.32;
      f.actionTimer = f.actionDuration;
      f.actionProgress = 0;
      f.attackDidHit = false;
      f.vx = f.facing * 1.1;
      this.emit({ type: 'sfx', sfx: 'whoosh' });
      this.updatePhysics(f, inp, dt);
      return;
    }

    if (inp.kick) {
      f.action = 'kick';
      f.actionDuration = 0.45;
      f.actionTimer = f.actionDuration;
      f.actionProgress = 0;
      f.attackDidHit = false;
      f.vx = f.facing * 1.65;
      this.emit({ type: 'sfx', sfx: 'whoosh' });
      this.updatePhysics(f, inp, dt);
      return;
    }

    if (inp.block && f.y <= 0.01) {
      f.action = 'block';
      f.vx = 0;
      this.updatePhysics(f, inp, dt);
      return;
    }

    // Movement & Jump
    let moveDir = 0;
    if (inp.left) moveDir -= 1;
    if (inp.right) moveDir += 1;

    if (inp.jump && f.y <= 0.01) {
      f.vy = JUMP_VEL;
      f.vx = moveDir * MOVE_SPEED * 1.08;
      f.action = 'jump';
      this.emit({ type: 'sfx', sfx: 'jump' });
    } else if (f.y <= 0.01) {
      f.vx = moveDir * MOVE_SPEED;
      if (moveDir === 0) f.action = 'idle';
      else f.action = moveDir === f.facing ? 'walk_fwd' : 'walk_back';
    } else {
      f.action = 'jump';
    }

    this.updatePhysics(f, inp, dt);
  }

  processSpecial(key, f, opp, _profile) {
    const ps = f.pendingSpecial;
    const spec = ps.spec;
    const prog = f.actionProgress;

    if (spec.archetype === 'projectile') {
      if (!ps.fired && prog >= 0.32) {
        ps.fired = true;
        const speed = 7.4 + (spec.speed - 70) * 0.07;
        this.projectiles.push({
          id: this.nextProjId++,
          owner: key,
          x: f.x + f.facing * 0.85,
          y: f.y + 1.15,
          vx: f.facing * speed,
          colorHex: spec.glowHex,
          spec,
          life: 1.45
        });
        this.emit({ type: 'burst', x: f.x + f.facing * 0.8, y: f.y + 1.15, colorHex: spec.glowHex, count: 14, scale: 0.9 });
      }
    } else if (spec.archetype === 'dash') {
      if (!ps.fired && prog >= 0.14) {
        ps.fired = true;
        f.vx = f.facing * 12.2;
        f.vy = 4.6;
        this.emit({ type: 'burst', x: f.x, y: f.y + 1.0, colorHex: spec.glowHex, count: 14, scale: 1 });
      }
      if (prog > 0.15 && prog < 0.78 && Math.random() < 0.65) {
        this.emit({ type: 'burst', x: f.x - f.facing * 0.3, y: f.y + 0.95, colorHex: spec.glowHex, count: 2, scale: 0.55 });
      }
      if (!f.attackDidHit && prog >= 0.2 && prog <= 0.82) {
        const dist = Math.hypot(opp.x - f.x, (opp.y - f.y) * 0.7);
        if (dist < 1.55) {
          f.attackDidHit = true;
          this.applyHit(key, f, opp, {
            damage: spec.damage,
            knockback: spec.knockback,
            heavy: true,
            colorHex: spec.glowHex,
            effect: spec.effect
          });
          f.vx = -f.facing * 2.2;
        }
      }
    } else if (spec.archetype === 'ground_wave') {
      const targetStep = Math.floor(prog * 5);
      if (targetStep > ps.step && targetStep <= 4) {
        ps.step = targetStep;
        const sx = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, f.x + f.facing * (1.1 + targetStep * 1.15)));
        this.emit({ type: 'ground_spike', x: sx, colorHex: spec.glowHex, height: 1.15 + targetStep * 0.22 });
        if (!f.attackDidHit && Math.abs(opp.x - sx) < 1.05 && opp.y < 1.35) {
          f.attackDidHit = true;
          this.applyHit(key, f, opp, {
            damage: spec.damage,
            knockback: spec.knockback,
            heavy: true,
            colorHex: spec.glowHex,
            effect: spec.effect
          });
        }
      }
    } else if (spec.archetype === 'teleport') {
      if (!ps.fired && prog >= 0.28) {
        ps.fired = true;
        this.emit({ type: 'burst', x: f.x, y: f.y + 1.1, colorHex: spec.glowHex, count: 18, scale: 1.1 });
        // Blink behind opponent!
        const behindX = opp.x - opp.facing * 1.25;
        f.x = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, behindX));
        f.facing = opp.x >= f.x ? 1 : -1;
        this.emit({ type: 'burst', x: f.x, y: f.y + 1.1, colorHex: spec.glowHex, count: 18, scale: 1.1 });
      }
      if (ps.fired && !f.attackDidHit && prog >= 0.48) {
        f.attackDidHit = true;
        if (Math.abs(opp.x - f.x) < 2.2 && Math.abs(opp.y - f.y) < 1.5) {
          this.applyHit(key, f, opp, {
            damage: spec.damage,
            knockback: spec.knockback,
            heavy: true,
            colorHex: spec.glowHex,
            effect: spec.effect
          });
        }
      }
    } else if (spec.archetype === 'nova') {
      if (!ps.fired && prog >= 0.32) {
        ps.fired = true;
        this.emit({ type: 'nova', x: f.x, y: f.y + 1.1, colorHex: spec.glowHex });
        if (!f.attackDidHit && Math.abs(opp.x - f.x) < 3.1 && Math.abs(opp.y - f.y) < 2.2) {
          f.attackDidHit = true;
          this.applyHit(key, f, opp, {
            damage: spec.damage,
            knockback: spec.knockback * 1.2,
            heavy: true,
            colorHex: spec.glowHex,
            effect: spec.effect
          });
        }
      }
    }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.x += pr.vx * dt;
      pr.life -= dt;
      const targetKey = pr.owner === 'p1' ? 'p2' : 'p1';
      const attacker = pr.owner === 'p1' ? this.p1 : this.p2;
      const target = pr.owner === 'p1' ? this.p2 : this.p1;

      if (Math.abs(pr.x - target.x) < 0.78 && Math.abs(pr.y - (target.y + 1.05)) < 1.05) {
        this.applyHit(pr.owner, attacker, target, {
          damage: pr.spec.damage,
          knockback: pr.spec.knockback,
          heavy: true,
          colorHex: pr.colorHex,
          effect: pr.spec.effect
        });
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.life <= 0 || Math.abs(pr.x) > STAGE_LIMIT + 2.5) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  applyHit(attackerKey, attacker, defender, opts) {
    const blocked = defender.action === 'block' && opts.effect !== 'guard_break';
    const dmg = blocked ? Math.max(2, Math.round(opts.damage * 0.22)) : opts.damage;

    defender.hp = Math.max(0, defender.hp - dmg);
    attacker.power = Math.min(100, attacker.power + (opts.heavy ? 12 : 9));
    defender.power = Math.min(100, defender.power + 7);

    const pushDir = defender.x >= attacker.x ? 1 : -1;
    if (blocked) {
      defender.drive = Math.max(0, defender.drive - (opts.heavy ? 1.2 : 0.6));
      defender.vx = pushDir * opts.knockback * 0.8;
      this.emit({ type: 'block_hit', x: defender.x - pushDir * 0.35, y: defender.y + 1.2 });
    } else {
      attacker.combo++;
      attacker.comboTimer = 1.65;
      defender.hurtTimer = opts.heavy ? 0.34 : 0.22;
      defender.vx = pushDir * opts.knockback * 2.2;
      if (opts.heavy && defender.y <= 0.05) defender.vy = 3.2;

      // Secondary special effects
      if (opts.effect === 'freeze') {
        defender.frozenTimer = 1.05;
      } else if (opts.effect === 'burn') {
        defender.burnTimer = 1.6;
        defender.burnTick = 0.4;
      } else if (opts.effect === 'lifesteal') {
        attacker.hp = Math.min(100, attacker.hp + 8);
      }

      this.hitStop = opts.heavy ? 0.068 : 0.036;
      this.emit({
        type: 'hit',
        attacker: attackerKey,
        combo: attacker.combo,
        heavy: opts.heavy,
        x: defender.x,
        y: defender.y + 1.15,
        colorHex: opts.colorHex,
        effect: opts.effect
      });
    }

    if (defender.hp <= 0) {
      defender.action = 'ko';
      defender.actionProgress = 0;
      defender.vy = 6.5;
      defender.vx = pushDir * 4.8;
      attacker.action = 'victory';
      this.finishRound(attackerKey, 'K.O.');
    }
  }

  finishRound(winnerKey, label) {
    if (this.phase === 'ko' || this.phase === 'match_over') return;
    this[winnerKey].roundsWon++;
    this.phase = 'ko';
    this.phaseTimer = 2.6;
    this.koSlowMo = true;
    this.emit({
      type: 'ko',
      winner: winnerKey,
      text: label,
      sub: `${this.profiles[winnerKey].name} GANA EL ROUND`
    });
  }

  getSnapshot() {
    return {
      round: this.round,
      timer: this.timer,
      phase: this.phase,
      koSlowMo: this.koSlowMo,
      winner: this.winner,
      p1: { ...this.p1, pendingSpecial: null },
      p2: { ...this.p2, pendingSpecial: null },
      projectiles: this.projectiles.map((p) => ({ id: p.id, x: p.x, y: p.y, vx: p.vx, colorHex: p.colorHex }))
    };
  }
}
