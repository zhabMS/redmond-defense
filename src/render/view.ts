import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MapRaw, FacilityKind } from '../core/types';
import type { Enemy, Facility, Sim, SimEvent, Tower } from '../core/sim';
import { ENEMIES, FACILITIES, TOWERS, towerStats, type EnemyType, type TowerType } from '../core/defs';
import { buildMapMeshes, type MapMeshes } from './mapmesh';
import { ENEMY_HEIGHT, enemyGeometry, towerModel } from './models';
import { Fx } from './fx';
import { MAX_LANE_DIST } from '../core/sim';
import { distToLanes } from '../core/world';
import type { Path } from '../core/path';

export const LANE_COLORS = [0xff5d5d, 0xffa13d, 0xd15dff, 0x3dd6c6];
const SKY = 0xcfe6f7;

function isMobile() { return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 900); }

const iconCache = new Map<string, THREE.Texture>();
export function iconTexture(kind: string, emoji: string, color: number, active: boolean): THREE.Texture {
  const key = kind + (active ? '+' : '-');
  let t = iconCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const col = '#' + new THREE.Color(color).getHexString();
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fillStyle = active ? col : 'rgba(255,255,255,0.92)'; g.fill();
  g.lineWidth = 8; g.strokeStyle = active ? '#ffffff' : col; g.stroke();
  g.font = '64px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.globalAlpha = active ? 1 : 0.85;
  g.fillText(emoji, 64, 70);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  iconCache.set(key, t);
  return t;
}

interface TowerVis { root: THREE.Group; head: THREE.Group; barrel: THREE.Object3D | null; level: number; recoil: number; deco: THREE.Object3D | null; baseY: number }
interface FacVis { f: Facility; sprite: THREE.Sprite; pole: THREE.Mesh; ring: THREE.Mesh; disc: THREE.Mesh; active: boolean; h: number }

export interface TapInfo { x: number; z: number; clientX: number; clientY: number; pointerType: string }

export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly mobile = isMobile();
  private sun: THREE.DirectionalLight;
  private sky!: THREE.Mesh;
  private map: MapMeshes;
  private levelGroup = new THREE.Group();
  private fx = new Fx();
  private towers = new Map<number, TowerVis>();
  private facs: FacVis[] = [];
  private enemyMesh = new Map<EnemyType, THREE.InstancedMesh>();
  private hpBack: THREE.InstancedMesh; private hpFill: THREE.InstancedMesh;
  private laneTex: THREE.Texture[] = [];
  private buildMask: THREE.Mesh | null = null;
  private ghost: { root: THREE.Group; ring: THREE.Mesh; disc: THREE.Mesh; type: TowerType | null } | null = null;
  private selRing: THREE.Mesh;
  private selDisc: THREE.Mesh;
  private hoverRing: THREE.Mesh;
  private pulse = 0;
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private ray = new THREE.Raycaster();
  private down: { x: number; y: number; t: number; id: number } | null = null;
  private flight: { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; fromD: number; toD: number } | null = null;
  autoOrbit = false;
  private perfFrames = 0; private perfSum = 0; private perfStage = 0;
  onTap: ((t: TapInfo) => void) | null = null;
  onHover: ((p: { x: number; z: number } | null) => void) | null = null;
  private tmpV = new THREE.Vector3();
  private m4 = new THREE.Matrix4();
  private qn = new THREE.Quaternion();
  private col = new THREE.Color();
  private baseMarker: THREE.Group | null = null;
  private portals: THREE.Mesh[] = [];
  private elapsed = 0;
  private camDistMax = 1500;

  constructor(readonly canvas: HTMLCanvasElement, readonly mapRaw: MapRaw) {
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.mobile, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.75 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = this.mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 1000, 3300);
    // gradient sky dome that follows the camera
    const skyGeo = new THREE.SphereGeometry(6000, 24, 12);
    const cols: number[] = []; const top = new THREE.Color(0x6fb0e8), hor = new THREE.Color(SKY), c = new THREE.Color();
    const pa = skyGeo.attributes.position;
    for (let i = 0; i < pa.count; i++) { const k = Math.max(0, pa.getY(i) / 6000); c.copy(hor).lerp(top, Math.pow(k, 0.6)); cols.push(c.r, c.g, c.b); }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    this.sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.sky.renderOrder = -10; this.scene.add(this.sky);
    this.camera = new THREE.PerspectiveCamera(42, 1, 4, 7000);

    // lights
    this.scene.add(new THREE.HemisphereLight(0xeaf4ff, 0xc9c4ad, 1.7));
    const sun = this.sun = new THREE.DirectionalLight(0xfff2da, 2.4);
    sun.castShadow = true;
    const ss = this.mobile ? 1024 : 2048;
    sun.shadow.mapSize.set(ss, ss);
    const sc = sun.shadow.camera; sc.left = -230; sc.right = 230; sc.top = 230; sc.bottom = -230; sc.near = 10; sc.far = 1200;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
    this.scene.add(sun, sun.target);

    this.map = buildMapMeshes(mapRaw, { shadows: true });
    this.scene.add(this.map.group, this.levelGroup, this.fx.group);

    // controls
    const controls = this.controls = new OrbitControls(this.camera, canvas);
    controls.enableDamping = true; controls.dampingFactor = 0.12;
    controls.screenSpacePanning = false;
    controls.minDistance = 35; controls.maxDistance = this.camDistMax;
    controls.minPolarAngle = 0.15; controls.maxPolarAngle = 1.32;
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    controls.listenToKeyEvents(window); controls.keyPanSpeed = 14;
    controls.panSpeed = 1.1; controls.zoomSpeed = 1.1; controls.rotateSpeed = 0.7;
    this.camera.position.set(-600, 330, -380); controls.target.set(-600, 0, -682);

    // enemies
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const t of Object.keys(ENEMIES) as EnemyType[]) {
      const mesh = new THREE.InstancedMesh(enemyGeometry(t), mat, t === 'boss' ? 16 : 260);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      this.scene.add(mesh); this.enemyMesh.set(t, mesh);
    }
    const quad = new THREE.PlaneGeometry(1, 1);
    const hb = (c: number) => { const m = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true }), 300); m.frustumCulled = false; m.count = 0; m.renderOrder = 20; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); this.scene.add(m); return m; };
    this.hpBack = hb(0x111827); this.hpFill = hb(0xffffff); this.hpFill.renderOrder = 21;

    // selection helpers
    const ringGeo = new THREE.RingGeometry(0.975, 1, 72).rotateX(-Math.PI / 2);
    const discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
    const rm = (c: number, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
    this.selRing = new THREE.Mesh(ringGeo, rm(0xffffff, 0.95)); this.selDisc = new THREE.Mesh(discGeo, rm(0xffffff, 0.12));
    this.hoverRing = new THREE.Mesh(ringGeo, rm(0xfff1a8, 0.9));
    for (const o of [this.selRing, this.selDisc, this.hoverRing]) { o.visible = false; o.position.y = 0.6; o.renderOrder = 5; this.scene.add(o); }

    canvas.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; this.autoOrbit = false; });
    canvas.addEventListener('pointerup', (e) => {
      const d = this.down; this.down = null;
      if (!d || e.pointerId !== d.id) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10 && performance.now() - d.t < 600) this.emitTap(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || !this.onHover) return;
      if (e.buttons) return;
      this.onHover(this.groundPoint(e.clientX, e.clientY));
    });
    canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.onHover?.(null); });
    canvas.addEventListener('wheel', () => { this.autoOrbit = false; }, { passive: true });
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private emitTap(e: PointerEvent) {
    const p = this.groundPoint(e.clientX, e.clientY);
    if (p) this.onTap?.({ x: p.x, z: p.z, clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType });
  }

  /** Adaptive quality: if real frames are slow, drop shadows and then resolution (skipped under automation). */
  perfTick(rawDt: number) {
    if (navigator.webdriver || this.perfStage >= 2 || rawDt > 0.5) return;
    this.perfSum += rawDt; this.perfFrames++;
    if (this.perfFrames < 120) return;
    const avg = this.perfSum / this.perfFrames;
    this.perfFrames = 0; this.perfSum = 0;
    if (avg > 0.034) {
      this.perfStage++;
      if (this.perfStage === 1) this.sun.castShadow = false;
      else this.renderer.setPixelRatio(1);
      this.resize();
    } else this.perfStage = 2;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  groundPoint(cx: number, cy: number): { x: number; z: number } | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, this.tmpV);
    return hit ? { x: hit.x, z: hit.z } : null;
  }

  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean; dist: number } {
    const v = new THREE.Vector3(x, y, z);
    const dist = v.distanceTo(this.camera.position);
    v.project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * r.width + r.left, y: (-v.y * 0.5 + 0.5) * r.height + r.top, visible: v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15, dist };
  }

  flyTo(x: number, z: number, dist?: number) {
    const to = new THREE.Vector3(x, 0, z);
    this.flight = { from: this.controls.target.clone(), to, t: 0, dur: 0.9, fromD: this.camera.position.distanceTo(this.controls.target), toD: dist ?? this.camera.position.distanceTo(this.controls.target) };
    this.autoOrbit = false;
  }
  /** Frame a set of points: pick the view angle and distance that fit them all (portrait phones get a rotated, taller fit that clears the HUD). */
  frame(points: { x: number; z: number }[]) {
    let cx = 0, cz = 0;
    for (const p of points) { cx += p.x; cz += p.z; }
    cx /= points.length; cz /= points.length;
    const portrait = this.camera.aspect < 0.9;
    const v = new THREE.Vector3();
    let best = { az: 0.3, d: Infinity, s: Infinity };
    const fits = (az: number, d: number) => {
      this.snapCamera(cx, cz, d, az);
      this.camera.updateMatrixWorld(true);
      for (const p of points) {
        v.set(p.x, 0, p.z).project(this.camera);
        if (Math.abs(v.x) > 0.82 || v.y > 0.74 || v.y < (portrait ? -0.42 : -0.6)) return false;
      }
      return true;
    };
    for (let k = 0; k < 16; k++) {
      const az = (k / 16) * Math.PI * 2;
      let lo = 150, hi = this.camDistMax;
      if (!fits(az, hi)) continue;
      for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (fits(az, mid)) hi = mid; else lo = mid; }
      const score = hi * (1 + 0.1 * Math.abs(Math.atan2(Math.sin(az), Math.cos(az))));
      if (score < best.s) best = { az, d: hi, s: score };
    }
    const d = Math.min(this.camDistMax, (Number.isFinite(best.d) ? best.d : 900) * 1.06);
    this.snapCamera(cx, cz, Math.max(d, 260), best.az);
  }
  snapCamera(x: number, z: number, dist: number, azimuth = 0) {
    this.flight = null;
    const polar = 0.95;
    this.controls.target.set(x, 0, z);
    this.camera.position.set(x + Math.sin(azimuth) * Math.sin(polar) * dist, Math.cos(polar) * dist, z + Math.cos(azimuth) * Math.sin(polar) * dist);
    this.controls.update();
  }

  // ---------- level setup ----------
  setLevel(sim: Sim) {
    this.clearLevel();
    const lv = sim.level;
    const lg = this.levelGroup;
    // lanes
    lv.lanes.forEach((lane, i) => {
      const color = LANE_COLORS[i % LANE_COLORS.length];
      const tex = chevronTexture(color);
      this.laneTex.push(tex);
      lg.add(laneRibbon(lane.path, 6.5, tex, 0.55));
      // air route
      const pts = [new THREE.Vector3(lane.air.pts[0], 14, lane.air.pts[1]), new THREE.Vector3(lane.air.pts[2], 14, lane.air.pts[3])];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color, dashSize: 6, gapSize: 9, transparent: true, opacity: 0.55, fog: false }));
      line.computeLineDistances();
      lg.add(line);
      // portal
      const portal = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(11, 1.1, 8, 36), new THREE.MeshBasicMaterial({ color }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 1.5;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 90, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      beam.position.y = 45;
      portal.add(ring, beam);
      portal.position.set(lane.spawn.x, 0, lane.spawn.z);
      lg.add(portal); this.portals.push(ring);
    });
    // base
    const base = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(16, 1.4, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 1.5;
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 120, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    beacon.position.y = 60;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture('base', '🏛️', 0xffd23f, true), depthTest: false, transparent: true }));
    spr.position.y = 46; spr.scale.setScalar(26); spr.renderOrder = 10;
    base.add(ring, beacon, spr);
    base.position.set(lv.base.x, 0, lv.base.z);
    lg.add(base); this.baseMarker = base;
    // facilities
    for (const f of sim.facilities) {
      const def = FACILITIES[f.kind];
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(f.kind, def.icon, def.color, false), transparent: true, depthTest: false }));
      const h = f.kind === 'food' || f.kind === 'bank' ? 16 : 26;
      sprite.position.set(f.x, h, f.z); sprite.renderOrder = 9; sprite.scale.setScalar(14);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, h, 5), new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.6 }));
      pole.position.set(f.x, h / 2, f.z);
      const r = f.radius || 22;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }));
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }));
      for (const o of [ring, disc]) { o.position.set(f.x, 0.5, f.z); o.scale.setScalar(r); o.renderOrder = 4; }
      lg.add(sprite, pole, ring, disc);
      this.facs.push({ f, sprite, pole, ring, disc, active: false, h });
    }
    // build mask
    this.buildMask = makeBuildMask(sim);
    this.buildMask.visible = false;
    lg.add(this.buildMask);
    this.camDistMax = 1500;
  }

  private clearLevel() {
    for (const t of this.towers.values()) this.scene.remove(t.root);
    this.towers.clear();
    this.facs = []; this.portals = []; this.laneTex = [];
    this.levelGroup.traverse((o: THREE.Object3D) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    this.levelGroup.clear();
    if (this.ghost) { this.scene.remove(this.ghost.root); this.ghost = null; }
    this.selRing.visible = this.selDisc.visible = this.hoverRing.visible = false;
  }

  setBuildMode(on: boolean) { if (this.buildMask) this.buildMask.visible = on; }

  // ---------- previews ----------
  setGhost(type: TowerType | null, x = 0, z = 0, valid = true, rangeMult = 1) {
    if (!type) { if (this.ghost) this.ghost.root.visible = false; return; }
    if (!this.ghost || this.ghost.type !== type) {
      if (this.ghost) this.scene.remove(this.ghost.root);
      const root = new THREE.Group();
      const m = towerModel(type, TOWERS[type].color);
      root.add(m.root);
      m.root.traverse((o: THREE.Object3D) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { const mt = (mesh.material as THREE.Material).clone() as THREE.MeshLambertMaterial; mt.transparent = true; mt.opacity = 0.6; mesh.material = mt; mesh.castShadow = false; } });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }));
      ring.position.y = disc.position.y = 0.7;
      root.add(ring, disc); this.scene.add(root);
      this.ghost = { root, ring, disc, type };
    }
    const g = this.ghost;
    g.root.visible = true; g.root.position.set(x, 0, z);
    const r = TOWERS[type].range * rangeMult;
    g.ring.scale.setScalar(r); g.disc.scale.setScalar(r);
    g.ring.position.set(0, 0.7, 0); g.disc.position.set(0, 0.7, 0);
    const c = valid ? 0x7dffb2 : 0xff6b6b;
    (g.ring.material as THREE.MeshBasicMaterial).color.setHex(c); (g.disc.material as THREE.MeshBasicMaterial).color.setHex(c);
    // ghost group scale compensation: ring radii are in world units, root has no scale
  }

  setSelection(target: { x: number; z: number; r: number; color?: number } | null) {
    if (!target) { this.selRing.visible = this.selDisc.visible = false; return; }
    this.selRing.visible = this.selDisc.visible = true;
    this.selRing.position.set(target.x, 0.65, target.z); this.selDisc.position.set(target.x, 0.6, target.z);
    this.selRing.scale.setScalar(target.r); this.selDisc.scale.setScalar(target.r);
    for (const o of [this.selRing, this.selDisc]) (o.material as THREE.MeshBasicMaterial).color.setHex(target.color ?? 0xffffff);
  }
  setHover(fac: Facility | null) {
    if (!fac) { this.hoverRing.visible = false; return; }
    this.hoverRing.visible = true; this.hoverRing.position.set(fac.x, 0.7, fac.z); this.hoverRing.scale.setScalar(fac.radius || 22);
  }

  // ---------- per-frame ----------
  private muzzleY = (tid: number) => { const t = this.towers.get(tid); return t ? t.baseY * 1.9 + 1 : 5; };

  render(dt: number, sim: Sim | null, events: SimEvent[], time: number) {
    this.elapsed += dt;
    // camera
    if (this.flight) {
      const f = this.flight; f.t += dt; const k = Math.min(1, f.t / f.dur), e = k * k * (3 - 2 * k);
      const target = this.tmpV.copy(f.from).lerp(f.to, e);
      const dir = this.camera.position.clone().sub(this.controls.target).normalize();
      const d = f.fromD + (f.toD - f.fromD) * e;
      this.controls.target.copy(target);
      this.camera.position.copy(target).addScaledVector(dir, d);
      if (k >= 1) this.flight = null;
    }
    if (this.autoOrbit) {
      const off = this.camera.position.clone().sub(this.controls.target);
      const a = dt * 0.05, cs = Math.cos(a), sn = Math.sin(a);
      this.camera.position.set(this.controls.target.x + off.x * cs - off.z * sn, this.camera.position.y, this.controls.target.z + off.x * sn + off.z * cs);
    }
    this.controls.update();
    // clamp target
    const B = this.mapRaw.bounds;
    const t = this.controls.target;
    const cx = Math.max(B.minX + 80, Math.min(B.maxX - 80, t.x)), cz = Math.max(B.minZ + 80, Math.min(B.maxZ - 80, t.z));
    if (cx !== t.x || cz !== t.z) { this.camera.position.x += cx - t.x; this.camera.position.z += cz - t.z; t.x = cx; t.z = cz; }
    this.sky.position.copy(this.camera.position);
    // sun follows target
    this.sun.position.set(t.x - 220, 380, t.z + 170); this.sun.target.position.set(t.x, 0, t.z);
    const dist = this.camera.position.distanceTo(t);
    const sh = Math.max(120, Math.min(300, dist * 0.55));
    const sc = this.sun.shadow.camera; if (sc.right !== sh) { sc.left = -sh; sc.right = sh; sc.top = sh; sc.bottom = -sh; sc.updateProjectionMatrix(); }

    // animate lane textures
    for (const tx of this.laneTex) tx.offset.x = -(this.elapsed * 0.6) % 1;
    for (const p of this.portals) { p.rotation.z += dt * 1.5; }
    this.pulse += dt;
    if (this.baseMarker) {
      this.baseMarker.children[0].scale.setScalar(1 + Math.sin(this.pulse * 3) * 0.04);
      const bd = this.camera.position.distanceTo(this.baseMarker.position);
      const sp = this.baseMarker.children[2] as THREE.Sprite;
      const bs = Math.max(14, Math.min(70, bd * 0.06)); sp.scale.setScalar(bs); sp.position.y = 40 + bs * 0.2;
    }
    // facility markers
    const cam = this.camera.position;
    for (const fv of this.facs) {
      const f = fv.f;
      const d = Math.hypot(cam.x - f.x, cam.y, cam.z - f.z);
      const s = Math.max(8, Math.min(50, d * (f.kind === 'food' || f.kind === 'bank' ? 0.019 : 0.032)));
      fv.sprite.scale.setScalar(s);
      fv.sprite.position.y = fv.h + s * 0.15;
      if (fv.active !== f.active) {
        fv.active = f.active;
        const def = FACILITIES[f.kind];
        (fv.sprite.material as THREE.SpriteMaterial).map = iconTexture(f.kind, def.icon, def.color, f.active);
        (fv.sprite.material as THREE.SpriteMaterial).needsUpdate = true;
      }
      const pr = 0.5 + 0.5 * Math.sin(this.pulse * 2.4 + f.x);
      fv.ring.visible = fv.disc.visible = !!(f.active && f.radius);
      (fv.ring.material as THREE.MeshBasicMaterial).opacity = f.active && f.radius ? 0.35 + 0.3 * pr : 0;
      (fv.disc.material as THREE.MeshBasicMaterial).opacity = f.active && f.radius ? 0.06 + 0.04 * pr : 0;
      (fv.pole.material as THREE.MeshBasicMaterial).opacity = f.active ? 0.9 : 0.45;
    }
    if (!sim) { this.renderer.render(this.scene, this.camera); return; }

    // towers
    const seen = new Set<number>();
    const tzs = 1.9 * Math.min(1.6, Math.max(1, this.camera.position.distanceTo(this.controls.target) / 520));
    for (const tw of sim.towers) {
      seen.add(tw.id);
      let tv = this.towers.get(tw.id);
      if (!tv) {
        const m = towerModel(tw.type, TOWERS[tw.type].color);
        m.root.position.set(tw.x, 0, tw.z);
        tv = { root: m.root, head: m.head, barrel: m.barrel, level: 0, recoil: 0, deco: null, baseY: m.head.position.y };
        this.scene.add(m.root); this.towers.set(tw.id, tv);
      }
      tv.root.scale.setScalar(tzs);
      if (tv.level !== tw.level) { this.setTowerLevel(tv, tw); }
      if (tw.type === 'frost') tv.head.rotation.y += dt * 1.2;
      else { let dl = tw.aim - tv.head.rotation.y; dl = Math.atan2(Math.sin(dl), Math.cos(dl)); tv.head.rotation.y += dl * Math.min(1, dt * 12); }
      if (tv.barrel && tw.type === 'frost') tv.barrel.position.y = Math.sin(this.pulse * 2 + tw.x) * 0.3;
      if (tw.type === 'pulse' || tw.type === 'rail' || tw.type === 'flak') tv.head.position.z = -tv.recoil * 0.5;
      tv.recoil = Math.max(0, tv.recoil - dt * 6);
    }
    for (const [id, tv] of this.towers) if (!seen.has(id)) { this.scene.remove(tv.root); this.towers.delete(id); }

    // events → fx
    for (const e of events) {
      if (e.k === 'shot' || e.k === 'beam') {
        const tid = e.k === 'shot' ? e.tid : -1;
        const tv = this.towers.get(tid); if (tv) tv.recoil = 1;
      }
    }
    this.fx.consume(events, this.muzzleY);
    this.fx.update(dt);

    // enemies
    const counts = new Map<EnemyType, number>();
    let nhp = 0;
    const camQ = this.camera.quaternion;
    // keep enemies readable when zoomed far out (portrait phones frame a wide area)
    const zs = Math.min(2.2, Math.max(1, this.camera.position.distanceTo(this.controls.target) / 380));
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      const mesh = this.enemyMesh.get(e.type)!;
      const i = counts.get(e.type) ?? 0;
      if (i >= mesh.instanceMatrix.count) continue;
      counts.set(e.type, i + 1);
      const def = e.def;
      const y = e.air ? 12 + Math.sin(this.elapsed * 3 + e.id) * 0.8 : 0;
      this.tmpV.set(e.x, y, e.z);
      this.qn.setFromAxisAngle(AXIS_Y, e.heading + (e.air ? Math.sin(this.elapsed * 2 + e.id) * 0.1 : 0));
      const sc = def.size * 1.6 * zs;
      this.m4.compose(this.tmpV, this.qn, SCALE.set(sc, sc, sc));
      mesh.setMatrixAt(i, this.m4);
      const flash = e.flash > 0;
      if (flash) this.col.setRGB(2.4, 2.4, 2.4); else if (e.slow > 0.05) this.col.setRGB(0.55, 0.85, 1.4); else this.col.setRGB(1, 1, 1);
      mesh.setColorAt(i, this.col);
      // health bar
      if (e.hp < e.maxHp || e.type === 'boss') {
        const f = Math.max(0, e.hp / e.maxHp);
        const w = (e.type === 'boss' ? 16 : e.type === 'tank' ? 9 : 6.5) * zs;
        const by = y + (e.air ? 8 : ENEMY_HEIGHT[e.type] * def.size * 1.6 * zs + 2.2);
        if (nhp < 300) {
          this.tmpV.set(e.x, by, e.z);
          this.m4.compose(this.tmpV, camQ, SCALE.set(w + 0.6, 1.3, 1));
          this.hpBack.setMatrixAt(nhp, this.m4);
          // fill anchored to left in camera space
          const off = new V3().set(-(w * (1 - f)) / 2, 0, 0.02).applyQuaternion(camQ);
          this.tmpV.add(off);
          this.m4.compose(this.tmpV, camQ, SCALE.set(Math.max(0.01, w * f), 0.9, 1));
          this.hpFill.setMatrixAt(nhp, this.m4);
          this.hpFill.setColorAt(nhp, this.col.setHSL(0.33 * f, 0.85, 0.5));
          nhp++;
        }
      }
    }
    for (const [t, mesh] of this.enemyMesh) {
      mesh.count = counts.get(t) ?? 0;
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.hpBack.count = this.hpFill.count = nhp;
    this.hpBack.instanceMatrix.needsUpdate = this.hpFill.instanceMatrix.needsUpdate = true;
    if (this.hpFill.instanceColor) this.hpFill.instanceColor.needsUpdate = true;

    this.renderer.render(this.scene, this.camera);
  }

  private setTowerLevel(tv: TowerVis, tw: Tower) {
    tv.level = tw.level;
    if (tv.deco) tv.root.remove(tv.deco);
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    for (let i = 1; i < tw.level; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.32, 6, 24), mat);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.9 + i * 0.55;
      g.add(ring);
    }
    tv.deco = g; tv.root.add(g);
    const s = 1 + (tw.level - 1) * 0.12;
    tv.head.scale.setScalar(s);
  }
  towerRangeWorld(t: Tower): number { return towerStats(TOWERS[t.type], t.level).range * t.rangeMult; }
}

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const SCALE = new THREE.Vector3();
const V3 = THREE.Vector3;

function chevronTexture(color: number): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  const col = '#' + new THREE.Color(color).getHexString();
  g.fillStyle = col; g.globalAlpha = 0.32; g.fillRect(0, 0, 64, 64); g.globalAlpha = 1;
  g.strokeStyle = col; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(14, 10); g.lineTo(42, 32); g.lineTo(14, 54); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function laneRibbon(path: Path, width: number, tex: THREE.Texture, y: number): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const step = 3;
  const n = Math.max(2, Math.ceil(path.length / step));
  const o = { x: 0, z: 0, heading: 0 };
  for (let i = 0; i <= n; i++) {
    const d = Math.min(path.length, (i / n) * path.length);
    path.at(d, o);
    const nx = Math.cos(o.heading), nz = -Math.sin(o.heading);
    pos.push(o.x + nx * width / 2, y, o.z + nz * width / 2, o.x - nx * width / 2, y, o.z - nz * width / 2);
    const u = d / (width * 1.6);
    uv.push(u, 0, u, 1);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.renderOrder = 3;
  return mesh;
}

function makeBuildMask(sim: Sim): THREE.Mesh {
  const lv = sim.level;
  const cell = 4;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const l of lv.lanes) for (const p of [l.path.pts, l.air.pts]) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  x0 = Math.floor((x0 - MAX_LANE_DIST) / cell) * cell; z0 = Math.floor((z0 - MAX_LANE_DIST) / cell) * cell;
  x1 = Math.ceil((x1 + MAX_LANE_DIST) / cell) * cell; z1 = Math.ceil((z1 + MAX_LANE_DIST) / cell) * cell;
  const w = (x1 - x0) / cell, h = (z1 - z0) / cell;
  const data = new Uint8Array(w * h * 4);
  // mark near-lane cells by stamping discs around lane samples
  const near = new Uint8Array(w * h);
  const stamp = (x: number, z: number, R = MAX_LANE_DIST, val = 1) => {
    const r = R / cell, cx = (x - x0) / cell, cz = (z - z0) / cell;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(h - 1, Math.ceil(cz + r)); j++)
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(w - 1, Math.ceil(cx + r)); i++)
        if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2 <= r * r) near[j * w + i] = Math.max(near[j * w + i], val);
  };
  for (const l of lv.lanes) for (const p of [l.path, l.air]) for (let d = 0; d <= p.length; d += cell * 2) { const q = p.at(d); stamp(q.x, q.z); stamp(q.x, q.z, 42, 2); }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!near[j * w + i]) continue;
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    if (!sim.world.ground.isFree(x, z)) continue;
    if (Math.hypot(x - lv.base.x, z - lv.base.z) < 10) continue;
    const o = (j * w + i) * 4;
    if (near[j * w + i] === 2) { data[o] = 20; data[o + 1] = 230; data[o + 2] = 170; data[o + 3] = 120; } else { data[o] = 90; data[o + 1] = 220; data[o + 2] = 200; data[o + 3] = 50; }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2);
  // DataTexture rows run along +z when flipY false: plane uv v maps z decreasing, so flip v
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  mesh.position.set((x0 + x1) / 2, 0.4, (z0 + z1) / 2);
  mesh.renderOrder = 2;
  return mesh;
}
export type { FacilityKind };
void distToLanes;
