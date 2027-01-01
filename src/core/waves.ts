import { ENEMIES, type EnemyType } from './defs';
import type { LevelDef } from './levels';

export interface SpawnEntry { t: number; type: EnemyType; lane: number }
export interface WaveDef { index: number; entries: SpawnEntry[]; bonus: number; hpMult: number; summary: Partial<Record<EnemyType, number>>; boss: boolean }

/** mulberry32 */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Level difficulty scaling eases in over the first 10 waves so early waves are fair on every level. */
export function ramp(scale: number, w: number): number { return 1 + (scale - 1) * Math.min(1, w / 10); }

export function waveHpMult(level: LevelDef, w: number): number {
  const base = ramp(level.hpScale, w) * (1 + 0.07 * w + 0.008 * w * w);
  return level.endless ? base * Math.pow(1.06, Math.max(0, w - 12)) : base;
}

const UNLOCK: Record<EnemyType, number> = { bot: 0, scooter: 1, drone: 2, tank: 4, carrier: 6, boss: 99 };

/** Deterministic wave generator: budget-based composition with themed waves and bosses every 10th wave (and the final wave). */
export function generateWave(level: LevelDef, w: number, laneCount: number): WaveDef {
  const r = rng(level.seed * 1000 + w * 7919);
  const budget = ramp(level.budgetScale, w) * (48 + 20 * w + 1.9 * w * w);
  const last = !level.endless && w === level.waves - 1;
  const boss = level.gentle ? last : (w + 1) % 10 === 0 || (last && level.waves >= 10);
  const unlock = level.gentle ? { ...UNLOCK, scooter: 3, drone: 4, tank: 7, carrier: 10 } : UNLOCK;
  const pool = (Object.keys(UNLOCK) as EnemyType[]).filter((t) => t !== 'boss' && unlock[t] <= w);
  // pick 1..3 featured types with weights
  const themes: EnemyType[][] = [];
  const mk = () => {
    const n = Math.min(pool.length, 1 + Math.floor(r() * 2.4));
    const pick: EnemyType[] = [];
    const copy = pool.slice();
    for (let i = 0; i < n; i++) pick.push(copy.splice(Math.floor(r() * copy.length), 1)[0]);
    return pick;
  };
  themes.push(mk());
  // make sure newly unlocked types show up early
  for (const t of pool) if (unlock[t] === w && !themes[0].includes(t)) themes[0].push(t);
  const feat = themes[0];
  let spend = boss ? budget * 0.55 : budget;
  const entries: SpawnEntry[] = [];
  const summary: Partial<Record<EnemyType, number>> = {};
  let t = 0;
  const gap = Math.max(0.45, 1.5 - w * 0.04);
  let laneCursor = Math.floor(r() * laneCount);
  const add = (type: EnemyType, n: number, g: number, start: number) => {
    for (let i = 0; i < n; i++) {
      entries.push({ t: start + i * g, type, lane: (laneCursor++) % laneCount });
      summary[type] = (summary[type] ?? 0) + 1;
    }
    return start + n * g;
  };
  // split budget among featured types
  const shares = feat.map(() => 0.5 + r());
  const sum = shares.reduce((a, b) => a + b, 0);
  for (let i = 0; i < feat.length; i++) {
    const type = feat[i];
    const n = Math.max(1, Math.round((spend * shares[i] / sum) / ENEMIES[type].threat));
    const g = type === 'tank' || type === 'carrier' ? gap * 2.2 : type === 'scooter' ? gap * 0.6 : type === 'drone' ? gap * 1.1 : gap;
    t = add(type, n, g, i === 0 ? 0 : t * 0.35 + 1);
  }
  if (boss) {
    const bosses = (last && level.waves >= 15 ? 2 : 1) + (level.endless ? Math.floor(w / 20) : 0);
    const bt = Math.max(t * 0.5, 3);
    for (let i = 0; i < bosses; i++) { entries.push({ t: bt + i * 8, type: 'boss', lane: (laneCursor++) % laneCount }); summary.boss = (summary.boss ?? 0) + 1; }
  }
  entries.sort((a, b) => a.t - b.t);
  const bonus = Math.round((22 + w * 4) * level.rewardScale);
  return { index: w, entries, bonus, hpMult: waveHpMult(level, w), summary, boss };
}
