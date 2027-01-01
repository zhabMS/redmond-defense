// Headless balance harness: a scripted player plays each level at high speed.
// Usage: npx tsx scripts/balance.ts [levelId] [skill] [seed]
import { readFileSync } from 'node:fs';
import { buildWorld, buildLevel } from '../src/core/world';
import { Sim, SIM_DT } from '../src/core/sim';
import { Bot, BeginnerBot } from '../src/core/bot';
import { LEVELS } from '../src/core/levels';
import type { MapRaw } from '../src/core/types';

const map: MapRaw = JSON.parse(readFileSync('public/map.json', 'utf8'));
const world = buildWorld(map);
const only = process.argv[2] ? Number(process.argv[2]) : 0;
const skill = process.argv[3] ? Number(process.argv[3]) : 1;
const seed0 = process.argv[4] ? Number(process.argv[4]) : 5;
const nSeeds = process.argv[5] ? Number(process.argv[5]) : 1;
const useFac = process.argv[6] !== 'nofac';
for (const def of LEVELS) {
  if (only && def.id !== only) continue;
  const level = buildLevel(map, world.graph, def);
  const summary: string[] = [];
  let wins = 0;
  for (let seed = seed0; seed < seed0 + nSeeds; seed++) {
    const sim = new Sim(world, level);
    sim.recordEvents = false;
    const bot = skill < 0 ? new BeginnerBot(sim, seed, Number(process.env.SLOPPY ?? 0)) : new Bot(sim, skill, seed, useFac);
    const log: string[] = [];
    let lastW = 0;
    while (!sim.over && sim.time < 2400) {
      bot.step(SIM_DT);
      sim.update(SIM_DT);
      if (sim.wavesCleared !== lastW) {
        lastW = sim.wavesCleared;
        log.push(`w${lastW}: lives ${sim.lives} ${Math.round(sim.money)} towers ${sim.towers.length} fac ${sim.facilities.filter((f) => f.active).length}`);
      }
    }
    if (sim.phase === 'won') wins++;
    summary.push(`${sim.phase === 'won' ? 'W' : 'L'}${sim.phase === 'won' ? sim.lives : sim.wavesCleared}`);
    if (nSeeds === 1) {
      console.log(`== L${def.id} ${def.name}: ${sim.phase} after ${Math.round(sim.time)}s, waves ${sim.wavesCleared}/${def.waves}, lives ${sim.lives}, stars ${sim.stars}, score ${sim.score}`);
      console.log('leaks', JSON.stringify(sim.leakBy), 'kills', sim.kills);
      console.log(level.lanes.map((l) => `${l.name} ${Math.round(l.path.length)}m`).join(', '));
      console.log(log.join('\n'));
    }
  }
  if (nSeeds > 1) console.log(`L${def.id} ${def.name}: ${wins}/${nSeeds} wins  [${summary.join(' ')}]  (W<lives left> / L<waves cleared>)`);
}
