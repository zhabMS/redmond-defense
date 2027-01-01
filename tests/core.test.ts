import { describe, expect, it } from 'vitest';
import { buildGraph, nearestNode, shortestPath } from '../src/core/graph';
import { Path, smoothPolyline } from '../src/core/path';
import { pointInPoly, distSqToSegment } from '../src/core/geometry';
import { applyArmor, stackBonus, towerStats, TOWERS, upgradeCost } from '../src/core/defs';
import { generateWave, rng, waveHpMult } from '../src/core/waves';
import { LEVELS } from '../src/core/levels';

describe('graph & pathing', () => {
  const roads = [
    { k: 'primary', p: [0, 0, 100, 0, 200, 0] },
    { k: 'residential', p: [0, 0, 0, 100, 200, 100, 200, 0] }, // long way round
    { k: 'footway', p: [0, 0, 200, 0] }, // footways are not drivable
  ];
  const g = buildGraph(roads);
  it('builds nodes only from drivable roads and shares intersections', () => {
    expect(g.nodes.length).toBe(5);
    expect(g.adj.reduce((a, e) => a + e.length, 0)).toBe(10);
  });
  it('finds the shortest path', () => {
    const a = nearestNode(g, 0, 0), b = nearestNode(g, 200, 0);
    const p = shortestPath(g, a, b)!;
    expect(p.map((i) => [g.nodes[i].x, g.nodes[i].z])).toEqual([[0, 0], [100, 0], [200, 0]]);
  });
  it('honours edge penalties to produce alternative lanes', () => {
    const a = nearestNode(g, 0, 0), b = nearestNode(g, 200, 0);
    const p = shortestPath(g, a, b, (_u, v) => (g.nodes[v].x === 100 && g.nodes[v].z === 0 ? 1000 : 0))!;
    expect(p.length).toBe(4);
  });
  it('returns null when unreachable', () => {
    const g2 = buildGraph([{ k: 'primary', p: [0, 0, 10, 0] }, { k: 'primary', p: [50, 0, 60, 0] }]);
    expect(shortestPath(g2, 0, 3)).toBeNull();
  });
  it('samples a path by distance', () => {
    const p = new Path([0, 0, 10, 0, 10, 10]);
    expect(p.length).toBeCloseTo(20);
    expect(p.at(5).x).toBeCloseTo(5);
    const q = p.at(15); expect(q.x).toBeCloseTo(10); expect(q.z).toBeCloseTo(5);
    expect(p.at(999).z).toBeCloseTo(10);
  });
  it('smoothing keeps endpoints', () => {
    const s = smoothPolyline([0, 0, 10, 0, 10, 10]);
    expect([s[0], s[1], s[s.length - 2], s[s.length - 1]]).toEqual([0, 0, 10, 10]);
  });
});

describe('geometry', () => {
  it('point in polygon', () => {
    const sq = [0, 0, 10, 0, 10, 10, 0, 10];
    expect(pointInPoly(5, 5, sq)).toBe(true);
    expect(pointInPoly(15, 5, sq)).toBe(false);
  });
  it('segment distance', () => { expect(Math.sqrt(distSqToSegment(5, 3, 0, 0, 10, 0))).toBeCloseTo(3); });
});

describe('damage & boosts maths', () => {
  it('armor reduces damage but never below 25%', () => {
    expect(applyArmor(10, 4)).toBe(6);
    expect(applyArmor(10, 20)).toBe(2.5);
    expect(applyArmor(100, 8, 0.75)).toBe(98);
  });
  it('stacking has diminishing returns', () => {
    expect(stackBonus([0.25])).toBeCloseTo(0.25);
    expect(stackBonus([0.25, 0.25])).toBeCloseTo(0.4);
    expect(stackBonus([0.25, 0.25, 0.25])).toBeCloseTo(0.25 * (1 + 0.6 + 0.36));
  });
  it('towers scale with level', () => {
    const d = TOWERS.pulse;
    expect(towerStats(d, 3).dmg).toBeGreaterThan(towerStats(d, 1).dmg * 2);
    expect(towerStats(d, 2).range).toBeGreaterThan(d.range);
    expect(upgradeCost(d, 3)).toBeGreaterThan(upgradeCost(d, 2));
  });
});

describe('waves', () => {
  const lv = LEVELS[0];
  it('is deterministic', () => { expect(generateWave(lv, 4, 2)).toEqual(generateWave(lv, 4, 2)); });
  it('gets harder over time', () => {
    const total = (w: number) => { const g = generateWave(lv, w, 2); return g.entries.length * g.hpMult; };
    expect(total(8)).toBeGreaterThan(total(1) * 2);
    expect(waveHpMult(lv, 10)).toBeGreaterThan(waveHpMult(lv, 0));
  });
  it('introduces enemy types gradually, with bosses on wave 10', () => {
    for (let w = 0; w < 2; w++) expect(generateWave(lv, w, 2).summary.drone ?? 0).toBe(0);
    expect(generateWave(lv, 3, 2).summary.tank ?? 0).toBe(0);
    expect(generateWave(LEVELS[1], 9, 2).summary.boss).toBe(1);
    expect(generateWave(lv, 3, 2).boss).toBe(false);
  });
  it('level 1 is gentle: no armor before wave 7, boss only on the final wave', () => {
    const l1 = LEVELS[0];
    for (let w = 0; w < 6; w++) expect(generateWave(l1, w, 2).summary.tank ?? 0).toBe(0);
    expect(generateWave(l1, 9, 2).boss).toBe(false);
    expect(generateWave(l1, l1.waves - 1, 2).boss).toBe(true);
  });
  it('distributes enemies across lanes', () => {
    const lanes = new Set(generateWave(LEVELS[2], 6, 4).entries.map((e) => e.lane));
    expect(lanes.size).toBeGreaterThan(2);
  });
  it('rng is seedable', () => { const a = rng(3), b = rng(3); expect(a()).toBe(b()); });
});

import { loadSave, recordResult } from '../src/save';
describe('save data', () => {
  it('records best score and unlocks the next level only on a win', () => {
    const s = { unlocked: 1, best: {} as Record<number, { score: number; stars: number }>, muted: false, tutorial: false };
    expect(recordResult(s, 1, 500, 0, false, 4)).toBe(true);
    expect(s.unlocked).toBe(1);
    expect(recordResult(s, 1, 400, 2, true, 4)).toBe(false);
    expect(s.best[1]).toEqual({ score: 500, stars: 2 });
    expect(s.unlocked).toBe(2);
    recordResult(s, 4, 100, 0, true, 4);
    expect(s.unlocked).toBe(2);
  });
  it('falls back to defaults when storage is unavailable', () => {
    const s = loadSave();
    expect(s.unlocked).toBeGreaterThanOrEqual(1);
  });
});

describe('endless mode', () => {
  it('never runs out of waves and keeps getting harder', () => {
    const lv = LEVELS.find((l) => l.endless)!;
    const a = generateWave(lv, 30, 3), b = generateWave(lv, 60, 3);
    expect(b.hpMult).toBeGreaterThan(a.hpMult * 2);
    expect(b.entries.length).toBeGreaterThan(a.entries.length);
    expect(generateWave(lv, 19, 3).summary.boss).toBeGreaterThanOrEqual(1);
  });
});
