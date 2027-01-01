import { describe, expect, it } from 'vitest';
import { run, tinySim } from './helpers';
import { TOWERS, BOOST } from '../src/core/defs';
import type { FacilityRaw } from '../src/core/types';

const fac = (k: FacilityRaw['k'], x: number, z: number, id = k + x): FacilityRaw => ({ id, k, n: k + ' test', x, z });

describe('economy', () => {
  it('builds, upgrades and sells towers with correct money', () => {
    const sim = tinySim();
    const r = sim.place('pulse', 100, 20);
    expect(r.ok).toBe(true);
    expect(sim.money).toBe(1000 - TOWERS.pulse.cost);
    const t = r.tower!;
    const up = sim.upgradeCostOf(t)!;
    expect(sim.upgrade(t.id).ok).toBe(true);
    expect(t.level).toBe(2);
    expect(sim.money).toBe(1000 - TOWERS.pulse.cost - up);
    const refund = sim.sellValue(t);
    expect(refund).toBe(Math.round((TOWERS.pulse.cost + up) * 0.7));
    sim.sell(t.id);
    expect(sim.towers.length).toBe(0);
  });
  it('rejects invalid placements', () => {
    const sim = tinySim();
    expect(sim.place('pulse', 100, 0).ok).toBe(false); // on the road
    expect(sim.place('pulse', 100, 200).ok).toBe(false); // too far from lane
    expect(sim.place('pulse', 100, 20).ok).toBe(true);
    expect(sim.place('pulse', 102, 20).ok).toBe(false); // too close
    sim.money = 10;
    expect(sim.place('rail', 150, 20).ok).toBe(false);
  });
  it('caps upgrades at max level', () => {
    const sim = tinySim();
    const t = sim.place('pulse', 100, 20).tower!;
    sim.upgrade(t.id); sim.upgrade(t.id);
    expect(sim.upgrade(t.id).ok).toBe(false);
  });
});

describe('combat', () => {
  it('a pulse turret kills a bot that walks past', () => {
    const sim = tinySim();
    sim.place('pulse', 100, 20);
    sim.place('pulse', 110, 20);
    sim.startWave();
    run(sim, 60);
    expect(sim.kills).toBeGreaterThan(0);
  });
  it('leaks cost lives and can lose the game', () => {
    const sim = tinySim([], { lives: 3 });
    for (let i = 0; i < 6 && !sim.over; i++) { sim.startWave(); run(sim, 60); }
    expect(sim.lives).toBe(0);
    expect(sim.phase).toBe('lost');
  });
  it('wins after clearing every wave', () => {
    const sim = tinySim([], { waves: 2 });
    for (let x = 60; x < 400; x += 30) { sim.place('pulse', x, 18); sim.place('arc', x + 10, -18); }
    sim.startWave(); run(sim, 200);
    sim.startWave(); run(sim, 200);
    expect(sim.phase).toBe('won');
    expect(sim.stars).toBeGreaterThan(0);
  });
  it('mortar shells splash multiple ground enemies', () => {
    const sim = tinySim();
    sim.place('mortar', 200, 25);
    sim.startWave();
    run(sim, 45);
    expect(sim.kills + sim.enemies.filter((e) => e.hp < e.maxHp).length).toBeGreaterThan(0);
  });
  it('ground-only towers ignore drones; flak hits them', () => {
    const sim = tinySim([], { waves: 6 });
    // spawn a drone by hand
    (sim as any).spawn('drone', 0, 0, 1);
    sim.place('mortar', 200, 25);
    run(sim, 3);
    const d = sim.enemies.find((e) => e.type === 'drone')!;
    expect(d.hp).toBe(d.maxHp);
    sim.place('flak', 150, 25);
    run(sim, 30);
    expect(sim.enemies.find((e) => e.type === 'drone')).toBeUndefined();
    expect(sim.kills).toBe(1);
  });
  it('frost slows enemies', () => {
    const sim = tinySim();
    sim.place('frost', 100, 20);
    (sim as any).spawn('bot', 0, 0, 1);
    run(sim, 8);
    const e = sim.enemies[0];
    expect(e.slow).toBeGreaterThan(0);
  });
});

describe('real-world facility boosts', () => {
  it('coffee shops speed up nearby towers after activation', () => {
    const sim = tinySim([fac('cafe', 100, 40)]);
    const near = sim.place('pulse', 100, 20).tower!;
    const far = sim.place('pulse', 300, 20).tower!;
    expect(near.rateMult).toBe(1);
    expect(sim.activate('cafe100').ok).toBe(true);
    expect(near.rateMult).toBeCloseTo(1 + BOOST.cafeRate);
    expect(far.rateMult).toBe(1);
  });
  it('activation costs money and cannot repeat', () => {
    const sim = tinySim([fac('cafe', 100, 40)]);
    sim.money = 10;
    expect(sim.activate('cafe100').ok).toBe(false);
    sim.money = 500;
    expect(sim.activate('cafe100').ok).toBe(true);
    expect(sim.activate('cafe100').ok).toBe(false);
  });
  it('libraries discount upgrades and extend range', () => {
    const sim = tinySim([fac('library', 100, 40)]);
    const t = sim.place('pulse', 100, 20).tower!;
    const before = sim.upgradeCostOf(t)!;
    sim.activate('library100');
    expect(sim.upgradeCostOf(t)!).toBeLessThan(before);
    expect(t.rangeMult).toBeGreaterThan(1);
  });
  it('supermarkets pay income over time', () => {
    const sim = tinySim([fac('market', 100, 40)]);
    sim.activate('market100');
    const m = sim.money;
    run(sim, 10);
    expect(sim.money - m).toBeGreaterThanOrEqual(25);
  });
  it('banks pay a bonus when a wave is cleared, clinics heal the base', () => {
    const build = (withFac: boolean) => {
      const sim = tinySim(withFac ? [fac('bank', 100, 40), fac('clinic', 120, 40)] : [fac('bank', 100, 40), fac('clinic', 120, 40)], { waves: 3 });
      sim.money = 99999;
      for (let x = 60; x < 400; x += 30) { sim.place('pulse', x, 18); sim.place('arc', x + 10, -18); }
      if (withFac) { sim.activate('bank100'); sim.activate('clinic120'); }
      sim.lives = 5;
      sim.money = 0;
      sim.startWave();
      return sim;
    };
    const a = build(true), b = build(false);
    run(a, 150); run(b, 150);
    expect(a.wavesCleared).toBe(1); expect(b.wavesCleared).toBe(1);
    expect(a.money - b.money).toBe(BOOST.bankPerWave);
    expect(a.lives - b.lives).toBe(1);
  });
  it('hospitals regenerate base lives', () => {
    const sim = tinySim([fac('hospital', 100, 40)]);
    sim.activate('hospital100');
    sim.lives = 3;
    run(sim, BOOST.hospitalInterval * 2 + 1);
    expect(sim.lives).toBe(5);
  });
  it('police slow enemies inside the zone', () => {
    const base = tinySim();
    const pol = tinySim([fac('police', 200, 30)]);
    pol.activate('police200');
    (base as any).spawn('bot', 0, 0, 1); (pol as any).spawn('bot', 0, 0, 1);
    run(base, 25); run(pol, 25);
    expect(pol.enemies[0].dist).toBeLessThan(base.enemies[0].dist);
  });
  it('restaurants raise kill bounty for towers in range', () => {
    const sim = tinySim([fac('food', 100, 30)]);
    sim.place('pulse', 100, 20);
    sim.activate('food100');
    expect(sim.towers[0].bountyMult).toBeCloseTo(1 + BOOST.foodBounty);
  });
  it('fire station unlocks the hydrant blast with a cooldown', () => {
    const sim = tinySim([fac('fire', 100, 40)]);
    expect(sim.castHydrant(200, 0)).toBe(false);
    sim.activate('fire100');
    (sim as any).spawn('bot', 0, 0, 1);
    const e = sim.enemies[0]; e.dist = 100; e.x = 100; e.z = 0;
    expect(sim.castHydrant(100, 0)).toBe(true);
    expect(sim.enemies.length === 0 || sim.enemies[0].hp < sim.enemies[0].maxHp).toBe(true);
    expect(sim.castHydrant(100, 0)).toBe(false);
    run(sim, BOOST.hydrant.cooldown + 1);
    expect(sim.castHydrant(100, 0)).toBe(true);
  });
});
