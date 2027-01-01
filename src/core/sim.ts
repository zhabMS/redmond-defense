import { BOOST, ENEMIES, FACILITIES, MAX_TOWER_LEVEL, TOWERS, applyArmor, stackBonus, towerStats, upgradeCost, type EnemyDef, type EnemyType, type TargetMode, type TowerType } from './defs';
import type { FacilityKind, FacilityRaw } from './types';
import { generateWave, type WaveDef } from './waves';
import { distToLanes, type Level, type World } from './world';

export interface Tower {
  id: number; type: TowerType; level: number; x: number; z: number; cd: number; mode: TargetMode; spent: number; aim: number;
  rateMult: number; rangeMult: number; discount: number; bountyMult: number; kills: number; cooldownFrac: number;
}
export interface Enemy {
  id: number; type: EnemyType; def: EnemyDef; hp: number; maxHp: number; armor: number; lane: number; wave: number; dist: number; len: number;
  x: number; z: number; heading: number; slow: number; slowT: number; alive: boolean; air: boolean; reward: number; flash: number; hpMult: number;
}
export interface Facility { raw: FacilityRaw; kind: FacilityKind; id: string; name: string; x: number; z: number; cost: number; radius: number; active: boolean }

export type SimEvent =
  | { k: 'shot'; type: TowerType; tid: number; x: number; z: number; tx: number; tz: number; flight: number; air: boolean }
  | { k: 'beam'; type: TowerType; pts: number[] }
  | { k: 'boom'; x: number; z: number; r: number; kind: 'mortar' | 'hydrant' | 'flak' | 'frost' }
  | { k: 'death'; x: number; z: number; type: EnemyType; reward: number; air: boolean }
  | { k: 'leak'; x: number; z: number; n: number }
  | { k: 'wave'; index: number }
  | { k: 'waveClear'; index: number; bonus: number }
  | { k: 'heal'; n: number }
  | { k: 'build'; id: number; x: number; z: number }
  | { k: 'pop'; x: number; z: number; r: number; color: number }
  | { k: 'end'; won: boolean };

interface Pending { at: number; x: number; z: number; r: number; dmg: number; tid: number; pierce: number }
export type Phase = 'ready' | 'running' | 'won' | 'lost';

export const SIM_DT = 0.05;
/** The base's own point defence. */
export const BASE_GUARD = { range: 55, dmg: 16, interval: 0.9 };
export const MAX_LANE_DIST = 90;

export class Sim {
  phase: Phase = 'ready';
  time = 0;
  money: number;
  lives: number;
  readonly maxLives: number;
  wavesStarted = 0;
  wavesCleared = 0;
  kills = 0;
  leaked = 0;
  leakBy: Partial<Record<EnemyType, number>> = {};
  private guardCd = 0;
  towers: Tower[] = [];
  enemies: Enemy[] = [];
  facilities: Facility[] = [];
  events: SimEvent[] = [];
  recordEvents = true;
  hydrantCd = 0;
  private nextId = 1;
  private queue: { at: number; type: EnemyType; lane: number; wave: number; hpMult: number }[] = [];
  private pending: Pending[] = [];
  private waveLeft: number[] = [];
  private waveDefs: WaveDef[] = [];
  private hospitalTimer = 0;
  private incomeFrac = 0;
  income = 0; // $/s from markets (cached)

  constructor(readonly world: World, readonly level: Level, facilities?: FacilityRaw[]) {
    this.money = level.def.startMoney;
    this.lives = this.maxLives = level.def.lives;
    const raws = facilities ?? world.map.facilities;
    for (const f of raws) {
      if (f.k === 'townhall') continue;
      const def = FACILITIES[f.k];
      this.facilities.push({ raw: f, kind: f.k, id: f.id, name: f.n, x: f.x, z: f.z, cost: Math.round(def.cost * level.def.facilityCostScale), radius: def.radius, active: false });
    }
    this.recompute();
  }

  get totalWaves() { return this.level.def.endless ? Infinity : this.level.def.waves; }
  wave(i: number): WaveDef {
    return (this.waveDefs[i] ??= generateWave(this.level.def, i, this.level.lanes.length));
  }
  nextWave(): WaveDef | null { return this.wavesStarted < this.totalWaves ? this.wave(this.wavesStarted) : null; }
  get over() { return this.phase === 'won' || this.phase === 'lost'; }

  private emit(e: SimEvent) { if (this.recordEvents) this.events.push(e); }

  // ---------- commands ----------
  startWave(): boolean {
    if (this.over || this.wavesStarted >= this.totalWaves) return false;
    const w = this.wave(this.wavesStarted);
    const idx = this.wavesStarted++;
    this.phase = 'running';
    this.waveLeft[idx] = w.entries.length;
    for (const e of w.entries) this.queue.push({ at: this.time + 0.5 + e.t, type: e.type, lane: e.lane, wave: idx, hpMult: w.hpMult });
    this.queue.sort((a, b) => a.at - b.at);
    this.emit({ k: 'wave', index: idx });
    return true;
  }

  canPlace(x: number, z: number): { ok: boolean; reason?: string } {
    if (!this.world.ground.isFree(x, z)) return { ok: false, reason: 'Blocked: roads, buildings and water are off limits' };
    for (const t of this.towers) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 6.5 * 6.5) return { ok: false, reason: 'Too close to another tower' };
    if (Math.hypot(x - this.level.base.x, z - this.level.base.z) < 10) return { ok: false, reason: 'Too close to the base' };
    for (const l of this.level.lanes) if (Math.hypot(x - l.spawn.x, z - l.spawn.z) < 25) return { ok: false, reason: 'Too close to a spawn portal' };
    if (distToLanes(this.level, x, z) > MAX_LANE_DIST) return { ok: false, reason: 'Too far from any enemy lane' };
    return { ok: true };
  }

  place(type: TowerType, x: number, z: number): { ok: boolean; reason?: string; tower?: Tower } {
    if (this.over) return { ok: false, reason: 'Game over' };
    const def = TOWERS[type];
    if (this.money < def.cost) return { ok: false, reason: `Need $${def.cost}` };
    const c = this.canPlace(x, z);
    if (!c.ok) return c;
    this.money -= def.cost;
    const t: Tower = { id: this.nextId++, type, level: 1, x, z, cd: 0.3, mode: 'first', spent: def.cost, aim: 0, rateMult: 1, rangeMult: 1, discount: 0, bountyMult: 1, kills: 0, cooldownFrac: 0 };
    this.towers.push(t);
    this.recompute();
    this.emit({ k: 'build', id: t.id, x, z });
    return { ok: true, tower: t };
  }

  upgradeCostOf(t: Tower): number | null {
    if (t.level >= MAX_TOWER_LEVEL) return null;
    return Math.round(upgradeCost(TOWERS[t.type], t.level + 1) * (1 - t.discount));
  }
  upgrade(id: number): { ok: boolean; reason?: string } {
    const t = this.towers.find((q) => q.id === id);
    if (!t || this.over) return { ok: false };
    const c = this.upgradeCostOf(t);
    if (c === null) return { ok: false, reason: 'Max level' };
    if (this.money < c) return { ok: false, reason: `Need $${c}` };
    this.money -= c; t.spent += c; t.level++;
    this.emit({ k: 'pop', x: t.x, z: t.z, r: 9, color: 0xfbbf24 });
    return { ok: true };
  }
  sellValue(t: Tower) { return Math.round(t.spent * 0.7); }
  sell(id: number): boolean {
    const i = this.towers.findIndex((q) => q.id === id);
    if (i < 0 || this.over) return false;
    this.money += this.sellValue(this.towers[i]);
    this.towers.splice(i, 1);
    this.recompute();
    return true;
  }
  setMode(id: number, mode: TargetMode) { const t = this.towers.find((q) => q.id === id); if (t) t.mode = mode; }

  activate(id: string): { ok: boolean; reason?: string } {
    const f = this.facilities.find((q) => q.id === id);
    if (!f || this.over) return { ok: false };
    if (f.active) return { ok: false, reason: 'Already active' };
    if (this.money < f.cost) return { ok: false, reason: `Need $${f.cost}` };
    this.money -= f.cost; f.active = true;
    if (f.kind === 'hospital') this.hospitalTimer = 0;
    this.emit({ k: 'pop', x: f.x, z: f.z, r: f.radius || 40, color: FACILITIES[f.kind].color });
    this.recompute();
    return { ok: true };
  }

  get hydrantUnlocked() { return this.facilities.some((f) => f.kind === 'fire' && f.active); }
  castHydrant(x: number, z: number): boolean {
    if (!this.hydrantUnlocked || this.hydrantCd > 0 || this.over) return false;
    const h = BOOST.hydrant;
    this.hydrantCd = h.cooldown;
    this.emit({ k: 'boom', x, z, r: h.radius, kind: 'hydrant' });
    for (const e of this.enemies) {
      if (!e.alive || Math.hypot(e.x - x, e.z - z) > h.radius) continue;
      this.applySlow(e, h.slow, h.slowDur);
      this.hurt(e, h.dmg, h.pierce, null);
    }
    return true;
  }

  // ---------- boosts ----------
  recompute() {
    const act = this.facilities.filter((f) => f.active);
    for (const t of this.towers) {
      const near = (k: FacilityKind[]) => act.filter((f) => k.includes(f.kind) && Math.hypot(f.x - t.x, f.z - t.z) <= f.radius);
      t.rateMult = 1 + stackBonus(near(['cafe']).map(() => BOOST.cafeRate));
      const sch = near(['school', 'library']);
      t.rangeMult = 1 + Math.min(0.3, stackBonus(sch.map(() => BOOST.schoolRange)));
      t.discount = Math.min(BOOST.discountCap, stackBonus(sch.map(() => BOOST.schoolDiscount)));
      t.bountyMult = 1 + stackBonus(near(['food']).map(() => BOOST.foodBounty));
    }
    this.income = stackBonus(act.filter((f) => f.kind === 'market').map(() => BOOST.marketIncome), 0.8);
  }
  /** Boost summary for a point (used for UI preview while placing). */
  boostsAt(x: number, z: number) {
    const out: Facility[] = [];
    for (const f of this.facilities) if (f.radius > 0 && Math.hypot(f.x - x, f.z - z) <= f.radius) out.push(f);
    return out;
  }

  // ---------- simulation ----------
  update(dt: number) {
    if (this.over) return;
    this.time += dt;
    if (this.hydrantCd > 0) this.hydrantCd = Math.max(0, this.hydrantCd - dt);
    // spawns
    while (this.queue.length && this.queue[0].at <= this.time) {
      const q = this.queue.shift()!;
      this.spawn(q.type, q.lane, q.wave, q.hpMult);
    }
    // economy / hospital
    this.incomeFrac += this.income * dt;
    if (this.incomeFrac >= 1) { const n = Math.floor(this.incomeFrac); this.money += n; this.incomeFrac -= n; }
    if (this.facilities.some((f) => f.kind === 'hospital' && f.active)) {
      this.hospitalTimer += dt;
      if (this.hospitalTimer >= BOOST.hospitalInterval) { this.hospitalTimer = 0; this.heal(1); }
    }
    // base guard: the landmark itself zaps the nearest enemy that gets close, a safety net for new players
    this.guardCd -= dt;
    if (this.guardCd <= 0) {
      const b = this.level.base; let near: Enemy | null = null, nd = BASE_GUARD.range ** 2;
      for (const e of this.enemies) { if (!e.alive) continue; const d = (e.x - b.x) ** 2 + (e.z - b.z) ** 2; if (d < nd) { nd = d; near = e; } }
      if (near) { this.guardCd = BASE_GUARD.interval; this.emit({ k: 'beam', type: 'arc', pts: [b.x, b.z, near.x, near.z] }); this.hurt(near, BASE_GUARD.dmg, 0, null); } else this.guardCd = 0.2;
    }
    // enemies
    const police = this.facilities.filter((f) => f.kind === 'police' && f.active);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 0; }
      if (e.flash > 0) e.flash -= dt;
      let m = 1 - e.slow;
      for (const p of police) if ((p.x - e.x) ** 2 + (p.z - e.z) ** 2 < p.radius * p.radius) { m *= 1 - BOOST.policeSlow * (1 - e.def.slowResist * 0.5); break; }
      e.dist += e.def.speed * m * dt;
      if (e.dist >= e.len) { this.leak(e); continue; }
      const lane = this.level.lanes[e.lane];
      const p = (e.air ? lane.air : lane.path).at(e.dist, TMP);
      e.x = p.x; e.z = p.z; e.heading = p.heading;
    }
    // towers
    for (const t of this.towers) this.towerStep(t, dt);
    // delayed shells
    if (this.pending.length) {
      const keep: Pending[] = [];
      for (const p of this.pending) {
        if (p.at > this.time) { keep.push(p); continue; }
        this.emit({ k: 'boom', x: p.x, z: p.z, r: p.r, kind: 'mortar' });
        const tw = this.towers.find((q) => q.id === p.tid) ?? null;
        for (const e of this.enemies) {
          if (!e.alive || e.air) continue;
          const d = Math.hypot(e.x - p.x, e.z - p.z);
          if (d <= p.r) this.hurt(e, p.dmg * (1 - 0.45 * (d / p.r)), p.pierce, tw);
        }
      }
      this.pending = keep;
    }
    this.enemies = this.enemies.filter((e) => e.alive);
    // wave completion
    for (let i = 0; i < this.waveLeft.length; i++) {
      if (this.waveLeft[i] === 0) {
        this.waveLeft[i] = -1;
        this.wavesCleared++;
        const w = this.wave(i);
        let bonus = w.bonus;
        for (const f of this.facilities) if (f.active && f.kind === 'bank') bonus += BOOST.bankPerWave;
        this.money += bonus;
        let clinics = 0;
        for (const f of this.facilities) if (f.active && f.kind === 'clinic') clinics++;
        if (clinics) this.heal(clinics * BOOST.clinicPerWave);
        this.emit({ k: 'waveClear', index: i, bonus });
      }
    }
    if (this.wavesCleared >= this.totalWaves && this.phase === 'running') { this.phase = 'won'; this.emit({ k: 'end', won: true }); }
  }

  private heal(n: number) {
    if (this.lives >= this.maxLives) return;
    this.lives = Math.min(this.maxLives, this.lives + n);
    this.emit({ k: 'heal', n });
  }

  private spawn(type: EnemyType, lane: number, wave: number, hpMult: number, dist = 0): Enemy {
    const def = ENEMIES[type];
    const l = this.level.lanes[lane];
    const path = def.air ? l.air : l.path;
    const hp = def.hp * hpMult;
    const en: Enemy = {
      id: this.nextId++, type, def, hp, maxHp: hp, armor: def.armor, lane, wave, dist, len: path.length, x: l.spawn.x, z: l.spawn.z, heading: 0,
      slow: 0, slowT: 0, alive: true, air: def.air, reward: def.reward * this.level.def.rewardScale * (1 + 0.03 * wave), flash: 0, hpMult,
    };
    this.enemies.push(en);
    return en;
  }

  private endEnemy(e: Enemy) {
    e.alive = false;
    this.waveLeft[e.wave]--;
  }
  private leak(e: Enemy) {
    this.endEnemy(e);
    this.leaked++; this.leakBy[e.type] = (this.leakBy[e.type] ?? 0) + 1;
    this.lives -= e.def.leak;
    this.emit({ k: 'leak', x: e.x, z: e.z, n: e.def.leak });
    if (this.lives <= 0) { this.lives = 0; this.phase = 'lost'; this.emit({ k: 'end', won: false }); }
  }

  private applySlow(e: Enemy, slow: number, dur: number) {
    const eff = slow * (1 - e.def.slowResist);
    if (eff >= e.slow || e.slowT <= 0) { e.slow = Math.max(e.slow, eff); }
    e.slowT = Math.max(e.slowT, dur);
  }

  hurt(e: Enemy, dmg: number, pierce: number, tower: Tower | null) {
    if (!e.alive) return;
    e.hp -= applyArmor(dmg, e.armor, pierce);
    e.flash = 0.12;
    if (e.hp <= 0) {
      const bounty = Math.round(e.reward * (tower ? tower.bountyMult : 1));
      this.money += bounty;
      this.kills++;
      if (tower) tower.kills++;
      this.endEnemy(e);
      if (e.def.spawnOnDeath) {
        const sp = e.def.spawnOnDeath;
        for (let i = 0; i < sp.n; i++) {
          this.waveLeft[e.wave]++;
          const child = this.spawn(sp.type, e.lane, e.wave, e.hpMult * 0.7, Math.max(0, e.dist - (i - 1) * 3));
          child.x = e.x; child.z = e.z; child.heading = e.heading;
        }
      }
      this.emit({ k: 'death', x: e.x, z: e.z, type: e.type, reward: bounty, air: e.air });
    }
  }

  private pickTarget(t: Tower, range: number, def = TOWERS[t.type]): Enemy | null {
    let best: Enemy | null = null, bs = 0;
    const r2 = range * range;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.air ? !def.air : !def.ground) continue;
      const d2 = (e.x - t.x) ** 2 + (e.z - t.z) ** 2;
      if (d2 > r2) continue;
      let s: number;
      switch (t.mode) {
        case 'first': s = e.dist / e.len; break;
        case 'last': s = 1 - e.dist / e.len; break;
        case 'strong': s = e.hp; break;
        default: s = -d2;
      }
      if (!best || s > bs) { best = e; bs = s; }
    }
    return best;
  }

  private towerStep(t: Tower, dt: number) {
    const def = TOWERS[t.type];
    const st = towerStats(def, t.level);
    const period = 1 / (st.rate * t.rateMult);
    t.cd -= dt;
    t.cooldownFrac = Math.max(0, Math.min(1, t.cd / period));
    if (t.cd > 0) return;
    const range = st.range * t.rangeMult;
    if (def.pulse) {
      const hit = this.enemies.filter((e) => e.alive && (e.air ? def.air : def.ground) && (e.x - t.x) ** 2 + (e.z - t.z) ** 2 <= range * range);
      if (!hit.length) { t.cd = 0; return; }
      for (const e of hit) { this.applySlow(e, st.slow, def.slowDur ?? 1.5); this.hurt(e, st.dmg, 0, t); }
      this.emit({ k: 'boom', x: t.x, z: t.z, r: range, kind: 'frost' });
      t.cd += period;
      return;
    }
    const target = this.pickTarget(t, range);
    if (!target) { t.cd = 0; return; }
    t.aim = Math.atan2(target.x - t.x, target.z - t.z);
    t.cd += period;
    if (t.cd < 0) t.cd = 0;
    const mult = target.air ? def.airMult : def.groundMult;
    const dmg = st.dmg * mult;
    switch (t.type) {
      case 'mortar': {
        const T = def.flight ?? 0.9;
        const lane = this.level.lanes[target.lane];
        const sp = target.def.speed * (1 - target.slow);
        const p = lane.path.at(Math.min(target.len, target.dist + sp * T));
        this.pending.push({ at: this.time + T, x: p.x, z: p.z, r: st.splash, dmg, tid: t.id, pierce: def.pierce ?? 0 });
        this.emit({ k: 'shot', type: t.type, tid: t.id, x: t.x, z: t.z, tx: p.x, tz: p.z, flight: T, air: false });
        break;
      }
      case 'arc': {
        const hitSet = new Set<number>([target.id]);
        const pts = [t.x, t.z, target.x, target.z];
        let cur = target, d = dmg;
        this.hurt(target, d, def.pierce ?? 0, t);
        for (let i = 0; i < st.chain; i++) {
          let nxt: Enemy | null = null, nd = (def.chainRange ?? 15) ** 2;
          for (const e of this.enemies) {
            if (!e.alive || hitSet.has(e.id)) continue;
            const dd = (e.x - cur.x) ** 2 + (e.z - cur.z) ** 2;
            if (dd < nd) { nd = dd; nxt = e; }
          }
          if (!nxt) break;
          hitSet.add(nxt.id); d *= 0.78;
          pts.push(nxt.x, nxt.z);
          this.hurt(nxt, d, def.pierce ?? 0, t);
          cur = nxt;
        }
        this.emit({ k: 'beam', type: t.type, pts });
        break;
      }
      case 'rail': {
        const dx = target.x - t.x, dz = target.z - t.z, l = Math.hypot(dx, dz) || 1;
        const ux = dx / l, uz = dz / l;
        const ex = t.x + ux * range, ez = t.z + uz * range;
        for (const e of this.enemies.slice()) {
          if (!e.alive || e.id === target.id) continue;
          const px = e.x - t.x, pz = e.z - t.z;
          const proj = px * ux + pz * uz;
          if (proj < 0 || proj > range) continue;
          if (Math.abs(px * uz - pz * ux) < 3.4) this.hurt(e, dmg * 0.6, def.pierce ?? 0, t);
        }
        this.hurt(target, dmg, def.pierce ?? 0, t);
        this.emit({ k: 'beam', type: t.type, pts: [t.x, t.z, ex, ez] });
        break;
      }
      case 'flak': {
        this.emit({ k: 'shot', type: t.type, tid: t.id, x: t.x, z: t.z, tx: target.x, tz: target.z, flight: def.flight ?? 0.3, air: target.air });
        const tx = target.x, tz = target.z;
        this.hurt(target, dmg, 0, t);
        for (const e of this.enemies) {
          if (!e.alive || e.id === target.id) continue;
          if ((e.x - tx) ** 2 + (e.z - tz) ** 2 <= st.splash * st.splash) this.hurt(e, st.dmg * (e.air ? def.airMult : def.groundMult) * 0.5, 0, t);
        }
        this.emit({ k: 'boom', x: tx, z: tz, r: st.splash, kind: 'flak' });
        break;
      }
      default: {
        this.emit({ k: 'shot', type: t.type, tid: t.id, x: t.x, z: t.z, tx: target.x, tz: target.z, flight: 0.12, air: target.air });
        this.hurt(target, dmg, def.pierce ?? 0, t);
      }
    }
  }

  /** Score shown on the end screen. */
  get score(): number {
    return Math.round(this.wavesCleared * 100 + this.kills * 4 + this.lives * 40 + (this.phase === 'won' ? 500 : 0) + this.money / 4);
  }
  get stars(): number {
    if (this.phase !== 'won') return 0;
    const f = this.lives / this.maxLives;
    return f >= 0.8 ? 3 : f >= 0.4 ? 2 : 1;
  }
}
const TMP = { x: 0, z: 0, heading: 0 };
