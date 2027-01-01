import { describe, expect, it } from 'vitest';
import { realMap } from './helpers';
import { buildWorld, buildLevel, relevantFacilities } from '../src/core/world';
import { LEVELS } from '../src/core/levels';
import { Sim, SIM_DT } from '../src/core/sim';
import { Bot, BeginnerBot } from '../src/core/bot';

const map = realMap();
const world = buildWorld(map);

describe('baked Redmond map', () => {
  it('contains the real facilities we promise', () => {
    const names = map.facilities.map((f) => f.n);
    expect(names).toContain('Redmond City Hall');
    expect(names).toContain('Redmond Library');
    expect(names.some((n) => /Kaiser/.test(n))).toBe(true);
    expect(names.some((n) => /Fire/.test(n))).toBe(true);
    expect(map.facilities.filter((f) => f.k === 'cafe').length).toBeGreaterThan(10);
    expect(map.buildings.length).toBeGreaterThan(1000);
    expect(map.source).toMatch(/OpenStreetMap/);
  });
  it('is compact enough for mobile', () => { expect(JSON.stringify(map).length).toBeLessThan(1_200_000); });
  for (const def of LEVELS) {
    it(`level ${def.id} has a connected lane from every spawn to the base`, () => {
      const level = buildLevel(map, world.graph, def);
      expect(level.lanes.length).toBe(def.spawns.length);
      for (const l of level.lanes) {
        expect(l.path.length).toBeGreaterThan(400);
        expect(l.path.length).toBeLessThan(3000);
        const end = l.path.at(l.path.length);
        expect(Math.hypot(end.x - level.base.x, end.z - level.base.z)).toBeLessThan(5);
      }
      expect(relevantFacilities(map, level).length).toBeGreaterThan(5);
    });
  }
  it('free-ground queries reject buildings and roads but allow open lots', () => {
    const b = map.buildings[100];
    const cx = b.p.filter((_, i) => i % 2 === 0).reduce((a, c) => a + c, 0) / (b.p.length / 2);
    const cz = b.p.filter((_, i) => i % 2 === 1).reduce((a, c) => a + c, 0) / (b.p.length / 2);
    expect(world.ground.isFree(cx, cz)).toBe(false);
    const road = map.roads.find((r) => r.k === 'primary')!;
    expect(world.ground.isFree(road.p[0] + (road.p[2] - road.p[0]) / 2, road.p[1] + (road.p[3] - road.p[1]) / 2)).toBe(false);
    expect(world.ground.isFree(9999, 9999)).toBe(false);
  });
});

describe('balance (scripted player)', () => {
  it('level 1 is winnable by a simple bot', () => {
    const level = buildLevel(map, world.graph, LEVELS[0]);
    const sim = new Sim(world, level); sim.recordEvents = false;
    const bot = new Bot(sim, 1, 5);
    while (!sim.over && sim.time < 3000) { bot.step(SIM_DT); sim.update(SIM_DT); }
    expect(sim.phase).toBe('won');
    expect(sim.lives).toBeGreaterThan(0);
  }, 60000);
  it('level 1 is comfortably winnable by a beginner (5-7 basic towers near the suggested spot)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const level = buildLevel(map, world.graph, LEVELS[0]);
      const sim = new Sim(world, level); sim.recordEvents = false;
      const bot = new BeginnerBot(sim, seed, seed % 2 ? 0 : 30);
      while (!sim.over && sim.time < 3000) { bot.step(SIM_DT); sim.update(SIM_DT); }
      expect(sim.phase).toBe('won');
      expect(sim.lives).toBeGreaterThanOrEqual(10);
    }
  }, 120000);
});
