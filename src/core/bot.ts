import { ENEMIES, TOWERS, TOWER_ORDER, BOOST, type TowerType } from './defs';
import { rng } from './waves';
import { distToLanes } from './world';
import type { Sim } from './sim';

interface Cand { x: number; z: number; d: number }

/** A reasonable scripted player. Used for balance tuning, tests and the `?autoplay` demo mode. */
export class Bot {
  private cands: Cand[] = [];
  private pts: { x: number; z: number; w: number; cov: number; air: boolean }[] = [];
  private rand: () => number;
  private timer = 0;
  private lastWave = -1;
  private seenAir = false;
  private seenArmor = false;
  constructor(private sim: Sim, private skill = 1, seed = 5, private useFacilities = true) {
    this.rand = rng(seed);
    const lv = sim.level;
    for (const l of lv.lanes) {
      for (let d = 0; d < l.path.length; d += 6) { const p = l.path.at(d); this.pts.push({ x: p.x, z: p.z, w: 1 + 0.6 * (d / l.path.length), cov: 0, air: false }); }
      for (let d = 0; d < l.air.length; d += 6) { const p = l.air.at(d); this.pts.push({ x: p.x, z: p.z, w: 0.5 + 0.9 * (d / l.air.length), cov: 0, air: true }); }
    }
    const xs = this.pts.map((p) => p.x), zs = this.pts.map((p) => p.z);
    const x0 = Math.min(...xs) - 70, x1 = Math.max(...xs) + 70, z0 = Math.min(...zs) - 70, z1 = Math.max(...zs) + 70;
    for (let x = x0; x <= x1; x += 6) for (let z = z0; z <= z1; z += 6) {
      if (!sim.world.ground.isFree(x, z)) continue;
      const d = distToLanes(lv, x, z);
      if (d < 70) this.cands.push({ x, z, d });
    }
  }

  private gain(c: Cand, range: number, hitsAir: boolean, hitsGround: boolean): number {
    let g = 0;
    const r2 = range * range;
    for (const p of this.pts) if ((p.air ? hitsAir : hitsGround) && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 <= r2) g += p.w / (1 + p.cov);
    return g;
  }

  private bestSpot(type: TowerType): Cand | null {
    const sim = this.sim;
    const range = TOWERS[type].range * 1.05;
    let best: Cand | null = null, bg = 0;
    for (let i = 0; i < 260; i++) {
      const c = this.cands[Math.floor(this.rand() * this.cands.length)];
      if (!c || !sim.canPlace(c.x, c.z).ok) continue;
      let g = this.gain(c, range, TOWERS[type].air, TOWERS[type].ground);
      for (const f of sim.facilities) if (f.active && f.radius > 0 && Math.hypot(f.x - c.x, f.z - c.z) <= f.radius) g *= 1.12;
      if (g > bg) { bg = g; best = c; }
    }
    return best;
  }

  private count(type: TowerType) { return this.sim.towers.filter((t) => t.type === type).length; }

  step(dt: number) {
    const sim = this.sim;
    if (sim.over) return;
    this.timer -= dt;
    for (const e of sim.enemies) { if (e.air) this.seenAir = true; if (e.armor >= 5) this.seenArmor = true; }
    const nw = sim.nextWave();
    if (nw && (nw.summary.drone ?? 0) > 0) this.seenAir = true;
    if (nw && ((nw.summary.tank ?? 0) > 0 || nw.boss)) this.seenArmor = true;
    if (this.timer > 0) return;
    this.timer = 0.4 / this.skill;

    // call next wave
    if (nw && sim.phase !== 'won') {
      const idle = sim.enemies.length === 0;
      const ready = sim.wavesStarted === 0 ? sim.time > 12 / this.skill && sim.towers.length >= 3 : idle || sim.time - this.lastWave > 70 / this.skill;
      if (ready && sim.time - (this.lastWave) > 3) { sim.startWave(); this.lastWave = sim.time; }
    }
    this.hydrant();
    this.spend();
  }

  private hydrant() {
    const sim = this.sim;
    if (!sim.hydrantUnlocked || sim.hydrantCd > 0) return;
    let best: { x: number; z: number; n: number } | null = null;
    for (const e of sim.enemies) {
      let n = 0;
      for (const o of sim.enemies) if (Math.hypot(o.x - e.x, o.z - e.z) < BOOST.hydrant.radius) n += o.type === 'boss' ? 8 : 1;
      if (!best || n > best.n) best = { x: e.x, z: e.z, n };
    }
    if (best && best.n >= 6) sim.castHydrant(best.x, best.z);
  }

  private spend() {
    const sim = this.sim;
    const nw = sim.nextWave();
    // facilities first if they are good value
    for (const f of sim.facilities) {
      if (!this.useFacilities || f.active || sim.money < f.cost + 20) continue;
      let worth = false;
      const near = sim.towers.filter((t) => Math.hypot(t.x - f.x, t.z - f.z) <= f.radius).length;
      switch (f.kind) {
        case 'cafe': case 'school': case 'library': worth = near >= 3 || (near >= 2 && sim.towers.length >= 8); break;
        case 'food': worth = near >= 3 && sim.towers.length >= 6; break;
        case 'police': worth = sim.towers.length >= 5 && this.pts.some((p) => Math.hypot(p.x - f.x, p.z - f.z) < f.radius * 0.7) && sim.money > f.cost + 60; break;
        case 'market': worth = sim.wavesStarted <= 6 && sim.towers.length >= 4 && sim.money >= f.cost + 30; break;
        case 'bank': worth = sim.towers.length >= 8 && sim.money > f.cost + 200; break;
        case 'hospital': worth = sim.lives < sim.maxLives - 2 && sim.towers.length >= 6; break;
        case 'clinic': worth = sim.lives < sim.maxLives - 3 && sim.towers.length >= 6; break;
        case 'fire': worth = sim.towers.length >= 6 && sim.money > f.cost + 80; break;
      }
      if (worth) { sim.activate(f.id); }
    }
    // choose a tower type by deficit
    const total = sim.towers.length + 1;
    const ratios: Record<TowerType, number> = { pulse: 0.3, mortar: 0.2, arc: 0.15, rail: 0.1, frost: 0.08, flak: this.seenAir ? 0.17 : 0 };
    if (!this.seenArmor && sim.wavesStarted < 3) { ratios.rail = 0; ratios.arc = 0.05; }
    let pick: TowerType = 'pulse', bd = -Infinity;
    for (const t of TOWER_ORDER) {
      const d = ratios[t] - this.count(t) / total;
      if (d > bd) { bd = d; pick = t; }
    }
    const nextDrones = nw?.summary.drone ?? 0;
    const needFlak = nextDrones > 0 ? Math.ceil(nextDrones / 5) : 0;
    if (this.count('flak') < needFlak && sim.wavesStarted >= 1) pick = 'flak';
    const w1 = sim.wavesStarted < sim.totalWaves - 1 ? sim.wave(sim.wavesStarted + 1) : null;
    const bossSoon = !!(nw?.boss || w1?.boss);
    if (bossSoon && this.count('rail') < 2 + Math.floor(sim.wavesStarted / 7) && sim.towers.length >= 6) pick = 'rail';
    if (sim.towers.length < 3) pick = 'pulse';
    const want = TOWERS[pick].cost;
    // upgrade when rich or when towers are many
    const up = sim.towers.filter((t) => sim.upgradeCostOf(t) !== null).sort((a, b) => b.kills - a.kills)[0];
    const upCost = up ? sim.upgradeCostOf(up)! : Infinity;
    const target = 3 + Math.floor(sim.wavesStarted * 1.4);
    if (up && sim.towers.length >= target && sim.money >= upCost) { sim.upgrade(up.id); return; }
    if (sim.money >= want) {
      const c = this.bestSpot(pick);
      if (c) {
        const r = sim.place(pick, c.x, c.z);
        if (r.ok) for (const p of this.pts) if ((p.air ? TOWERS[pick].air : true) && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 <= TOWERS[pick].range ** 2) p.cov++;
      }
    }
  }
}
export { ENEMIES };

/** Best first-tower spot: free ground that covers the most lane length near the base, so newcomers get a strong opening. */
export function suggestSpot(sim: Sim): { x: number; z: number } | null {
  const b = sim.level.base;
  const samples: { x: number; z: number }[] = [];
  for (const l of sim.level.lanes) for (let d = Math.max(0, l.path.length - 260); d <= l.path.length; d += 8) samples.push(l.path.at(d));
  let best: { x: number; z: number; s: number } | null = null;
  for (let x = b.x - 200; x <= b.x + 200; x += 8) for (let z = b.z - 200; z <= b.z + 200; z += 8) {
    if (!sim.canPlace(x, z).ok) continue;
    let s = 0;
    for (const p of samples) if ((p.x - x) ** 2 + (p.z - z) ** 2 < 34 * 34) s++;
    s -= Math.hypot(x - b.x, z - b.z) * 0.01;
    if (!best || s > best.s) best = { x, z, s };
  }
  return best;
}

/**
 * A first-time player: uses the suggested spot, then places 5-7 basic Pulse Turrets loosely around it (within ~70 m),
 * starts each wave when the previous one is over, upgrades a little late, and never touches facilities or the hydrant.
 */
export class BeginnerBot {
  private rand: () => number;
  private timer = 0;
  private lastWave = -99;
  private maxTowers: number;
  private anchor: { x: number; z: number } | null;
  /** `sloppy` = metres the player drifts from the suggested spot (a careless first game). */
  constructor(private sim: Sim, seed = 5, sloppy = 0) {
    this.rand = rng(seed * 7919 + 13);
    this.maxTowers = 5 + Math.floor(this.rand() * 3);
    this.anchor = suggestSpot(sim);
    if (this.anchor && sloppy) { const a = this.rand() * Math.PI * 2; this.anchor = { x: this.anchor.x + Math.cos(a) * sloppy, z: this.anchor.z + Math.sin(a) * sloppy }; }
  }
  step(dt: number) {
    const sim = this.sim;
    if (sim.over) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 1.5;
    const nw = sim.nextWave();
    if (nw && sim.towers.length >= 1 && (sim.enemies.length === 0 ? sim.time - this.lastWave > 10 : sim.time - this.lastWave > 100)) { sim.startWave(); this.lastWave = sim.time; }
    if (sim.towers.length < this.maxTowers && sim.money >= TOWERS.pulse.cost) {
      const a = this.anchor ?? sim.level.base;
      for (let i = 0; i < 40; i++) {
        const r = 12 + this.rand() * 58, ang = this.rand() * Math.PI * 2;
        const x = Math.round((a.x + Math.cos(ang) * r) / 4) * 4, z = Math.round((a.z + Math.sin(ang) * r) / 4) * 4;
        if (sim.canPlace(x, z).ok) { sim.place('pulse', x, z); return; }
      }
      return;
    }
    // drones slipping through: the defeat hint says to build anti-air, so a reader does
    if ((sim.leakBy.drone ?? 0) > 0 && sim.towers.filter((t) => t.type === 'flak').length < 2 && sim.money >= TOWERS.flak.cost) {
      const a = this.anchor ?? sim.level.base;
      for (let i = 0; i < 40; i++) {
        const r = 12 + this.rand() * 58, ang = this.rand() * Math.PI * 2;
        const x = Math.round((a.x + Math.cos(ang) * r) / 4) * 4, z = Math.round((a.z + Math.sin(ang) * r) / 4) * 4;
        if (sim.canPlace(x, z).ok) { sim.place('flak', x, z); return; }
      }
    }
    // once cash piles up, a curious player tries one of the other towers (up to 3)
    if (sim.towers.length >= this.maxTowers && sim.towers.length < this.maxTowers + 3 && sim.wavesStarted >= 4 && sim.money > 260) {
      const type = (['rail', 'arc', 'mortar', 'frost'] as TowerType[])[Math.floor(this.rand() * 4)];
      const a = this.anchor ?? sim.level.base;
      for (let i = 0; i < 40 && sim.money >= TOWERS[type].cost; i++) {
        const r = 12 + this.rand() * 58, ang = this.rand() * Math.PI * 2;
        const x = Math.round((a.x + Math.cos(ang) * r) / 4) * 4, z = Math.round((a.z + Math.sin(ang) * r) / 4) * 4;
        if (sim.canPlace(x, z).ok) { sim.place(type, x, z); return; }
      }
    }
    if (sim.towers.length >= this.maxTowers && sim.wavesStarted >= 2) {
      const up = sim.towers.filter((t) => sim.upgradeCostOf(t) !== null).sort((x, y) => x.level - y.level)[0];
      if (up && sim.money >= sim.upgradeCostOf(up)!) sim.upgrade(up.id);
    }
  }
}
