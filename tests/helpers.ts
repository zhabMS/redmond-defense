import { readFileSync } from 'node:fs';
import type { MapRaw, FacilityRaw } from '../src/core/types';
import { buildWorld, buildLevel } from '../src/core/world';
import { Sim } from '../src/core/sim';
import type { LevelDef } from '../src/core/levels';

export function realMap(): MapRaw { return JSON.parse(readFileSync('public/map.json', 'utf8')); }

export const TEST_LEVEL: LevelDef = {
  id: 99, name: 'Test', blurb: '', base: { x: 400, z: 0, name: 'Base' }, spawns: [{ x: 0, z: 0, name: 'S' }],
  waves: 5, startMoney: 1000, lives: 10, hpScale: 1, rewardScale: 1, budgetScale: 1, seed: 1, facilityCostScale: 1,
};

/** A straight 400 m road with open ground on both sides. */
export function tinyMap(facilities: FacilityRaw[] = []): MapRaw {
  return {
    v: 1, source: 'test', origin: { lat: 0, lon: 0 }, bounds: { minX: -200, maxX: 700, minZ: -300, maxZ: 300 },
    roads: [{ k: 'primary', p: [0, 0, 100, 0, 200, 0, 300, 0, 400, 0] }], buildings: [], areas: [], waterways: [], rails: [], facilities,
  };
}
export function tinySim(facilities: FacilityRaw[] = [], def: Partial<LevelDef> = {}) {
  const map = tinyMap(facilities);
  const world = buildWorld(map);
  const level = buildLevel(map, world.graph, { ...TEST_LEVEL, ...def });
  const sim = new Sim(world, level);
  sim.recordEvents = false;
  return sim;
}
export function run(sim: Sim, seconds: number, dt = 0.05) { for (let t = 0; t < seconds && !sim.over; t += dt) sim.update(dt); }
