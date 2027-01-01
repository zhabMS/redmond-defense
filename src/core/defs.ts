import type { FacilityKind } from './types';

export type TowerType = 'pulse' | 'mortar' | 'arc' | 'rail' | 'frost' | 'flak';
export type EnemyType = 'bot' | 'scooter' | 'tank' | 'drone' | 'carrier' | 'boss';
export type TargetMode = 'first' | 'last' | 'strong' | 'close';

export interface TowerDef {
  id: TowerType; name: string; icon: string; color: number; cost: number; tagline: string; detail: string;
  range: number; dmg: number; rate: number; // shots per second
  ground: boolean; air: boolean; airMult: number; groundMult: number;
  splash?: number; chain?: number; chainRange?: number; slow?: number; slowDur?: number; pierce?: number; flight?: number; pulse?: boolean; beam?: boolean;
}

export const MAX_TOWER_LEVEL = 3;

export const TOWERS: Record<TowerType, TowerDef> = {
  pulse: {
    id: 'pulse', name: 'Pulse Turret', icon: '🔫', color: 0x3b82f6, cost: 60, tagline: 'Cheap, fast, hits air & ground',
    detail: 'A reliable all-rounder. Weak against armor.',
    range: 40, dmg: 9, rate: 2.4, ground: true, air: true, airMult: 1, groundMult: 1,
  },
  mortar: {
    id: 'mortar', name: 'Mortar', icon: '💣', color: 0xf97316, cost: 140, tagline: 'Splash damage, ground only',
    detail: 'Lobs shells that lead the target and explode for area damage. Great against crowds and armor.',
    range: 52, dmg: 34, rate: 0.62, ground: true, air: false, airMult: 0, groundMult: 1, splash: 11, flight: 0.9,
  },
  arc: {
    id: 'arc', name: 'Arc Coil', icon: '⚡', color: 0xa855f7, cost: 170, tagline: 'Chain lightning',
    detail: 'Lightning jumps between up to 4 nearby enemies. Ignores half of armor.',
    range: 36, dmg: 17, rate: 1.05, ground: true, air: true, airMult: 1, groundMult: 1, chain: 3, chainRange: 17, pierce: 0.5, beam: true,
  },
  rail: {
    id: 'rail', name: 'Railgun', icon: '🎯', color: 0xef4444, cost: 260, tagline: 'Long range, pierces armor',
    detail: 'Slow, huge damage in a line. Ignores 75% of armor. The boss-killer.',
    range: 95, dmg: 130, rate: 0.34, ground: true, air: true, airMult: 1, groundMult: 1, pierce: 0.75, beam: true,
  },
  frost: {
    id: 'frost', name: 'Cryo Pylon', icon: '❄️', color: 0x22d3ee, cost: 110, tagline: 'Slows everything in range',
    detail: 'Pulses a freezing wave that slows all enemies in range. Stacks well with slow-hitters behind it.',
    range: 34, dmg: 3, rate: 0.9, ground: true, air: true, airMult: 1, groundMult: 1, slow: 0.4, slowDur: 1.6, pulse: true,
  },
  flak: {
    id: 'flak', name: 'Skyhook AA', icon: '🚀', color: 0x10b981, cost: 150, tagline: 'Shreds drones',
    detail: 'Triple damage against flying enemies, feeble against ground.',
    range: 60, dmg: 15, rate: 2.0, ground: true, air: true, airMult: 3, groundMult: 0.35, splash: 6, flight: 0.35,
  },
};
export const TOWER_ORDER: TowerType[] = ['pulse', 'mortar', 'arc', 'rail', 'frost', 'flak'];

export interface TowerStats { range: number; dmg: number; rate: number; chain: number; slow: number; splash: number }
export function towerStats(def: TowerDef, level: number): TowerStats {
  const l = level - 1;
  return {
    range: def.range * (1 + 0.07 * l),
    dmg: def.dmg * Math.pow(1.6, l),
    rate: def.rate * Math.pow(1.12, l),
    chain: (def.chain ?? 0) + (level >= 3 ? 1 : 0),
    slow: def.slow ? Math.min(0.7, def.slow + 0.08 * l) : 0,
    splash: def.splash ? def.splash * (1 + 0.1 * l) : 0,
  };
}
export function upgradeCost(def: TowerDef, toLevel: number): number {
  return Math.round(def.cost * (toLevel === 2 ? 0.8 : 1.3));
}

export interface EnemyDef {
  id: EnemyType; name: string; icon: string; hp: number; speed: number; armor: number; reward: number; leak: number; air: boolean; threat: number; size: number; slowResist: number; desc: string; spawnOnDeath?: { type: EnemyType; n: number };
}
export const ENEMIES: Record<EnemyType, EnemyDef> = {
  bot: { id: 'bot', name: 'Delivery Bot', icon: '🤖', hp: 40, speed: 11, armor: 0, reward: 8, leak: 1, air: false, threat: 10, size: 1, slowResist: 0, desc: 'Basic rogue delivery bot.' },
  scooter: { id: 'scooter', name: 'Scooter Bot', icon: '🛴', hp: 26, speed: 19, armor: 0, reward: 7, leak: 1, air: false, threat: 9, size: 0.9, slowResist: 0, desc: 'Fast and fragile.' },
  tank: { id: 'tank', name: 'Armored Hauler', icon: '🚛', hp: 200, speed: 6.5, armor: 5, reward: 16, leak: 2, air: false, threat: 42, size: 1.5, slowResist: 0.2, desc: 'Slow, heavy armor. Weak shots barely scratch it.' },
  drone: { id: 'drone', name: 'Drone', icon: '🛸', hp: 58, speed: 13, armor: 0, reward: 9, leak: 1, air: true, threat: 22, size: 1, slowResist: 0, desc: 'Flies straight to the base over rooftops. Needs anti-air.' },
  carrier: { id: 'carrier', name: 'Parcel Carrier', icon: '📦', hp: 150, speed: 8, armor: 2, reward: 12, leak: 1, air: false, threat: 48, size: 1.3, slowResist: 0.1, desc: 'Bursts open when destroyed and releases 3 bots.', spawnOnDeath: { type: 'bot', n: 3 } },
  boss: { id: 'boss', name: 'Mega Mainframe', icon: '👾', hp: 1100, speed: 5.2, armor: 8, reward: 140, leak: 8, air: false, threat: 420, size: 2.2, slowResist: 0.5, desc: 'Boss. Huge, armored and resistant to slows.' },
};

export interface FacilityDef {
  kind: FacilityKind; label: string; icon: string; cost: number; radius: number; // radius 0 = global
  color: number; title: string; blurb: string;
}
export const FACILITIES: Record<FacilityKind, FacilityDef> = {
  cafe: { kind: 'cafe', label: 'Coffee shop', icon: '☕', cost: 60, radius: 60, color: 0xb45309, title: 'Caffeinated', blurb: 'Towers within range fire 35% faster.' },
  hospital: { kind: 'hospital', label: 'Hospital', icon: '🏥', cost: 260, radius: 0, color: 0xec4899, title: 'Emergency Ward', blurb: 'Restores 1 base life every 20 seconds.' },
  clinic: { kind: 'clinic', label: 'Urgent care', icon: '⚕️', cost: 110, radius: 0, color: 0xec4899, title: 'Urgent Care', blurb: 'Restores 1 base life after every wave.' },
  fire: { kind: 'fire', label: 'Fire station', icon: '🚒', cost: 220, radius: 0, color: 0xdc2626, title: 'Hydrant Blast', blurb: 'Unlocks a callable water blast: big area damage and slow. 35 s cooldown.' },
  police: { kind: 'police', label: 'Police station', icon: '🚓', cost: 200, radius: 85, color: 0x2563eb, title: 'Roadblock', blurb: 'Enemies inside the zone move 25% slower.' },
  school: { kind: 'school', label: 'School', icon: '🎒', cost: 70, radius: 60, color: 0x16a34a, title: 'Study Hall', blurb: 'Towers in range get +12% range and 25% cheaper upgrades.' },
  library: { kind: 'library', label: 'Library', icon: '📚', cost: 90, radius: 60, color: 0x16a34a, title: 'Study Hall', blurb: 'Towers in range get +12% range and 25% cheaper upgrades.' },
  townhall: { kind: 'townhall', label: 'City Hall', icon: '🏛️', cost: 0, radius: 0, color: 0xfacc15, title: 'Base', blurb: 'Your base.' },
  market: { kind: 'market', label: 'Supermarket', icon: '🛒', cost: 150, radius: 0, color: 0xf59e0b, title: 'Shoppers', blurb: 'Adds $3 income every second.' },
  food: { kind: 'food', label: 'Restaurant', icon: '🍔', cost: 40, radius: 45, color: 0xf97316, title: 'Lunch Rush', blurb: 'Kills by towers in range pay +50% bounty.' },
  bank: { kind: 'bank', label: 'Bank', icon: '🏦', cost: 100, radius: 0, color: 0xca8a04, title: 'Interest', blurb: 'Pays $30 at the end of every wave.' },
};

export const BOOST = {
  cafeRate: 0.35,
  foodBounty: 0.5,
  schoolRange: 0.12,
  schoolDiscount: 0.25,
  policeSlow: 0.25,
  marketIncome: 3,
  bankPerWave: 30,
  hospitalInterval: 20,
  clinicPerWave: 1,
  stackDecay: 0.6,
  discountCap: 0.5,
  hydrant: { radius: 30, dmg: 230, slow: 0.6, slowDur: 3.5, cooldown: 35, pierce: 0.5 },
};

/** Sum of values where each extra source counts less (first 100%, then 60%, 36%...). */
export function stackBonus(values: number[], decay = BOOST.stackDecay): number {
  const v = values.slice().sort((a, b) => b - a);
  let sum = 0, f = 1;
  for (const x of v) { sum += x * f; f *= decay; }
  return sum;
}

export function applyArmor(dmg: number, armor: number, pierce = 0): number {
  const eff = armor * (1 - pierce);
  return Math.max(dmg - eff, dmg * 0.25);
}
