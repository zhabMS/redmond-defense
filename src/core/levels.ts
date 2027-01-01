export interface LevelDef {
  id: number; name: string; blurb: string;
  base: { x: number; z: number; name: string };
  spawns: { x: number; z: number; name: string }[];
  waves: number; startMoney: number; lives: number;
  hpScale: number; rewardScale: number; budgetScale: number; seed: number;
  /** Extra cost to make facilities matter more/less. */
  facilityCostScale: number;
  endless?: boolean;
  /** Beginner level: trims long lanes, delays armor and keeps the boss for the final wave. */
  gentle?: boolean;
  maxLane?: number;
}

export const LEVELS: LevelDef[] = [
  {
    id: 1, name: 'City Hall Stand', blurb: 'Two lanes converge on Redmond City Hall. A gentle start.',
    base: { x: -599, z: -682, name: 'Redmond City Hall' },
    spawns: [{ x: -124, z: -1213, name: 'North Gate' }, { x: -998, z: -1026, name: 'West Gate' }],
    waves: 12, startMoney: 420, lives: 25, hpScale: 0.85, rewardScale: 1.1, budgetScale: 0.75, seed: 11, facilityCostScale: 1, gentle: true, maxLane: 480,
  },
  {
    id: 2, name: 'Town Center Siege', blurb: 'Three lanes close in on Redmond Town Center. Enemies come in from the highway.',
    base: { x: 183, z: 277, name: 'Redmond Town Center' },
    spawns: [{ x: -124, z: -1213, name: 'North Gate' }, { x: 1105, z: 312, name: 'East Gate' }, { x: -847, z: 744, name: 'Southwest Gate' }],
    waves: 16, startMoney: 380, lives: 20, hpScale: 1.6, rewardScale: 1, budgetScale: 2.0, seed: 23, facilityCostScale: 1,
  },
  {
    id: 3, name: 'Rush Hour', blurb: 'Four lanes. The whole invasion arrives at once in the heart of downtown.',
    base: { x: -140, z: -557, name: 'Downtown Redmond' },
    spawns: [{ x: -124, z: -1213, name: 'North Gate' }, { x: -998, z: -1026, name: 'West Gate' }, { x: 1120, z: -197, name: 'East Gate' }, { x: 126, z: 506, name: 'South Gate' }],
    waves: 20, startMoney: 420, lives: 20, hpScale: 1.8, rewardScale: 1, budgetScale: 2.6, seed: 37, facilityCostScale: 1,
  },
  {
    id: 4, name: 'Endless Rush', blurb: 'No finish line. Survive as many waves as you can around Redmond City Hall. Bosses every 10 waves.',
    base: { x: -599, z: -682, name: 'Redmond City Hall' },
    spawns: [{ x: -124, z: -1213, name: 'North Gate' }, { x: -998, z: -1026, name: 'West Gate' }, { x: 126, z: 506, name: 'South Gate' }],
    waves: 9999, startMoney: 450, lives: 25, hpScale: 1.0, rewardScale: 1, budgetScale: 1.0, seed: 51, facilityCostScale: 1, endless: true,
  },
];
