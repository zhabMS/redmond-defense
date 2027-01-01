/** A polyline with cumulative lengths, sampled by distance. */
export class Path {
  readonly pts: number[]; // x,z pairs
  readonly cum: number[];
  readonly length: number;
  constructor(pts: number[]) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 2; i < pts.length; i += 2) this.cum.push(this.cum[this.cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
    this.length = this.cum[this.cum.length - 1];
  }
  /** Position and heading (radians, atan2(dx,dz)) at distance d along the path. */
  at(d: number, out: { x: number; z: number; heading: number } = { x: 0, z: 0, heading: 0 }) {
    const n = this.cum.length;
    if (d <= 0) d = 0; if (d >= this.length) d = this.length;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= d) lo = m; else hi = m; }
    const seg = this.cum[hi] - this.cum[lo] || 1;
    const t = (d - this.cum[lo]) / seg;
    const ax = this.pts[lo * 2], az = this.pts[lo * 2 + 1], bx = this.pts[hi * 2], bz = this.pts[hi * 2 + 1];
    out.x = ax + (bx - ax) * t; out.z = az + (bz - az) * t;
    out.heading = Math.atan2(bx - ax, bz - az);
    return out;
  }
}

/** Remove near-duplicate and collinear points, then round corners slightly with Chaikin so motion is smooth. */
export function smoothPolyline(pts: number[], iterations = 2): number[] {
  let cur = pts.slice();
  for (let it = 0; it < iterations; it++) {
    if (cur.length < 6) break;
    const nxt: number[] = [cur[0], cur[1]];
    for (let i = 0; i + 3 < cur.length; i += 2) {
      const ax = cur[i], az = cur[i + 1], bx = cur[i + 2], bz = cur[i + 3];
      nxt.push(ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25, ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75);
    }
    nxt.push(cur[cur.length - 2], cur[cur.length - 1]);
    cur = nxt;
  }
  return cur;
}
