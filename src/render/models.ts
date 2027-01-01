import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EnemyType, TowerType } from '../core/defs';

type V3 = [number, number, number];
interface PartOpts { pos?: V3; rot?: V3; scale?: V3 }

export function part(geo: THREE.BufferGeometry, color: number | string, o: PartOpts = {}): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...(o.pos ?? [0, 0, 0])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))),
    new THREE.Vector3(...(o.scale ?? [1, 1, 1])),
  );
  g.applyMatrix4(m);
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r: number, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);

/** Enemy bodies: forward is +z, origin at ground. Sizes in metres (slightly exaggerated for readability). */
export function enemyGeometry(t: EnemyType): THREE.BufferGeometry {
  switch (t) {
    case 'bot':
      return merge([
        part(box(2.6, 1.8, 3.4), '#f59e0b', { pos: [0, 1.6, 0] }),
        part(box(2.8, 0.5, 3.6), '#92400e', { pos: [0, 0.75, 0] }),
        part(sph(1.15), '#fde68a', { pos: [0, 3.1, 0.3] }),
        part(box(1.6, 0.4, 0.3), '#1f2937', { pos: [0, 3.2, 1.35] }),
        part(cyl(0.7, 0.7, 0.5, 8), '#1f2937', { pos: [1.5, 0.7, 1.0], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.7, 0.7, 0.5, 8), '#1f2937', { pos: [-1.5, 0.7, 1.0], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.7, 0.7, 0.5, 8), '#1f2937', { pos: [1.5, 0.7, -1.0], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.7, 0.7, 0.5, 8), '#1f2937', { pos: [-1.5, 0.7, -1.0], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.08, 0.08, 1.2, 4), '#ef4444', { pos: [0.6, 4.1, 0] }),
      ]);
    case 'scooter':
      return merge([
        part(box(1.0, 0.5, 4.4), '#facc15', { pos: [0, 1.0, 0] }),
        part(cyl(1.0, 1.0, 0.5, 12), '#111827', { pos: [0, 1.0, 1.7], rot: [0, 0, Math.PI / 2] }),
        part(cyl(1.0, 1.0, 0.5, 12), '#111827', { pos: [0, 1.0, -1.7], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.15, 0.15, 2.6, 5), '#9ca3af', { pos: [0, 2.3, 1.7] }),
        part(box(2.0, 0.2, 0.3), '#9ca3af', { pos: [0, 3.5, 1.7] }),
        part(box(1.8, 1.8, 1.8), '#fb7185', { pos: [0, 2.3, -1.3] }),
        part(sph(0.8), '#fde68a', { pos: [0, 3.6, -1.1] }),
      ]);
    case 'tank':
      return merge([
        part(box(4.6, 2.2, 8.5), '#64748b', { pos: [0, 2.4, 0] }),
        part(box(5.0, 1.0, 9), '#334155', { pos: [0, 1.0, 0] }),
        part(box(4.8, 3.0, 3.4), '#475569', { pos: [0, 4.6, -1.8] }),
        part(box(4.4, 1.2, 0.5), '#fbbf24', { pos: [0, 1.7, 4.3] }),
        part(cyl(0.9, 0.9, 5.0, 8), '#1e293b', { pos: [0, 1.0, 2.5], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.9, 0.9, 5.0, 8), '#1e293b', { pos: [0, 1.0, -2.5], rot: [0, 0, Math.PI / 2] }),
        part(box(0.7, 0.5, 0.5), '#ef4444', { pos: [1.7, 5.0, 0.0] }),
        part(box(0.7, 0.5, 0.5), '#ef4444', { pos: [-1.7, 5.0, 0.0] }),
      ]);
    case 'carrier':
      return merge([
        part(box(3.8, 3.6, 7.6), '#0ea5e9', { pos: [0, 2.8, -0.6] }),
        part(box(3.6, 2.6, 2.4), '#0369a1', { pos: [0, 2.3, 3.6] }),
        part(box(3.0, 1.0, 0.3), '#bae6fd', { pos: [0, 3.0, 4.85] }),
        part(box(3.9, 0.6, 7.7), '#1e293b', { pos: [0, 0.95, -0.6] }),
        part(box(3.4, 0.5, 6.2), '#fbbf24', { pos: [0, 4.85, -0.6] }),
        part(cyl(0.9, 0.9, 0.5, 8), '#111827', { pos: [1.9, 0.9, 3.2], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.9, 0.9, 0.5, 8), '#111827', { pos: [-1.9, 0.9, 3.2], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.9, 0.9, 0.5, 8), '#111827', { pos: [1.9, 0.9, -2.6], rot: [0, 0, Math.PI / 2] }),
        part(cyl(0.9, 0.9, 0.5, 8), '#111827', { pos: [-1.9, 0.9, -2.6], rot: [0, 0, Math.PI / 2] }),
      ]);
    case 'drone':
      return merge([
        part(sph(1.5, 12, 8), '#22d3ee', { pos: [0, 0, 0], scale: [1, 0.55, 1.2] }),
        part(box(5.2, 0.18, 0.5), '#475569', { pos: [0, 0.6, 0], rot: [0, Math.PI / 4, 0] }),
        part(box(5.2, 0.18, 0.5), '#475569', { pos: [0, 0.6, 0], rot: [0, -Math.PI / 4, 0] }),
        part(cyl(1.3, 1.3, 0.08, 12), '#94a3b8', { pos: [1.85, 0.75, 1.85] }),
        part(cyl(1.3, 1.3, 0.08, 12), '#94a3b8', { pos: [-1.85, 0.75, 1.85] }),
        part(cyl(1.3, 1.3, 0.08, 12), '#94a3b8', { pos: [1.85, 0.75, -1.85] }),
        part(cyl(1.3, 1.3, 0.08, 12), '#94a3b8', { pos: [-1.85, 0.75, -1.85] }),
        part(sph(0.5), '#ef4444', { pos: [0, -0.15, 1.5] }),
        part(box(1.2, 0.9, 1.2), '#fde047', { pos: [0, -1.0, 0] }),
      ]);
    case 'boss':
      return merge([
        part(box(5.6, 5.4, 6.4), '#7c3aed', { pos: [0, 4.6, 0] }),
        part(box(6.2, 1.4, 7.0), '#1e1b4b', { pos: [0, 1.4, 0] }),
        part(box(4.6, 2.6, 4.6), '#a78bfa', { pos: [0, 8.2, -0.4] }),
        part(box(1.0, 0.7, 0.5), '#f43f5e', { pos: [1.2, 8.6, 2.0] }),
        part(box(1.0, 0.7, 0.5), '#f43f5e', { pos: [-1.2, 8.6, 2.0] }),
        part(cyl(0.2, 0.2, 4.2, 5), '#e5e7eb', { pos: [1.8, 11.4, -0.4] }),
        part(sph(0.55), '#f43f5e', { pos: [1.8, 13.6, -0.4] }),
        part(cyl(1.3, 1.3, 1.0, 10), '#0f172a', { pos: [3.2, 1.3, 2.3], rot: [0, 0, Math.PI / 2] }),
        part(cyl(1.3, 1.3, 1.0, 10), '#0f172a', { pos: [-3.2, 1.3, 2.3], rot: [0, 0, Math.PI / 2] }),
        part(cyl(1.3, 1.3, 1.0, 10), '#0f172a', { pos: [3.2, 1.3, -2.3], rot: [0, 0, Math.PI / 2] }),
        part(cyl(1.3, 1.3, 1.0, 10), '#0f172a', { pos: [-3.2, 1.3, -2.3], rot: [0, 0, Math.PI / 2] }),
      ]);
  }
}

export const ENEMY_HEIGHT: Record<EnemyType, number> = { bot: 5, scooter: 4.6, tank: 7.4, drone: 2.6, carrier: 6, boss: 14 };

/** Tower: a static base group and a rotating head group (forward = +z). */
export function towerModel(type: TowerType, color: number): { root: THREE.Group; head: THREE.Group; barrel: THREE.Object3D | null } {
  const root = new THREE.Group();
  const head = new THREE.Group();
  root.add(head);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m; };
  const accent = '#' + new THREE.Color(color).getHexString();
  const baseG = merge([
    part(cyl(3.0, 3.4, 0.7, 14), '#475569', { pos: [0, 0.35, 0] }),
    part(cyl(2.3, 2.6, 0.5, 14), accent, { pos: [0, 0.95, 0] }),
  ]);
  root.add(mesh(baseG));
  let barrel: THREE.Object3D | null = null;
  switch (type) {
    case 'pulse': {
      head.position.y = 2.6;
      head.add(mesh(merge([part(box(2.6, 1.7, 2.6), accent, { pos: [0, 0, 0] }), part(box(2.2, 0.35, 2.2), '#e2e8f0', { pos: [0, 1.0, 0] }), part(cyl(1.7, 1.9, 1.6, 10), '#334155', { pos: [0, -1.5, 0] })])));
      const b = mesh(merge([part(cyl(0.38, 0.38, 3.0, 8), '#1e293b', { pos: [0.55, 0, 2.3], rot: [Math.PI / 2, 0, 0] }), part(cyl(0.38, 0.38, 3.0, 8), '#1e293b', { pos: [-0.55, 0, 2.3], rot: [Math.PI / 2, 0, 0] })]));
      head.add(b); barrel = b;
      break;
    }
    case 'mortar': {
      head.position.y = 2.2;
      head.add(mesh(merge([part(cyl(2.4, 2.8, 2.6, 12), accent, { pos: [0, -0.3, 0] }), part(cyl(2.0, 2.0, 0.3, 12), '#1f2937', { pos: [0, 1.1, 0] })])));
      const b = mesh(merge([part(cyl(0.95, 1.2, 4.2, 10), '#1f2937', { pos: [0, 0, 0], rot: [0.0, 0, 0] }), part(cyl(1.25, 1.25, 0.5, 10), '#0f172a', { pos: [0, 2.0, 0] })]));
      b.rotation.x = 0.9; b.position.set(0, 2.2, 0.8);
      head.add(b); barrel = b;
      break;
    }
    case 'arc': {
      head.position.y = 2.2;
      head.add(mesh(merge([part(cyl(1.3, 1.9, 4.2, 10), accent, { pos: [0, 0.8, 0] }), part(new THREE.TorusGeometry(1.7, 0.22, 6, 16), '#e9d5ff', { pos: [0, 1.4, 0], rot: [Math.PI / 2, 0, 0] }), part(new THREE.TorusGeometry(1.4, 0.2, 6, 16), '#e9d5ff', { pos: [0, 2.6, 0], rot: [Math.PI / 2, 0, 0] })])));
      const orb = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 10), new THREE.MeshBasicMaterial({ color: 0xe9d5ff }));
      orb.position.set(0, 3.9, 0);
      head.add(orb); barrel = orb;
      break;
    }
    case 'rail': {
      head.position.y = 2.6;
      head.add(mesh(merge([part(box(2.8, 1.8, 3.6), accent, { pos: [0, 0, -0.4] }), part(box(0.5, 1.2, 3.0), '#7f1d1d', { pos: [1.7, 0.2, 0.2] }), part(box(0.5, 1.2, 3.0), '#7f1d1d', { pos: [-1.7, 0.2, 0.2] }), part(cyl(1.3, 1.6, 1.4, 8), '#334155', { pos: [0, -1.5, 0] })])));
      const b = mesh(merge([part(cyl(0.45, 0.6, 6.2, 8), '#111827', { pos: [0, 0.2, 3.6], rot: [Math.PI / 2, 0, 0] }), part(box(0.9, 0.3, 4.0), '#fca5a5', { pos: [0, 0.95, 3.2] })]));
      head.add(b); barrel = b;
      break;
    }
    case 'frost': {
      head.position.y = 3.6;
      const crystal = mesh(merge([part(new THREE.OctahedronGeometry(1.9), '#a5f3fc', { scale: [1, 1.7, 1] }), part(new THREE.OctahedronGeometry(1.0), '#ecfeff', { pos: [0, 0, 0], scale: [1.4, 0.8, 1.4] })]));
      head.add(crystal); barrel = crystal;
      root.add(mesh(merge([part(cyl(0.7, 1.4, 1.9, 8), '#0e7490', { pos: [0, 1.6, 0] })])));
      break;
    }
    case 'flak': {
      head.position.y = 2.3;
      head.add(mesh(merge([part(cyl(2.1, 2.5, 2.2, 12), accent, { pos: [0, -0.2, 0] }), part(box(3.6, 1.0, 1.4), '#065f46', { pos: [0, 0.6, -0.4] })])));
      const b = mesh(merge([part(cyl(0.38, 0.38, 4.4, 8), '#1f2937', { pos: [1.1, 0.5, 1.5], rot: [1.0, 0, 0] }), part(cyl(0.38, 0.38, 4.4, 8), '#1f2937', { pos: [-1.1, 0.5, 1.5], rot: [1.0, 0, 0] })]));
      head.add(b); barrel = b;
      break;
    }
  }
  root.scale.setScalar(1.55);
  return { root, head, barrel };
}
