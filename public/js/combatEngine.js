// Authoritative 60 FPS 2.5D Street Fighter II TURBO combat engine
// Features snappy movement, crisp jumps, air attacks, 140ms input buffering, and combo cancels!

const STAGE_LIMIT = 5.95;
const GRAVITY = 35;
const MOVE_SPEED = 7.2;
const JUMP_VEL = 12.6;

function createFighterState(x, facing) {
  return {
    x,
    y: 0,
    vx: 0,
    vy: 0,
    facing,
    hp: 100,
    trailHp: 100,
    drive: 6,
    power: 55, // Start closer to special for instant fun!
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
    pendingSpecial: null,
    // Input buffering & edge triggers for responsive arcade feel
    bufferedAction: null,
    bufferTimer: 0,
    prevButtons: { punch: false, kick: false, special: false, jump: false }
  };
}

export class CombatEngine {
  constructor(p1Profile, p2Profile, callbacks = {}) {
    this.profiles = { p1: p1Profile, p2: p2Profile };
    this.cb = callbacks;
    this.nextProjId = 1;
    this.resetMatch();
  }

  resetMatch() {
    this.round = 1;
    this.p1 = createFighterState(-2.5, 1);
    this.p2 = createFighterState(2.5, -1);
    this.projectiles = [];
    this.timer = 99;
    this.timerAccum = 0;
    this.phase = 'intro';
    this.phaseTimer = 1.25;
    this.hitStop = 0;
    this.koSlowMo = false;
    this.winner = null;
    this.aiDecisionTimer = 0.22;
    this.aiInput = this.emptyInput();
    this.emit({ type: 'banner', text: `ROUND ${this.round}`, sub: 'PREPÁRATE', color: '#facc15' });
  }

  startNextRound() {
    this.round++;
    const p1Wins = this.p1.roundsWon;
    const p2Wins = this.p2.roundsWon;
    this.p1 = createFighterState(-2.5, 1);
    this.p2 = createFighterState(2.5, -1);
    this.p1.roundsWon = p1Wins;
    this.p2.roundsWon = p2Wins;
    this.projectiles = [];
    this.timer = 99;
    this.timerAccum = 0;
    this.phase = 'intro';
    this.phaseTimer = 1.2;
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

    this.aiDecisionTimer = 0.16 + Math.random() * 0.22;
    const inp = this.emptyInput();
    const dx = this.p1.x - this.p2.x;
    const dist = Math.abs(dx);
    const dirToP1 = dx < 0 ? 'left' : 'right';
    const dirAway = dx < 0 ? 'right' : 'left';
    const p2PowerCost = this.profiles.p2.power?.energyCost || 36;

    const incomingProj = this.projectiles.some((pr) => pr.owner === 'p1' && Math.abs(pr.x - this.p2.x) < 2.8);
    if ((incomingProj || (['punch', 'kick', 'special'].includes(this.p1.action) && dist < 2.2)) && Math.random() < 0.38) {
      if (incomingProj && Math.random() < 0.45) inp.jump = true;
      else inp.block = true;
      this.aiInput = inp;
      return inp;
    }

    if (this.p2.power >= p2PowerCost && dist < 6.4 && Math.random() < 0.24) {
      inp.special = true;
      this.aiInput = inp;
      return inp;
    }

    if (dist > 1.85) {
      inp[dirToP1] = true;
      if (Math.random() < 0.09) inp.jump = true;
    } else {
      const r = Math.random();
      if (r < 0.36) inp.punch = true;
      else if (r < 0.66) inp.kick = true;
      else if (r < 0.80) inp.block = true;
      else inp[dirAway] = true;
    }

    this.aiInput = inp;
    return inp;
  }

  step(rawDt, p1Input, p2Input, useCpu = false) {
    const dt = Math.min(0.05, rawDt);

    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      return this.getSnapshot();
    }

    const simDt = this.koSlowMo ? dt * 0.34 : dt;

    this.p1.trailHp += (this.p1.hp - this.p1.trailHp) * Math.min(1, dt * 7.5);
    this.p2.trailHp += (this.p2.hp - this.p2.trailHp) * Math.min(1, dt * 7.5);

    if (this.phase === 'intro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0.45 && this.phaseTimer + dt > 0.45) {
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
      this.updatePhysics(this.p1, simDt);
      this.updatePhysics(this.p2, simDt);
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

    const in1 = p1Input || this.emptyInput();
    const in2 = useCpu ? this.computeCpuInput(simDt) : (p2Input || this.emptyInput());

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

    if (this.p1.y <= 0.01 && !['special', 'hurt', 'ko'].includes(this.p1.action)) {
      this.p1.facing = this.p2.x >= this.p1.x ? 1 : -1;
    }
    if (this.p2.y <= 0.01 && !['special', 'hurt', 'ko'].includes(this.p2.action)) {
      this.p2.facing = this.p1.x >= this.p2.x ? 1 : -1;
    }

    this.updateFighter(this.p1, in1, simDt, 'p1', this.p2, this.profiles.p1);
    this.updateFighter(this.p2, in2, simDt, 'p2', this.p1, this.profiles.p2);

    // Pushbox prevents overlap
    const minDist = 0.88;
    const dx = this.p2.x - this.p1.x;
    if (Math.abs(dx) < minDist && Math.abs(this.p1.y - this.p2.y) < 1.1) {
      const push = (minDist - Math.abs(dx)) * 0.5;
      const sign = dx >= 0 ? 1 : -1;
      this.p1.x = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, this.p1.x - sign * push));
      this.p2.x = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, this.p2.x + sign * push));
    }

    this.updateProjectiles(simDt);
    return this.getSnapshot();
  }

  updatePhysics(f, dt) {
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.y > 0) {
      f.vy -= GRAVITY * dt;
    }
    if (f.y <= 0) {
      f.y = 0;
      f.vy = 0;
      f.vx *= 0.65; // Crisp arcade stop on ground!
    }
    f.x = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, f.x));
    if (f.action === 'ko') {
      f.actionProgress = Math.min(1, f.actionProgress + dt * 2.1);
    }
  }

  captureInputBuffer(f, inp, dt) {
    if (f.bufferTimer > 0) {
      f.bufferTimer -= dt;
      if (f.bufferTimer <= 0) f.bufferedAction = null;
    }

    const justSpecial = inp.special && !f.prevButtons.special;
    const justKick = inp.kick && !f.prevButtons.kick;
    const justPunch = inp.punch && !f.prevButtons.punch;
    const justJump = inp.jump && !f.prevButtons.jump;

    if (justSpecial) { f.bufferedAction = 'special'; f.bufferTimer = 0.16; }
    else if (justKick) { f.bufferedAction = 'kick'; f.bufferTimer = 0.15; }
    else if (justPunch) { f.bufferedAction = 'punch'; f.bufferTimer = 0.14; }
    else if (justJump) { f.bufferedAction = 'jump'; f.bufferTimer = 0.12; }

    f.prevButtons.special = Boolean(inp.special);
    f.prevButtons.kick = Boolean(inp.kick);
    f.prevButtons.punch = Boolean(inp.punch);
    f.prevButtons.jump = Boolean(inp.jump);
  }

  startAttack(f, type, key, profile) {
    const powerSpec = profile.power;
    const powerCost = powerSpec?.energyCost || 35;

    if (type === 'special' && f.power >= powerCost) {
      f.power -= powerCost;
      f.action = 'special';
      f.actionDuration = powerSpec.archetype === 'dash' ? 0.44 : 0.36;
      f.actionTimer = f.actionDuration;
      f.actionProgress = 0;
      f.attackDidHit = false;
      f.pendingSpecial = { fired: false, step: 0, spec: powerSpec };
      f.vx = 0;
      f.bufferedAction = null;
      this.emit({
        type: 'special_callout',
        owner: key,
        name: powerSpec.name,
        color: powerSpec.color,
        element: powerSpec.element
      });
      return true;
    }
    if (type === 'punch') {
      f.action = 'punch';
      f.actionDuration = 0.20; // Super snappy jab!
      f.actionTimer = f.actionDuration;
      f.actionProgress = 0;
      f.attackDidHit = false;
      if (f.y <= 0.01) f.vx = f.facing * 2.2;
      f.bufferedAction = null;
      this.emit({ type: 'sfx', sfx: 'whoosh' });
      return true;
    }
    if (type === 'kick') {
      f.action = 'kick';
      f.actionDuration = 0.29; // Crisp fast roundhouse!
      f.actionTimer = f.actionDuration;
      f.actionProgress = 0;
      f.attackDidHit = false;
      if (f.y <= 0.01) f.vx = f.facing * 2.8;
      f.bufferedAction = null;
      this.emit({ type: 'sfx', sfx: 'whoosh' });
      return true;
    }
    return false;
  }

  updateFighter(f, inp, dt, key, opp, profile) {
    this.captureInputBuffer(f, inp, dt);

    f.drive = Math.min(6, f.drive + dt * 0.6);
    f.power = Math.min(100, f.power + dt * 5.2);

    if (f.comboTimer > 0) {
      f.comboTimer -= dt;
      if (f.comboTimer <= 0) f.combo = 0;
    }
    if (f.burnTimer > 0) {
      f.burnTimer -= dt;
      f.burnTick -= dt;
      if (f.burnTick <= 0 && f.hp > 1) {
        f.burnTick = 0.42;
        f.hp = Math.max(1, f.hp - 2);
        this.emit({ type: 'burst', x: f.x, y: f.y + 1.1, colorHex: 0xf97316, count: 6, scale: 0.65 });
      }
    }
    if (f.frozenTimer > 0) {
      f.frozenTimer -= dt;
      f.vx *= 0.8;
      this.updatePhysics(f, dt);
      return;
    }
    if (f.hurtTimer > 0) {
      f.hurtTimer -= dt;
      f.action = 'hurt';
      this.updatePhysics(f, dt);
      if (f.hurtTimer <= 0) f.action = f.y > 0.01 ? 'jump' : 'idle';
      return;
    }

    // Active attack / special frames
    if (f.actionTimer > 0) {
      f.actionTimer -= dt;
      f.actionProgress = 1 - Math.max(0, f.actionTimer / f.actionDuration);

      // Fast active hit window (starts at 22%!)
      if ((f.action === 'punch' || f.action === 'kick') && !f.attackDidHit && f.actionProgress >= 0.22 && f.actionProgress <= 0.72) {
        const reach = f.action === 'kick' ? 2.05 : 1.65;
        const dx = (opp.x - f.x) * f.facing;
        const dy = Math.abs(opp.y - f.y);
        if (dx > -0.35 && dx <= reach && dy < 1.35) {
          f.attackDidHit = true;
          const isKick = f.action === 'kick';
          this.applyHit(key, f, opp, {
            damage: isKick ? 11 : 7,
            knockback: isKick ? 2.1 : 1.0,
            heavy: isKick,
            colorHex: isKick ? 0xfacc15 : 0x38bdf8
          });
        }
      }

      // Street Fighter Turbo COMBO CANCEL:
      // After a punch hits, immediately cancel into kick or special! After kick hits, cancel into special!
      if (f.attackDidHit && f.bufferedAction) {
        if (f.action === 'punch' && (f.bufferedAction === 'kick' || f.bufferedAction === 'special')) {
          if (this.startAttack(f, f.bufferedAction, key, profile)) {
            this.updatePhysics(f, dt);
            return;
          }
        } else if (f.action === 'kick' && f.bufferedAction === 'special') {
          if (this.startAttack(f, 'special', key, profile)) {
            this.updatePhysics(f, dt);
            return;
          }
        }
      }

      if (f.action === 'special' && f.pendingSpecial) {
        this.processSpecial(key, f, opp, profile);
      }

      if (f.actionTimer <= 0) {
        f.action = f.y > 0.01 ? 'jump' : 'idle';
        f.pendingSpecial = null;
      }
      this.updatePhysics(f, dt);
      return;
    }

    // Consume buffered or held attacks immediately (works on ground AND mid-air!)
    const wantsSpecial = f.bufferedAction === 'special' || inp.special;
    const wantsKick = f.bufferedAction === 'kick' || inp.kick;
    const wantsPunch = f.bufferedAction === 'punch' || inp.punch;

    if (wantsSpecial && this.startAttack(f, 'special', key, profile)) {
      this.updatePhysics(f, dt);
      return;
    }
    if (wantsKick && this.startAttack(f, 'kick', key, profile)) {
      this.updatePhysics(f, dt);
      return;
    }
    if (wantsPunch && this.startAttack(f, 'punch', key, profile)) {
      this.updatePhysics(f, dt);
      return;
    }

    if (inp.block && f.y <= 0.01) {
      f.action = 'block';
      f.vx = 0;
      this.updatePhysics(f, dt);
      return;
    }

    // Fast Turbo Movement + Responsive Air Drift + Jump
    let moveDir = 0;
    if (inp.left) moveDir -= 1;
    if (inp.right) moveDir += 1;

    if ((inp.jump || f.bufferedAction === 'jump') && f.y <= 0.01) {
      f.vy = JUMP_VEL;
      f.vx = moveDir * MOVE_SPEED * 1.05;
      f.action = 'jump';
      f.bufferedAction = null;
      this.emit({ type: 'sfx', sfx: 'jump' });
    } else if (f.y <= 0.01) {
      f.vx = moveDir * MOVE_SPEED;
      if (moveDir === 0) f.action = 'idle';
      else f.action = moveDir === f.facing ? 'walk_fwd' : 'walk_back';
    } else {
      // Gentle air steering so jumps feel great!
      if (moveDir !== 0) {
        f.vx += moveDir * 14 * dt;
        f.vx = Math.max(-MOVE_SPEED * 1.1, Math.min(MOVE_SPEED * 1.1, f.vx));
      }
      f.action = 'jump';
    }

    this.updatePhysics(f, dt);
  }

  processSpecial(key, f, opp) {
    const ps = f.pendingSpecial;
    const spec = ps.spec;
    const prog = f.actionProgress;

    if (spec.archetype === 'projectile') {
      if (!ps.fired && prog >= 0.22) {
        ps.fired = true;
        const speed = 9.5 + (spec.speed - 70) * 0.09;
        this.projectiles.push({
          id: this.nextProjId++,
          owner: key,
          x: f.x + f.facing * 0.85,
          y: f.y + 1.15,
          vx: f.facing * speed,
          colorHex: spec.glowHex,
          spec,
          life: 1.35
        });
        this.emit({ type: 'burst', x: f.x + f.facing * 0.8, y: f.y + 1.15, colorHex: spec.glowHex, count: 14, scale: 0.9 });
      }
    } else if (spec.archetype === 'dash') {
      if (!ps.fired && prog >= 0.1) {
        ps.fired = true;
        f.vx = f.facing * 15.5;
        f.vy = 5.4;
        this.emit({ type: 'burst', x: f.x, y: f.y + 1.0, colorHex: spec.glowHex, count: 14, scale: 1 });
      }
      if (prog > 0.12 && prog < 0.8 && Math.random() < 0.65) {
        this.emit({ type: 'burst', x: f.x - f.facing * 0.3, y: f.y + 0.95, colorHex: spec.glowHex, count: 2, scale: 0.55 });
      }
      if (!f.attackDidHit && prog >= 0.14 && prog <= 0.84) {
        const dist = Math.hypot(opp.x - f.x, (opp.y - f.y) * 0.7);
        if (dist < 1.75) {
          f.attackDidHit = true;
          this.applyHit(key, f, opp, {
            damage: spec.damage,
            knockback: spec.knockback,
            heavy: true,
            colorHex: spec.glowHex,
            effect: spec.effect
          });
          f.vx = -f.facing * 2.5;
        }
      }
    } else if (spec.archetype === 'ground_wave') {
      const targetStep = Math.floor(prog * 5);
      if (targetStep > ps.step && targetStep <= 4) {
        ps.step = targetStep;
        const sx = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, f.x + f.facing * (1.1 + targetStep * 1.2)));
        this.emit({ type: 'ground_spike', x: sx, colorHex: spec.glowHex, height: 1.15 + targetStep * 0.22 });
        if (!f.attackDidHit && Math.abs(opp.x - sx) < 1.15 && opp.y < 1.4) {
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
      if (!ps.fired && prog >= 0.2) {
        ps.fired = true;
        this.emit({ type: 'burst', x: f.x, y: f.y + 1.1, colorHex: spec.glowHex, count: 18, scale: 1.1 });
        const behindX = opp.x - opp.facing * 1.25;
        f.x = Math.max(-STAGE_LIMIT, Math.min(STAGE_LIMIT, behindX));
        f.facing = opp.x >= f.x ? 1 : -1;
        this.emit({ type: 'burst', x: f.x, y: f.y + 1.1, colorHex: spec.glowHex, count: 18, scale: 1.1 });
      }
      if (ps.fired && !f.attackDidHit && prog >= 0.38) {
        f.attackDidHit = true;
        if (Math.abs(opp.x - f.x) < 2.3 && Math.abs(opp.y - f.y) < 1.5) {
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
      if (!ps.fired && prog >= 0.24) {
        ps.fired = true;
        this.emit({ type: 'nova', x: f.x, y: f.y + 1.1, colorHex: spec.glowHex });
        if (!f.attackDidHit && Math.abs(opp.x - f.x) < 3.2 && Math.abs(opp.y - f.y) < 2.2) {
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
      const attacker = pr.owner === 'p1' ? this.p1 : this.p2;
      const target = pr.owner === 'p1' ? this.p2 : this.p1;

      if (Math.abs(pr.x - target.x) < 0.85 && Math.abs(pr.y - (target.y + 1.05)) < 1.15) {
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
    attacker.power = Math.min(100, attacker.power + (opts.heavy ? 13 : 10));
    defender.power = Math.min(100, defender.power + 8);

    const pushDir = defender.x >= attacker.x ? 1 : -1;
    if (blocked) {
      defender.drive = Math.max(0, defender.drive - (opts.heavy ? 1.2 : 0.6));
      defender.vx = pushDir * opts.knockback * 0.9;
      this.emit({ type: 'block_hit', x: defender.x - pushDir * 0.35, y: defender.y + 1.2 });
    } else {
      attacker.combo++;
      attacker.comboTimer = 1.65;
      defender.hurtTimer = opts.heavy ? 0.24 : 0.16;
      defender.vx = pushDir * opts.knockback * 2.5;
      if (opts.heavy && defender.y <= 0.05) defender.vy = 4.2;

      if (opts.effect === 'freeze') defender.frozenTimer = 1.0;
      else if (opts.effect === 'burn') { defender.burnTimer = 1.6; defender.burnTick = 0.4; }
      else if (opts.effect === 'lifesteal') attacker.hp = Math.min(100, attacker.hp + 8);

      this.hitStop = opts.heavy ? 0.052 : 0.026;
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
      defender.vy = 8.4;
      defender.vx = pushDir * 5.6;
      attacker.action = 'victory';
      this.finishRound(attackerKey, 'K.O.');
    }
  }

  finishRound(winnerKey, label) {
    if (this.phase === 'ko' || this.phase === 'match_over') return;
    this[winnerKey].roundsWon++;
    this.phase = 'ko';
    this.phaseTimer = 2.4;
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
      p1: { ...this.p1, pendingSpecial: null, prevButtons: null },
      p2: { ...this.p2, pendingSpecial: null, prevButtons: null },
      projectiles: this.projectiles.map((p) => ({ id: p.id, x: p.x, y: p.y, vx: p.vx, colorHex: p.colorHex }))
    };
  }
}
