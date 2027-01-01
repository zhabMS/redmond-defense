import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapRaw } from '../core/types';
import { ROAD_WIDTH } from '../core/graph';
import { polyArea, polyBounds, pointInPoly } from '../core/geometry';
import { rng } from '../core/waves';

class Buf {
  pos: number[] = []; nor: number[] = []; col: number[] = []; idx: number[] = []; uv: number[] = [];
  get n() { return this.pos.length / 3; }
  geometry(): THREE.BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/** Flat ribbon along a polyline with miter joins. */
function ribbon(b: Buf, p: number[], width: number, y: number) {
  const n = p.length / 2;
  if (n < 2) return;
  const half = width / 2;
  const base = b.n;
  for (let i = 0; i < n; i++) {
    const x = p[i * 2], z = p[i * 2 + 1];
    let dx1 = 0, dz1 = 0, dx2 = 0, dz2 = 0;
    if (i > 0) { dx1 = x - p[i * 2 - 2]; dz1 = z - p[i * 2 - 1]; const l = Math.hypot(dx1, dz1) || 1; dx1 /= l; dz1 /= l; }
    if (i < n - 1) { dx2 = p[i * 2 + 2] - x; dz2 = p[i * 2 + 3] - z; const l = Math.hypot(dx2, dz2) || 1; dx2 /= l; dz2 /= l; }
    if (i === 0) { dx1 = dx2; dz1 = dz2; }
    if (i === n - 1) { dx2 = dx1; dz2 = dz1; }
    // normals of both segments
    let nx = -(dz1 + dz2), nz = dx1 + dx2;
    const nl = Math.hypot(nx, nz);
    if (nl < 1e-4) { nx = -dz1; nz = dx1; } else { nx /= nl; nz /= nl; }
    const cos = Math.max(0.45, nx * -dz1 + nz * dx1);
    const m = half / cos;
    b.pos.push(x + nx * m, y, z + nz * m, x - nx * m, y, z - nz * m);
    b.nor.push(0, 1, 0, 0, 1, 0);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = base + i * 2;
    b.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

function polyFlat(b: Buf, p: number[], y: number, color: THREE.Color) {
  const n = p.length / 2;
  if (n < 3) return;
  const contour: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
  let tris: number[][];
  try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { return; }
  const base = b.n;
  for (let i = 0; i < n; i++) { b.pos.push(p[i * 2], y, p[i * 2 + 1]); b.nor.push(0, 1, 0); b.col.push(color.r, color.g, color.b); }
  for (const t of tris) {
    // ensure upward facing (cross.y > 0 for a->b->c)
    const [a, bb, c] = t;
    const ux = p[bb * 2] - p[a * 2], uz = p[bb * 2 + 1] - p[a * 2 + 1], vx = p[c * 2] - p[a * 2], vz = p[c * 2 + 1] - p[a * 2 + 1];
    const crossY = uz * vx - ux * vz; // y component of (u x v) with axes (x, z)
    if (crossY > 0) b.idx.push(base + a, base + bb, base + c); else b.idx.push(base + a, base + c, base + bb);
  }
}

const hex = (s: string) => new THREE.Color(s);

export const PALETTE = {
  ground: hex('#dfe6cc'),
  park: hex('#b7dd8a'), grass: hex('#c6e39c'), wood: hex('#8fc277'), pitch: hex('#86cf8d'), water: hex('#78b7e6'),
  asphalt: hex('#5d626b'), asphaltMinor: hex('#6a6f77'), curb: hex('#d2cfc6'), foot: hex('#e7e2d6'), cycle: hex('#a9cfa0'), service: hex('#8a8e95'),
  line: hex('#e9cd6a'), motorway: hex('#4a4e57'), rail: hex('#8d7f74'),
};

export interface MapMeshes { group: THREE.Group; buildingMesh: THREE.Mesh; trees: THREE.InstancedMesh | null; groundMesh: THREE.Mesh }

const ROAD_LAYERS: { kinds: string[]; color: THREE.Color; y: number }[] = [
  { kinds: ['path', 'track', 'footway', 'pedestrian', 'steps'], color: PALETTE.foot, y: 0.06 },
  { kinds: ['cycleway'], color: PALETTE.cycle, y: 0.07 },
  { kinds: ['service'], color: PALETTE.service, y: 0.1 },
  { kinds: ['residential', 'unclassified', 'living_street', 'construction'], color: PALETTE.asphaltMinor, y: 0.16 },
  { kinds: ['tertiary', 'tertiary_link', 'secondary_link', 'primary_link', 'motorway_link'], color: PALETTE.asphalt, y: 0.2 },
  { kinds: ['secondary'], color: PALETTE.asphalt, y: 0.24 },
  { kinds: ['primary'], color: PALETTE.asphalt, y: 0.28 },
  { kinds: ['motorway'], color: PALETTE.motorway, y: 0.32 },
];

export function buildMapMeshes(map: MapRaw, opts: { shadows: boolean }): MapMeshes {
  const group = new THREE.Group();
  const B = map.bounds;
  const pad = 1500;
  // ground
  const gg = new THREE.PlaneGeometry(B.maxX - B.minX + pad * 2, B.maxZ - B.minZ + pad * 2);
  gg.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ color: PALETTE.ground }));
  ground.receiveShadow = opts.shadows;
  group.add(ground);

  const flatMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const solid = (color: THREE.Color) => new THREE.MeshLambertMaterial({ color });
  const add = (g: THREE.BufferGeometry | null, mat: THREE.Material, shadow = true) => {
    if (!g) return null;
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = opts.shadows && shadow;
    group.add(m);
    return m;
  };

  // areas
  const areaY: Record<string, number> = { grass: 0.015, park: 0.025, wood: 0.035, pitch: 0.045, water: 0.05 };
  const areaBuf = new Buf();
  const sorted = map.areas.slice().sort((a, b) => areaY[a.k] - areaY[b.k]);
  for (const a of sorted) polyFlat(areaBuf, a.p, areaY[a.k], PALETTE[a.k]);
  add(areaBuf.geometry(), flatMat);

  // waterways + rails
  const wb = new Buf();
  for (const w of map.waterways) ribbon(wb, w.p, w.w, 0.055);
  add(wb.geometry(), solid(PALETTE.water));
  const rb = new Buf();
  for (const r of map.rails) ribbon(rb, r.p, 1.7, 0.09);
  add(rb.geometry(), solid(PALETTE.rail));

  // roads: curbs under drivable roads, asphalt, then centre lines
  const curbBuf = new Buf();
  const lineBuf = new Buf();
  for (const layer of ROAD_LAYERS) {
    const b = new Buf();
    for (const r of map.roads) {
      if (!layer.kinds.includes(r.k)) continue;
      const w = ROAD_WIDTH[r.k] ?? 4;
      ribbon(b, r.p, w, layer.y);
      if (w >= 6.5 && r.k !== 'service') ribbon(curbBuf, r.p, w + 3.2, layer.y - 0.05);
      if ((r.k === 'primary' || r.k === 'secondary' || r.k === 'tertiary') ) ribbon(lineBuf, r.p, 0.35, layer.y + 0.03);
    }
    add(b.geometry(), solid(layer.color));
  }
  add(curbBuf.geometry(), solid(PALETTE.curb));
  add(lineBuf.geometry(), solid(PALETTE.line));

  // buildings
  const bb = new Buf(); // walls
  const rb2 = new Buf(); // roofs
  const wallPalette = ['#f3e9d8', '#e9e3d6', '#ded6c8', '#f0dccb', '#dde4e8', '#ebe4dc', '#d8cec2', '#f1ecdc', '#e2d4c4', '#d3dde3'].map(hex);
  const roofPalette = ['#cbc4ba', '#bdb9b1', '#aeb4ba', '#d1c9be', '#a3aab4', '#c6bfb2'].map(hex);
  map.buildings.forEach((bd, bi) => {
    const p = bd.p;
    const n = p.length / 2;
    if (n < 3) return;
    const h = bd.h;
    let area = 0; for (let i = 0, j = n - 1; i < n; j = i++) area += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1];
    const sign = area >= 0 ? 1 : -1;
    const wallC = wallPalette[(bi * 7 + Math.floor(h)) % wallPalette.length].clone();
    if (h > 22) wallC.lerp(hex('#a9bccd'), Math.min(0.6, (h - 22) / 40));
    const wallCol = wallC;
    const roofCol = roofPalette[(bi * 3) % roofPalette.length];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const nx = sign * dz / len, nz = -sign * dx / len;
      const base = bb.n;
      bb.pos.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, h, az);
      const uu = len / 4.2, vv = Math.max(1, Math.round(h / 3.4));
      bb.uv.push(0, 0, uu, 0, uu, vv, 0, vv);
      for (let k = 0; k < 4; k++) { bb.nor.push(nx, 0, nz); const shade = k < 2 ? 0.82 : 1; bb.col.push(wallCol.r * shade, wallCol.g * shade, wallCol.b * shade); }
      // winding so the geometric normal matches (nx,nz)
      // tri (0,1,2): u=(dx,0,dz), v=(dx,h,dz+0)→ compute cross.y-free: cross = u x v ; use explicit check
      const ux = dx, uy = 0, uz = dz, vx = dx, vy = h, vz = dz; // v = p2 - p0
      const cx = uy * vz - uz * vy, cz = ux * vy - uy * vx;
      if (cx * nx + cz * nz >= 0) bb.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else bb.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    polyFlat(rb2, p, h, roofCol);
    // polyFlat pushed colour for roof; fix heights (it used y for all verts)
  });
  const bgeo = bb.geometry()!;
  const bmat = new THREE.MeshLambertMaterial({ vertexColors: true, map: windowTexture() });
  const buildingMesh = new THREE.Mesh(bgeo, bmat);
  buildingMesh.castShadow = opts.shadows; buildingMesh.receiveShadow = opts.shadows;
  group.add(buildingMesh);
  const roofMesh = new THREE.Mesh(rb2.geometry()!, new THREE.MeshLambertMaterial({ vertexColors: true }));
  roofMesh.castShadow = opts.shadows; roofMesh.receiveShadow = opts.shadows;
  group.add(roofMesh);

  // trees in parks / woods
  const trees = buildTrees(map);
  if (trees) { trees.castShadow = false; group.add(trees); }
  return { group, buildingMesh, trees, groundMesh: ground };
}

function buildTrees(map: MapRaw): THREE.InstancedMesh | null {
  const r = rng(99);
  const spots: { x: number; z: number; s: number; tone: number }[] = [];
  for (const a of map.areas) {
    if (a.k === 'water' || a.k === 'pitch') continue;
    const area = polyArea(a.p);
    if (area < 300) continue;
    const spacing = a.k === 'wood' ? 15 : a.k === 'park' ? 24 : 40;
    const [x0, z0, x1, z1] = polyBounds(a.p);
    let count = 0;
    for (let x = x0; x <= x1 && count < 260; x += spacing) for (let z = z0; z <= z1 && count < 260; z += spacing) {
      const px = x + (r() - 0.5) * spacing * 0.8, pz = z + (r() - 0.5) * spacing * 0.8;
      if (pointInPoly(px, pz, a.p)) { spots.push({ x: px, z: pz, s: 0.7 + r() * 0.8, tone: r() }); count++; }
    }
  }
  if (!spots.length) return null;
  const trunk = new THREE.CylinderGeometry(0.35, 0.5, 2.2, 4, 1, true); trunk.translate(0, 1.1, 0);
  const crown = new THREE.ConeGeometry(2.8, 6.4, 5, 1, true); crown.translate(0, 5, 0);
  const paint = (g: THREE.BufferGeometry, c: THREE.Color) => { const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const merged = mergeGeometries([paint(trunk.toNonIndexed(), hex('#7a5c3e')), paint(crown.toNonIndexed(), hex('#5fa35a'))])!;
  const mesh = new THREE.InstancedMesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  spots.forEach((s, i) => {
    m.compose(new THREE.Vector3(s.x, 0, s.z), q, new THREE.Vector3(s.s, s.s * (0.9 + s.tone * 0.4), s.s));
    mesh.setMatrixAt(i, m);
    c.setHSL(0.27 + s.tone * 0.05, 0.4, 0.75 + s.tone * 0.3);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function windowTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#e4e8ee'; g.fillRect(0, 56, 64, 8); // floor band
  g.fillStyle = '#8fa3b8';
  g.fillRect(8, 14, 18, 26); g.fillRect(38, 14, 18, 26);
  g.fillStyle = '#b5c6d8'; g.fillRect(8, 14, 18, 9); g.fillRect(38, 14, 18, 9);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
