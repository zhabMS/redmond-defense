import type { RoadRaw } from './types';

export const DRIVABLE = new Set(['primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street']);
export const ROAD_WIDTH: Record<string, number> = {
  motorway: 22, motorway_link: 9, primary: 15, primary_link: 8, secondary: 13, secondary_link: 8, tertiary: 10.5, tertiary_link: 7,
  residential: 8.5, unclassified: 8.5, living_street: 6, service: 5, pedestrian: 5, cycleway: 2.6, footway: 1.8, path: 1.5, track: 3, construction: 8,
};
/** Rank so lanes prefer big roads. */
export const ROAD_RANK: Record<string, number> = { primary: 5, primary_link: 3, secondary: 4, secondary_link: 3, tertiary: 3, tertiary_link: 2, residential: 1, unclassified: 1, living_street: 1 };

export interface GNode { x: number; z: number; rank: number }
export interface GEdge { to: number; w: number }
export interface Graph { nodes: GNode[]; adj: GEdge[][] }

export function buildGraph(roads: RoadRaw[]): Graph {
  const ids = new Map<string, number>();
  const nodes: GNode[] = [];
  const adj: GEdge[][] = [];
  const get = (x: number, z: number, rank: number) => {
    const k = x.toFixed(1) + ',' + z.toFixed(1);
    let id = ids.get(k);
    if (id === undefined) { id = nodes.length; ids.set(k, id); nodes.push({ x, z, rank }); adj.push([]); }
    else if (rank > nodes[id].rank) nodes[id].rank = rank;
    return id;
  };
  for (const r of roads) {
    if (!DRIVABLE.has(r.k) || r.tn) continue;
    const rank = ROAD_RANK[r.k] ?? 1;
    let prev = -1;
    for (let i = 0; i < r.p.length; i += 2) {
      const id = get(r.p[i], r.p[i + 1], rank);
      if (prev >= 0 && prev !== id) {
        const w = Math.hypot(nodes[id].x - nodes[prev].x, nodes[id].z - nodes[prev].z);
        adj[prev].push({ to: id, w });
        adj[id].push({ to: prev, w });
      }
      prev = id;
    }
  }
  return { nodes, adj };
}

export function nearestNode(g: Graph, x: number, z: number, minRank = 0): number {
  let best = -1, bd = Infinity;
  for (let i = 0; i < g.nodes.length; i++) {
    const n = g.nodes[i];
    if (n.rank < minRank || g.adj[i].length === 0) continue;
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Node ids of the connected component that contains `seed`. */
export function component(g: Graph, seed: number): Set<number> {
  const seen = new Set<number>([seed]);
  const stack = [seed];
  while (stack.length) {
    const a = stack.pop()!;
    for (const e of g.adj[a]) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); }
  }
  return seen;
}

class MinHeap {
  private a: number[] = []; private k: number[] = [];
  get size() { return this.a.length; }
  push(v: number, key: number) {
    const a = this.a, k = this.k;
    let i = a.length; a.push(v); k.push(key);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= k[i]) break; [a[p], a[i]] = [a[i], a[p]]; [k[p], k[i]] = [k[i], k[p]]; i = p; }
  }
  pop(): number {
    const a = this.a, k = this.k;
    const top = a[0]; const la = a.pop()!, lk = k.pop()!;
    if (a.length) {
      a[0] = la; k[0] = lk; let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < a.length && k[l] < k[m]) m = l;
        if (r < a.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; [k[m], k[i]] = [k[i], k[m]]; i = m;
      }
    }
    return top;
  }
}

/** Dijkstra. `penalty(nodeId)` adds extra cost on entering a node (used to diversify lanes). */
export function shortestPath(g: Graph, from: number, to: number, penalty?: (edgeFrom: number, edgeTo: number) => number): number[] | null {
  const dist = new Float64Array(g.nodes.length).fill(Infinity);
  const prev = new Int32Array(g.nodes.length).fill(-1);
  const heap = new MinHeap();
  dist[from] = 0; heap.push(from, 0);
  while (heap.size) {
    const u = heap.pop();
    if (u === to) break;
    const du = dist[u];
    for (const e of g.adj[u]) {
      const nd = du + e.w + (penalty ? penalty(u, e.to) : 0);
      if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; heap.push(e.to, nd); }
    }
  }
  if (!isFinite(dist[to])) return null;
  const out = [to];
  for (let c = to; c !== from; c = prev[c]) out.push(prev[c]);
  return out.reverse();
}
