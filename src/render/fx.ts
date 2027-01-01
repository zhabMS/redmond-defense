import * as THREE from 'three';
import type { SimEvent } from '../core/sim';
import { TOWERS } from '../core/defs';

interface Tracer { active: boolean; t: number; dur: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; arc: number; color: THREE.Color; scale: number }
interface Beam { active: boolean; t: number; dur: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number; color: THREE.Color; w: number }
interface Boom { active: boolean; t: number; dur: number; x: number; y: number; z: number; r: number; color: THREE.Color; ring: boolean }

const UP = new THREE.Vector3(0, 0, 1);

/** Pooled, instanced visual effects: projectiles, beams and explosions. */
export class Fx {
  readonly group = new THREE.Group();
  private tracers: Tracer[] = [];
  private beams: Beam[] = [];
  private booms: Boom[] = [];
  private tMesh: THREE.InstancedMesh;
  private bMesh: THREE.InstancedMesh;
  private eMesh: THREE.InstancedMesh;
  private rMesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor() {
    const add = (geo: THREE.BufferGeometry, n: number, additive: boolean) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.setColorAt(0, new THREE.Color());
      this.group.add(mesh);
      return mesh;
    };
    for (let i = 0; i < 160; i++) this.tracers.push({ active: false, t: 0, dur: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, arc: 0, color: new THREE.Color(), scale: 1 });
    for (let i = 0; i < 120; i++) this.beams.push({ active: false, t: 0, dur: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, color: new THREE.Color(), w: 1 });
    for (let i = 0; i < 120; i++) this.booms.push({ active: false, t: 0, dur: 0, x: 0, y: 0, z: 0, r: 0, color: new THREE.Color(), ring: false });
    this.tMesh = add(new THREE.SphereGeometry(0.7, 6, 5), this.tracers.length, true);
    this.bMesh = add(new THREE.BoxGeometry(1, 1, 1), this.beams.length, true);
    this.eMesh = add(new THREE.SphereGeometry(1, 12, 8), this.booms.length, true);
    this.rMesh = add(new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2), this.booms.length, true);
    (this.rMesh.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
  }

  private take<T extends { active: boolean }>(pool: T[]): T | null {
    for (const p of pool) if (!p.active) { p.active = true; return p; }
    return null;
  }

  private towerColor(type: string) { return new THREE.Color(TOWERS[type as keyof typeof TOWERS]?.color ?? 0xffffff).lerp(new THREE.Color(0xffffff), 0.35); }

  consume(events: SimEvent[], muzzleY: (tid: number) => number) {
    for (const e of events) {
      switch (e.k) {
        case 'shot': {
          const t = this.take(this.tracers); if (!t) break;
          t.t = 0; t.dur = Math.max(0.08, e.flight);
          t.x0 = e.x; t.y0 = muzzleY(e.tid); t.z0 = e.z; t.x1 = e.tx; t.y1 = e.air ? 13 : 2.5; t.z1 = e.tz;
          t.arc = e.type === 'mortar' ? 22 : e.type === 'flak' ? 3 : 0;
          t.color.copy(this.towerColor(e.type)); t.scale = e.type === 'mortar' ? 2.0 : e.type === 'flak' ? 1.3 : 0.9;
          break;
        }
        case 'beam': {
          const col = this.towerColor(e.type);
          const wide = e.type === 'rail';
          for (let i = 0; i + 3 < e.pts.length; i += 2) {
            const b = this.take(this.beams); if (!b) break;
            b.t = 0; b.dur = wide ? 0.28 : 0.16; b.color.copy(col); b.w = wide ? 1.3 : 0.55;
            const y0 = i === 0 ? 5 : 3.5, y1 = 3.5;
            b.ax = e.pts[i]; b.ay = y0; b.az = e.pts[i + 1]; b.bx = e.pts[i + 2]; b.by = y1; b.bz = e.pts[i + 3];
          }
          break;
        }
        case 'boom': {
          const b = this.take(this.booms); if (!b) break;
          b.t = 0; b.x = e.x; b.z = e.z; b.r = e.r;
          if (e.kind === 'frost') { b.dur = 0.5; b.y = 0.7; b.ring = true; b.color.set(0x67e8f9); }
          else if (e.kind === 'hydrant') { b.dur = 0.9; b.y = 1; b.ring = false; b.color.set(0x38bdf8); b.r = e.r; }
          else if (e.kind === 'flak') { b.dur = 0.22; b.y = 7; b.ring = false; b.color.set(0x86efac); }
          else { b.dur = 0.4; b.y = 1.5; b.ring = false; b.color.set(0xfb923c); }
          break;
        }
        case 'death': {
          const b = this.take(this.booms); if (!b) break;
          b.t = 0; b.dur = 0.35; b.x = e.x; b.z = e.z; b.y = e.air ? 12 : 2.5; b.r = e.type === 'boss' ? 9 : e.type === 'tank' ? 4.5 : 3; b.ring = false; b.color.set(e.type === 'boss' ? 0xc4b5fd : 0xfde68a);
          break;
        }
        case 'build': {
          const b = this.take(this.booms); if (!b) break;
          b.t = 0; b.dur = 0.5; b.x = e.x; b.z = e.z; b.y = 0.8; b.r = 8; b.ring = true; b.color.set(0xffffff);
          break;
        }
        case 'pop': {
          const b = this.take(this.booms); if (!b) break;
          b.t = 0; b.dur = 0.9; b.x = e.x; b.z = e.z; b.y = 0.9; b.r = e.r; b.ring = true; b.color.set(e.color);
          break;
        }
        case 'leak': {
          const b = this.take(this.booms); if (!b) break;
          b.t = 0; b.dur = 0.7; b.x = e.x; b.z = e.z; b.y = 3; b.r = 12; b.ring = true; b.color.set(0xf87171);
          break;
        }
        default: break;
      }
    }
  }

  update(dt: number) {
    // tracers
    let n = 0;
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.t += dt;
      if (t.t >= t.dur) { t.active = false; continue; }
      const k = t.t / t.dur;
      this.v.set(t.x0 + (t.x1 - t.x0) * k, t.y0 + (t.y1 - t.y0) * k + t.arc * 4 * k * (1 - k), t.z0 + (t.z1 - t.z0) * k);
      this.s.setScalar(t.scale);
      this.m.compose(this.v, this.q.identity(), this.s);
      this.tMesh.setMatrixAt(n, this.m); this.tMesh.setColorAt(n, t.color); n++;
    }
    this.tMesh.count = n; this.tMesh.instanceMatrix.needsUpdate = true; if (this.tMesh.instanceColor) this.tMesh.instanceColor.needsUpdate = true;
    // beams
    n = 0;
    for (const b of this.beams) {
      if (!b.active) continue;
      b.t += dt;
      if (b.t >= b.dur) { b.active = false; continue; }
      const k = 1 - b.t / b.dur;
      const dx = b.bx - b.ax, dy = b.by - b.ay, dz = b.bz - b.az;
      const len = Math.hypot(dx, dy, dz) || 0.01;
      this.v.set((b.ax + b.bx) / 2, (b.ay + b.by) / 2, (b.az + b.bz) / 2);
      this.q.setFromUnitVectors(UP, this.s.set(dx / len, dy / len, dz / len));
      this.s.set(b.w * k, b.w * k, len);
      this.m.compose(this.v, this.q, this.s);
      this.bMesh.setMatrixAt(n, this.m); this.bMesh.setColorAt(n, this.c.copy(b.color).multiplyScalar(0.4 + 0.6 * k)); n++;
    }
    this.bMesh.count = n; this.bMesh.instanceMatrix.needsUpdate = true; if (this.bMesh.instanceColor) this.bMesh.instanceColor.needsUpdate = true;
    // booms
    let ne = 0, nr = 0;
    for (const b of this.booms) {
      if (!b.active) continue;
      b.t += dt;
      if (b.t >= b.dur) { b.active = false; continue; }
      const k = b.t / b.dur;
      const fade = (1 - k) * (1 - k);
      this.v.set(b.x, b.y, b.z);
      this.q.identity();
      if (b.ring) {
        this.s.set(b.r * (0.2 + 0.8 * k), 1, b.r * (0.2 + 0.8 * k));
        this.m.compose(this.v, this.q, this.s);
        this.rMesh.setMatrixAt(nr, this.m); this.rMesh.setColorAt(nr, this.c.copy(b.color).multiplyScalar(fade)); nr++;
      } else {
        this.s.setScalar(b.r * (0.35 + 0.65 * Math.sqrt(k)));
        this.m.compose(this.v, this.q, this.s);
        this.eMesh.setMatrixAt(ne, this.m); this.eMesh.setColorAt(ne, this.c.copy(b.color).multiplyScalar(fade * 0.9)); ne++;
      }
    }
    this.eMesh.count = ne; this.eMesh.instanceMatrix.needsUpdate = true; if (this.eMesh.instanceColor) this.eMesh.instanceColor.needsUpdate = true;
    this.rMesh.count = nr; this.rMesh.instanceMatrix.needsUpdate = true; if (this.rMesh.instanceColor) this.rMesh.instanceColor.needsUpdate = true;
  }
}
