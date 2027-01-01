import type { MapRaw, Vec2 } from './types';
import { DRIVABLE, ROAD_WIDTH, buildGraph, component, nearestNode, shortestPath, type Graph } from './graph';
import { GridHash, distSqToSegment, pointInPoly, polyBounds, dist } from './geometry';
import { Path, smoothPolyline } from './path';
import type { LevelDef } from './levels';

/** New path that starts `from` metres along the old one. */
export function trimStart(p: Path, from: number): Path {
  const o = p.at(from);
  const pts = [o.x, o.z];
  for (let i = 1; i < p.cum.length; i++) if (p.cum[i] > from + 0.01) pts.push(p.pts[i * 2], p.pts[i * 2 + 1]);
  return new Path(pts);
}

export interface Lane { id: number; name: string; spawn: Vec2; path: Path; air: Path }
export interface Level { def: LevelDef; base: Vec2; lanes: Lane[] }

interface Seg { ax: number; az: number; bx: number; bz: number; r: number }

/** Static obstacle queries for tower placement. */
export class FreeGround {
  private bld = new GridHash<number>(40);
  private roads = new GridHash<Seg>(30);
  private water = new GridHash<number>(60);
  constructor(readonly map: MapRaw) {
    map.buildings.forEach((b, i) => { const [x0, z0, x1, z1] = polyBounds(b.p); this.bld.insertBox(x0 - 2, z0 - 2, x1 + 2, z1 + 2, i); });
    for (const r of map.roads) {
      const w = ROAD_WIDTH[r.k] ?? 4;
      if (w < 5.5 || r.k === 'service' || r.k === 'pedestrian' || r.tn) continue; // footways & parking aisles don't block
      const half = w / 2 + 1.4;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const s = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], r: half };
        this.roads.insertBox(Math.min(s.ax, s.bx) - half, Math.min(s.az, s.bz) - half, Math.max(s.ax, s.bx) + half, Math.max(s.az, s.bz) + half, s);
      }
    }
    for (const r of map.waterways) {
      const half = r.w / 2 + 1;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const s = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], r: half };
        this.roads.insertBox(Math.min(s.ax, s.bx) - half, Math.min(s.az, s.bz) - half, Math.max(s.ax, s.bx) + half, Math.max(s.az, s.bz) + half, s);
      }
    }
    map.areas.forEach((a, i) => { if (a.k !== 'water') return; const [x0, z0, x1, z1] = polyBounds(a.p); this.water.insertBox(x0, z0, x1, z1, i); });
  }
  private inBuilding(x: number, z: number): boolean {
    for (const i of this.bld.query(x, z)) if (pointInPoly(x, z, this.map.buildings[i].p)) return true;
    return false;
  }
  isFree(x: number, z: number): boolean {
    const b = this.map.bounds;
    if (x < b.minX + 15 || x > b.maxX - 15 || z < b.minZ + 15 || z > b.maxZ - 15) return false;
    for (const s of this.roads.query(x, z)) if (distSqToSegment(x, z, s.ax, s.az, s.bx, s.bz) < s.r * s.r) return false;
    if (this.inBuilding(x, z) || this.inBuilding(x + 1.6, z) || this.inBuilding(x - 1.6, z) || this.inBuilding(x, z + 1.6) || this.inBuilding(x, z - 1.6)) return false;
    for (const i of this.water.query(x, z)) if (pointInPoly(x, z, this.map.areas[i].p)) return false;
    return true;
  }
}

export function buildLevel(map: MapRaw, graph: Graph, def: LevelDef): Level {
  const baseNode = nearestNode(graph, def.base.x, def.base.z, 2);
  const comp = component(graph, baseNode);
  const baseN = graph.nodes[baseNode];
  const lanes: Lane[] = [];
  def.spawns.forEach((sp, i) => {
    const sn = nearestNode(graph, sp.x, sp.z, 2);
    if (!comp.has(sn)) throw new Error(`spawn ${sp.name} is not connected to base`);
    const ids = shortestPath(graph, sn, baseNode);
    if (!ids) throw new Error('no path for ' + sp.name);
    let path = new Path(smoothPolyline(ids.flatMap((id) => [graph.nodes[id].x, graph.nodes[id].z]), 2));
    // beginner levels trim very long routes so the first contact happens within ~30 s
    if (def.maxLane && path.length > def.maxLane) path = trimStart(path, path.length - def.maxLane);
    const s = path.at(0);
    lanes.push({ id: i, name: sp.name, spawn: { x: s.x, z: s.z }, path, air: new Path([s.x, s.z, baseN.x, baseN.z]) });
  });
  return { def, base: { x: baseN.x, z: baseN.z }, lanes };
}

export function buildWorld(map: MapRaw) {
  return { map, graph: buildGraph(map.roads), ground: new FreeGround(map) };
}
export type World = ReturnType<typeof buildWorld>;

/** Minimum distance from a point to any lane polyline. */
export function distToLanes(level: Level, x: number, z: number): number {
  let best = Infinity;
  for (const l of level.lanes) {
    for (const p of [l.path.pts, l.air.pts]) {
      for (let i = 0; i + 3 < p.length; i += 2) {
        const d = distSqToSegment(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]);
        if (d < best) best = d;
      }
    }
  }
  return Math.sqrt(best);
}
export { dist, DRIVABLE };

/** Facilities worth showing for a level: radius effects must reach a lane, global effects just need to be in the neighbourhood. */
export function relevantFacilities(map: MapRaw, level: Level): import('./types').FacilityRaw[] {
  return map.facilities.filter((f) => {
    if (f.k === 'townhall') return false;
    const d = distToLanes(level, f.x, f.z);
    const rad = ({ cafe: 55, school: 60, library: 60, police: 85, food: 45 } as Record<string, number>)[f.k];
    if (rad) return d <= rad + (f.k === 'food' ? 10 : 60);
    if (f.k === 'hospital' || f.k === 'fire') return d <= 450;
    return d <= 260; // market, bank, clinic
  });
}
