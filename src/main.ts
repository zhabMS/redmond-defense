import './style.css';
import { GameView } from './render/view';
import { Sim, SIM_DT, type Facility, type SimEvent, type Tower } from './core/sim';
import { buildLevel, buildWorld, relevantFacilities, type World } from './core/world';
import { LEVELS } from './core/levels';
import { BOOST, ENEMIES, FACILITIES, MAX_TOWER_LEVEL, TOWERS, TOWER_ORDER, towerStats, type TargetMode, type TowerType } from './core/defs';
import type { MapRaw } from './core/types';
import { Bot } from './core/bot';
import { loadSave, recordResult, writeSave } from './save';
import { Sfx } from './audio';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const sfx = new Sfx();
const save = loadSave();
sfx.muted = save.muted;

interface State {
  sim: Sim | null; levelIdx: number; speed: number; paused: boolean; auto: boolean;
  shop: TowerType | null; selTower: number | null; selFac: string | null; hydrantArm: boolean; ghost: { x: number; z: number } | null;
  hoverFac: Facility | null; hover: { x: number; z: number } | null; ended: boolean; bot: Bot | null; tut: number; inMenu: boolean; endTimer: number; lastWaveCalled: number; ghostPending: boolean;
}
const S: State = { sim: null, levelIdx: 0, speed: 1, paused: false, auto: false, shop: null, selTower: null, selFac: null, hydrantArm: false, ghost: null, hoverFac: null, hover: null, ended: false, bot: null, tut: 0, inMenu: true, endTimer: 0, lastWaveCalled: 0, ghostPending: false };

let view: GameView;
let world: World;
let map: MapRaw;
const labelEls = new Map<string, HTMLDivElement>();

async function boot() {
  const msg = $('loading-msg');
  try {
    const res = await fetch(import.meta.env.BASE_URL + 'map.json');
    map = await res.json();
  } catch (e) { msg.textContent = 'Could not load the map data. Please refresh.'; throw e; }
  msg.textContent = 'Building Redmond…';
  await new Promise((r) => setTimeout(r, 30));
  world = buildWorld(map);
  try { view = new GameView($('game') as HTMLCanvasElement, map); } catch (e) { msg.textContent = 'Sorry, this browser cannot run WebGL, which the 3D game needs.'; document.querySelector('#loading .bar')?.remove(); throw e; }
  view.onTap = onTap; view.onHover = onHover;
  setupUi();
  showMenu(true);
  // background: show level 1 behind the menu
  previewLevel(0);
  $('loading').classList.add('hidden');
  requestAnimationFrame(loop);
  const w = window as any;
  w.__game = { S, get sim() { return S.sim; }, view, start: startLevel, world, Bot, SIM_DT };
  if (params.has('level')) {
    startLevel(Math.max(0, Number(params.get('level')) - 1));
    if (params.has('speed')) S.speed = Number(params.get('speed'));
    if (params.has('autoplay')) S.bot = new Bot(S.sim!, Number(params.get('skill') ?? 1));
    if (params.has('wave')) S.sim!.startWave();
  }
}

function previewLevel(idx: number) {
  const level = buildLevel(map, world.graph, LEVELS[idx]);
  const sim = new Sim(world, level, relevantFacilities(map, level));
  S.sim = sim; S.levelIdx = idx;
  view.setLevel(sim);
  view.snapCamera(level.base.x + 80, level.base.z + 40, 520, 0.6);
  view.autoOrbit = true;
}

function startLevel(idx: number) {
  const def = LEVELS[idx];
  const level = buildLevel(map, world.graph, def);
  const sim = new Sim(world, level, relevantFacilities(map, level));
  Object.assign(S, { sim, levelIdx: idx, speed: 1, paused: false, shop: null, selTower: null, selFac: null, hydrantArm: false, ghost: null, ended: false, bot: null, tut: save.tutorial ? 9 : 0, endTimer: 0, lastWaveCalled: 0, ghostPending: false });
  view.setLevel(sim);
  view.setBuildMode(false);
  view.setGhost(null); view.setSelection(null);
  // frame the base and the last ~450 m of every lane (far spawns stay off-screen; the player can pan out)
  const pts = [level.base, ...level.lanes.map((l) => l.path.at(Math.max(0, l.path.length - 450)))];
  view.frame(pts);
  view.autoOrbit = false;
  for (const el of labelEls.values()) el.remove();
  labelEls.clear();
  $('lvl-name').textContent = `${def.id}. ${def.name}`;
  showMenu(false);
  $('hud').classList.remove('hidden');
  $('end').classList.add('hidden');
  renderShop(); renderPanel(); renderWave(); syncSpeed();
}

// ---------------------------------------------------------------- UI
function showMenu(on: boolean) {
  S.inMenu = on;
  const m = $('menu');
  m.classList.toggle('hidden', !on);
  if (on) {
    renderLevels();
    $('btn-resume').classList.toggle('hidden', !(S.sim && !S.ended && $('hud').classList.contains('hidden') === false));
    if (S.sim && !S.ended && !$('hud').classList.contains('hidden')) S.paused = true;
  }
}

function renderLevels() {
  const box = $('levels'); box.innerHTML = '';
  LEVELS.forEach((d, i) => {
    const locked = d.id > save.unlocked;
    const b = save.best[d.id];
    const el = document.createElement('button');
    el.className = 'lvl' + (locked ? ' locked' : '');
    el.innerHTML = `<span class="num">${d.id}</span><h4>${d.name}</h4><p>${d.blurb}</p><div class="meta"><span>${d.spawns.length} lanes · ${d.endless ? 'endless' : d.waves + ' waves'}</span><span class="stars">${locked ? '🔒' : '★'.repeat(b?.stars ?? 0) + '☆'.repeat(3 - (b?.stars ?? 0))}</span></div><div class="meta"><span>${b ? 'Best ' + b.score : locked ? 'Win the previous level' : 'Not played yet'}</span></div>`;
    el.onclick = () => {
      if (locked) return;
      const inGame = S.sim && !S.ended && !$('hud').classList.contains('hidden') && S.sim.wavesStarted > 0;
      if (inGame && !confirm('Abandon the current game and start this level?')) return;
      sfx.unlock(); startLevel(i);
    };
    box.appendChild(el);
  });
}

function setupUi() {
  $('build').textContent = 'build ' + __BUILD__;
  $('btn-menu').onclick = () => showMenu(true);
  $('btn-resume').onclick = () => { showMenu(false); S.paused = false; syncSpeed(); };
  $('btn-help').onclick = () => $('help').classList.remove('hidden');
  $('btn-help-close').onclick = () => $('help').classList.add('hidden');
  $('btn-speed').onclick = () => { S.speed = S.speed >= 4 ? 1 : S.speed * 2; syncSpeed(); };
  $('btn-pause').onclick = togglePause;
  $('btn-sound2').onclick = () => $('btn-sound').click();
  $('btn-sound').onclick = () => { sfx.muted = !sfx.muted; save.muted = sfx.muted; writeSave(save); sfx.unlock(); syncSpeed(); };
  $('btn-wave').onclick = () => { sfx.unlock(); callWave(); };
  $('btn-auto').onclick = () => { S.auto = !S.auto; syncSpeed(); };
  $('btn-hydrant').onclick = () => {
    const sim = S.sim; if (!sim) return;
    if (sim.hydrantCd > 0) return toast(`Hydrant recharging (${Math.ceil(sim.hydrantCd)}s)`, 'bad');
    S.hydrantArm = !S.hydrantArm; clearBuild(); if (S.hydrantArm) toast('Tap a spot on the road to blast it', '');
    syncSpeed();
  };
  $('btn-retry').onclick = () => startLevel(S.levelIdx);
  $('btn-next').onclick = () => startLevel(S.levelIdx + 1);
  $('btn-end-menu').onclick = () => { $('end').classList.add('hidden'); $('hud').classList.add('hidden'); previewLevel(S.levelIdx); showMenu(true); };
  window.addEventListener('keydown', onKey);
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault());
  window.addEventListener('pointerdown', () => sfx.unlock(), { once: true });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  syncSpeed();
}

function syncSpeed() {
  $('btn-speed').textContent = `▶ ${S.speed}×`;
  $('btn-speed').classList.toggle('on', S.speed > 1);
  $('btn-pause').textContent = S.paused ? '▶' : '⏸';
  $('btn-sound').textContent = sfx.muted ? '🔇' : '🔊';
  $('btn-sound2').textContent = sfx.muted ? '🔇 Sound off' : '🔊 Sound on';
  $('btn-auto').classList.toggle('on', S.auto);
  $('btn-hydrant').classList.toggle('armed', S.hydrantArm);
}
function togglePause() { S.paused = !S.paused; syncSpeed(); toast(S.paused ? 'Paused' : 'Resumed', ''); }

function toast(text: string, kind: '' | 'bad' | 'good' = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = text;
  const box = $('toasts'); box.appendChild(el);
  while (box.children.length > 3) box.firstChild!.remove();
  setTimeout(() => el.remove(), 3300);
}
function popup(x: number, y: number, z: number, text: string, cls = '') {
  const p = view.project(x, y, z);
  if (!p.visible) return;
  const el = document.createElement('div');
  el.className = 'pop ' + cls; el.textContent = text; el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

function callWave() {
  const sim = S.sim; if (!sim || sim.over) return;
  if (S.tut < 3 && sim.towers.length === 0) { toast('Build at least one tower first! Pick one below.', 'bad'); sfx.play('error'); return; }
  if (sim.startWave()) { S.lastWaveCalled = sim.time; if (S.tut < 3) S.tut = 3; }
}

function clearBuild() {
  S.shop = null; S.ghost = null; view.setGhost(null); view.setBuildMode(false);
  view.canvas.style.cursor = '';
}
/** Best first-tower spot: free ground that covers the most lane length near the base, so newcomers get a strong opening. */
function suggestSpot(): { x: number; z: number } | null {
  const sim = S.sim; if (!sim) return null;
  const b = sim.level.base;
  const samples: { x: number; z: number }[] = [];
  for (const l of sim.level.lanes) for (let d = Math.max(0, l.path.length - 260); d <= l.path.length; d += 8) samples.push(l.path.at(d));
  let best: { x: number; z: number; s: number } | null = null;
  for (let x = b.x - 200; x <= b.x + 200; x += 8) for (let z = b.z - 200; z <= b.z + 200; z += 8) {
    if (!sim.canPlace(x, z).ok) continue;
    let s = 0;
    for (const p of samples) if ((p.x - x) ** 2 + (p.z - z) ** 2 < 34 * 34) s++;
    s -= Math.hypot(x - b.x, z - b.z) * 0.01;
    if (!best || s > best.s) best = { x, z, s };
  }
  return best;
}
function selectShop(t: TowerType | null) {
  S.selTower = null; S.selFac = null; S.hydrantArm = false;
  S.shop = S.shop === t ? null : t; S.ghost = null;
  view.setGhost(null); view.setBuildMode(!!S.shop); view.setSelection(null);
  view.canvas.style.cursor = S.shop ? 'crosshair' : '';
  if (S.shop) sfx.play('build');
  if (S.shop && S.tut < 2 && S.sim!.towers.length === 0) {
    const sp = suggestSpot();
    if (sp) { S.ghost = sp; S.ghostPending = true; view.setGhost(S.shop, sp.x, sp.z, true, rangeMultAt(sp.x, sp.z)); { const q = view.project(sp.x, 0, sp.z); const r = view.canvas.getBoundingClientRect(); if (q.y < 90 || q.y > r.height - 260 || q.x < 40 || q.x > r.width - 40 || !q.visible) view.flyTo(sp.x, sp.z); } toast('💡 Good spot: it covers both roads near City Hall', ''); }
  }
  renderShop(); renderPanel(); syncSpeed();
}
function selectTower(id: number | null) {
  clearBuild(); S.selFac = null; S.hydrantArm = false; S.selTower = id;
  const t = S.sim?.towers.find((q) => q.id === id);
  view.setSelection(t ? { x: t.x, z: t.z, r: towerStats(TOWERS[t.type], t.level).range * t.rangeMult } : null);
  renderShop(); renderPanel();
}
function selectFac(id: string | null) {
  clearBuild(); S.selTower = null; S.hydrantArm = false; S.selFac = id;
  const f = S.sim?.facilities.find((q) => q.id === id);
  view.setSelection(f ? { x: f.x, z: f.z, r: f.radius || 22, color: FACILITIES[f.kind].color } : null);
  renderShop(); renderPanel();
}

function onKey(e: KeyboardEvent) {
  if (S.inMenu || !S.sim) return;
  const k = e.key;
  if (k >= '1' && k <= '6') selectShop(TOWER_ORDER[Number(k) - 1]);
  else if (k === ' ') { e.preventDefault(); togglePause(); }
  else if (k === 'n' || k === 'N') callWave();
  else if (k === 'f' || k === 'F') { S.speed = S.speed >= 4 ? 1 : S.speed * 2; syncSpeed(); }
  else if (k === 'Escape') { clearBuild(); selectTower(null); selectFac(null); S.hydrantArm = false; syncSpeed(); }
  else if ((k === 'u' || k === 'U') && S.selTower) doUpgrade();
}

function snap(v: number) { return Math.round(v); }

function onHover(p: { x: number; z: number } | null) {
  S.hover = p;
  const sim = S.sim; if (!sim || !p) { view.setGhost(null); view.setHover(null); return; }
  if (S.shop && !S.hydrantArm) {
    const x = snap(p.x), z = snap(p.z);
    const ok = sim.canPlace(x, z).ok && sim.money >= TOWERS[S.shop].cost;
    view.setGhost(S.shop, x, z, ok, rangeMultAt(x, z));
    S.ghost = { x, z };
  }
  S.hoverFac = nearestFacility(p.x, p.z, -1, -1, 16);
  view.setHover(S.hoverFac && S.hoverFac.id !== S.selFac ? S.hoverFac : null);
}

function rangeMultAt(x: number, z: number) {
  const sim = S.sim!; let m = 0;
  for (const f of sim.facilities) if (f.active && (f.kind === 'school' || f.kind === 'library') && Math.hypot(f.x - x, f.z - z) <= f.radius) m = Math.min(0.3, m + 0.12);
  return 1 + m;
}

function nearestFacility(gx: number, gz: number, cx: number, cy: number, groundR: number, screenOnly = false): Facility | null {
  const sim = S.sim; if (!sim) return null;
  let best: Facility | null = null, bd = Infinity;
  for (const f of sim.facilities) {
    if (screenOnly) {
      const sp = view.project(f.x, 30, f.z);
      const sd = Math.hypot(sp.x - cx, sp.y - cy);
      if (sd < (view.mobile ? 26 : 22) && sd < bd) { bd = sd; best = f; }
      continue;
    }
    let d = Math.hypot(f.x - gx, f.z - gz);
    if (d > groundR * 2.2 && cx < 0) continue;
    if (cx >= 0) {
      const sp = view.project(f.x, 30, f.z);
      const sd = Math.hypot(sp.x - cx, sp.y - cy);
      const pr = view.mobile ? 34 : 26;
      if (sd < pr) d = Math.min(d, sd * 0.3);
    }
    if (d < groundR && d < bd) { bd = d; best = f; }
  }
  return best;
}

function onTap(t: { x: number; z: number; clientX: number; clientY: number; pointerType: string }) {
  const sim = S.sim; if (!sim || S.inMenu || sim.over) return;
  if (S.hydrantArm) {
    if (sim.castHydrant(t.x, t.z)) { S.hydrantArm = false; sfx.play('boom'); syncSpeed(); } else toast('Not ready', 'bad');
    return;
  }
  const touch = t.pointerType !== 'mouse';
  // towers and facilities have priority over building
  let tower: Tower | null = null, td = 7;
  for (const q of sim.towers) {
    const d = Math.hypot(q.x - t.x, q.z - t.z);
    const sp = view.project(q.x, 4, q.z);
    const sd = Math.hypot(sp.x - t.clientX, sp.y - t.clientY);
    const dd = Math.min(d, sd < 28 ? sd * 0.2 : 99);
    if (dd < td) { td = dd; tower = q; }
  }
  const fac = nearestFacility(t.x, t.z, t.clientX, t.clientY, 15);
  if (S.shop) {
    if (tower && td < 4.5) { selectTower(tower.id); return; }
    const iconHit = nearestFacility(t.x, t.z, t.clientX, t.clientY, 0.001, true);
    if (iconHit) { selectFac(iconHit.id); sfx.play('build'); return; }
    if (fac && !touch && !sim.canPlace(snap(t.x), snap(t.z)).ok) { selectFac(fac.id); return; }
    const x = snap(t.x), z = snap(t.z);
    if (touch) {
      if (S.ghost && Math.hypot(S.ghost.x - x, S.ghost.z - z) < 7 && S.ghostPending) { placeAt(S.ghost.x, S.ghost.z); return; }
      S.ghost = { x, z }; S.ghostPending = true;
      const ok = sim.canPlace(x, z).ok && sim.money >= TOWERS[S.shop].cost;
      view.setGhost(S.shop, x, z, ok, rangeMultAt(x, z));
      renderPanel();
      return;
    }
    placeAt(x, z);
    return;
  }
  if (tower && (!fac || td < 5)) { selectTower(tower.id); return; }
  if (fac) { selectFac(fac.id); sfx.play('build'); return; }
  if (tower) { selectTower(tower.id); return; }
  selectTower(null); selectFac(null);
}

function placeAt(x: number, z: number) {
  const sim = S.sim!; if (!S.shop) return;
  const type = S.shop;
  const r = sim.place(type, x, z);
  if (!r.ok) { toast(r.reason ?? 'Cannot build here', 'bad'); sfx.play('error'); return; }
  sfx.play('build');
  S.ghostPending = false;
  if (S.tut < 2) S.tut = 2;
  if (sim.money < TOWERS[type].cost || view.mobile) { clearBuild(); selectTower(r.tower!.id); } else { S.ghost = null; view.setGhost(null); renderPanel(); }
  renderShop();
}

function doUpgrade() {
  const sim = S.sim!; const r = sim.upgrade(S.selTower!);
  if (!r.ok) { toast(r.reason ?? 'Cannot upgrade', 'bad'); sfx.play('error'); return; }
  sfx.play('upgrade');
  selectTower(S.selTower);
}

// ---------------------------------------------------------------- panels
function stars(n: number) { return '★'.repeat(n) + '<span style="opacity:.25">' + '★'.repeat(MAX_TOWER_LEVEL - n) + '</span>'; }
const MODES: TargetMode[] = ['first', 'last', 'strong', 'close'];
const MODE_NAME: Record<TargetMode, string> = { first: 'First', last: 'Last', strong: 'Strongest', close: 'Closest' };

let panelKey = '';
function renderShop() {
  const sim = S.sim; const box = $('shop');
  if (!sim) return;
  const key = TOWER_ORDER.map((t) => (sim.money >= TOWERS[t].cost ? 1 : 0) + (S.shop === t ? 'S' : '')).join('');
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.innerHTML = '';
  TOWER_ORDER.forEach((t, i) => {
    const d = TOWERS[t];
    const el = document.createElement('button');
    el.className = 'card' + (S.shop === t ? ' sel' : '') + (sim.money < d.cost ? ' poor' : '');
    el.innerHTML = `<kbd>${i + 1}</kbd><div class="ic">${d.icon}</div><div class="nm">${d.name}</div><div class="pr">$${d.cost}</div>`;
    el.title = `${d.name}: ${d.tagline}`;
    el.onclick = () => { sfx.unlock(); selectShop(t); };
    box.appendChild(el);
  });
}

function boostLines(t: Tower): string {
  const sim = S.sim!; const out: string[] = [];
  for (const f of sim.facilities) {
    if (f.radius > 0 && Math.hypot(f.x - t.x, f.z - t.z) <= f.radius) {
      const d = FACILITIES[f.kind];
      out.push(`<span class="boost ${f.active ? '' : 'off'}" title="${d.blurb}">${d.icon} ${f.active ? d.title : d.title + ' (inactive)'}</span>`);
    }
  }
  return out.join('');
}

function renderPanel() {
  const sim = S.sim; const el = $('panel');
  if (!sim) return;
  let html = '';
  const closeBtn = '<button id="b-close" class="x" aria-label="Close">✕</button>';
  if (S.shop) {
    const d = TOWERS[S.shop]; const st = towerStats(d, 1);
    const touch = view.mobile;
    html = `<h3>${d.icon} ${d.name} <span style="margin-left:auto;color:var(--good)">$${d.cost}</span></h3><div class="sub desc">${d.tagline}. ${d.detail}</div>
      <div class="grid"><span>Damage <b>${Math.round(st.dmg)}</b></span><span>Rate <b>${st.rate.toFixed(1)}/s</b></span><span>Range <b>${Math.round(st.range)}m</b></span></div>
      <div class="hint">${touch ? (S.ghost && S.ghostPending ? 'Tap the preview again (or press Build) to place it.' : 'Tap the glowing teal ground to preview a spot.') : 'Click the glowing teal ground to build. Esc to cancel.'}</div>`;
    if (S.ghost) {
      const near = sim.boostsAt(S.ghost.x, S.ghost.z);
      html += near.map((f) => `<span class="boost ${f.active ? '' : 'off'}">${FACILITIES[f.kind].icon} ${f.name}: ${f.active ? FACILITIES[f.kind].title : 'inactive, tap to activate'}</span>`).join('');
    }
    if (touch && S.ghostPending && S.ghost) html += `<div class="row"><button class="buy" id="b-build">Build here ($${d.cost})</button><button id="b-cancel">Cancel</button></div>`;
    else html += `<div class="row"><button id="b-cancel">Cancel</button></div>`;
  } else if (S.selTower) {
    const t = sim.towers.find((q) => q.id === S.selTower);
    if (!t) { S.selTower = null; return renderPanel(); }
    const d = TOWERS[t.type]; const st = towerStats(d, t.level);
    const up = sim.upgradeCostOf(t);
    const nextSt = t.level < MAX_TOWER_LEVEL ? towerStats(d, t.level + 1) : null;
    const dm = t.type === 'frost' ? `Slow <b>${Math.round(st.slow * 100)}%</b>` : `Damage <b>${Math.round(st.dmg)}</b>${nextSt ? ` <small style="color:var(--good)">→${Math.round(nextSt.dmg)}</small>` : ''}`;
    html = `${closeBtn}<h3>${d.icon} ${d.name} <span style="color:var(--gold)">${stars(t.level)}</span></h3>
      <div class="grid"><span>${dm}</span><span>Rate <b data-dyn>${(st.rate * t.rateMult).toFixed(1)}/s</b></span><span>Range <b>${Math.round(st.range * t.rangeMult)}m</b></span></div>
      <div class="sub">Kills <b data-dyn>${t.kills}</b>${t.discount ? ` · upgrades ${Math.round(t.discount * 100)}% off` : ''}</div>${boostLines(t)}
      <div class="row"><button class="buy" id="b-up" ${up === null || sim.money < up ? 'disabled' : ''}>${up === null ? 'Max level' : `Upgrade $${up}`}</button>
      <button id="b-mode">🎯 ${MODE_NAME[t.mode]}</button><button class="sell" id="b-sell">Sell +$${sim.sellValue(t)}</button></div>`;
  } else if (S.selFac) {
    const f = sim.facilities.find((q) => q.id === S.selFac);
    if (!f) { S.selFac = null; return renderPanel(); }
    const d = FACILITIES[f.kind];
    const inRange = f.radius ? sim.towers.filter((t) => Math.hypot(t.x - f.x, t.z - f.z) <= f.radius).length : 0;
    html = `${closeBtn}<h3>${d.icon} ${f.name}</h3><div class="sub">${d.label} · <b>${d.title}</b>: ${d.blurb}</div>
      <div class="hint">${f.radius ? `Radius ${f.radius}m · ${inRange} tower${inRange === 1 ? '' : 's'} in range` : 'Global effect, no range limit.'}</div>
      <div class="row">${f.active ? `<button disabled>✓ Active</button>` : `<button class="buy" id="b-act" ${sim.money < f.cost ? 'disabled' : ''}>Activate $${f.cost}</button>`}</div>`;
  } else {
    const n = sim.towers.length;
    const hint = n === 0 ? 'Pick a tower below, then build beside the road.' : 'Tap a tower to upgrade it, or a floating icon ☕🏥🚓 to activate a local business.';
    html = `<div class="hint">${hint}</div>`;
    if (S.hoverFac) { const d = FACILITIES[S.hoverFac.kind]; html = `<h3>${d.icon} ${S.hoverFac.name}</h3><div class="sub"><b>${d.title}</b>: ${d.blurb} ${S.hoverFac.active ? '(active)' : '$' + S.hoverFac.cost}</div>`; }
  }
  const struct = html.replace(/(<b data-dyn>)[^<]*/g, '$1');
  if (struct === panelKey) {
    // same structure: refresh live numbers in place so buttons are never replaced under the pointer
    const tpl = document.createElement('div'); tpl.innerHTML = html;
    const olds = el.querySelectorAll('[data-dyn]'), news = tpl.querySelectorAll('[data-dyn]');
    olds.forEach((o, i) => { if (news[i] && o.textContent !== news[i].textContent) o.textContent = news[i].textContent; });
    return;
  }
  panelKey = struct;
  el.innerHTML = html;
  el.classList.toggle('idle', !(S.shop || S.selTower || S.selFac || S.hoverFac));
  document.body.classList.toggle('has-panel', !!(S.shop || S.selTower || S.selFac));
  const on = (id: string, fn: () => void) => { const b = el.querySelector('#' + id) as HTMLElement | null; if (b) b.onclick = fn; };
  on('b-cancel', () => { clearBuild(); renderShop(); renderPanel(); });
  on('b-build', () => { if (S.ghost) placeAt(S.ghost.x, S.ghost.z); });
  on('b-close', () => { selectTower(null); selectFac(null); view.setSelection(null); });
  on('b-up', doUpgrade);
  on('b-sell', () => { sim.sell(S.selTower!); sfx.play('coin'); selectTower(null); renderShop(); });
  on('b-mode', () => { const t = sim.towers.find((q) => q.id === S.selTower)!; sim.setMode(t.id, MODES[(MODES.indexOf(t.mode) + 1) % 4]); panelKey = ''; renderPanel(); });
  on('b-act', () => {
    const f = sim.facilities.find((q) => q.id === S.selFac)!; const r = sim.activate(f.id);
    if (!r.ok) { toast(r.reason ?? 'Cannot activate', 'bad'); sfx.play('error'); return; }
    sfx.play('facility'); toast(`${FACILITIES[f.kind].icon} ${f.name} is open for business! ${FACILITIES[f.kind].blurb}`, 'good'); popup(f.x, 34, f.z, `${f.name} — ${FACILITIES[f.kind].title}`, 'heal');
    if (S.tut < 4) S.tut = 4;
    renderShop(); panelKey = ''; renderPanel();
  });
}

function renderWave() {
  const sim = S.sim; if (!sim) return;
  const nw = sim.nextWave();
  const box = $('wave-preview');
  const btn = $('btn-wave') as HTMLButtonElement;
  if (!nw) { box.innerHTML = `<span>All waves launched</span>`; box.dataset.h = ''; btn.textContent = 'Final wave…'; btn.disabled = true; btn.classList.remove('ready'); return; }
  const parts = (Object.keys(nw.summary) as (keyof typeof ENEMIES)[]).map((k) => `<span class="${k === 'boss' ? 'boss' : ''}" title="${ENEMIES[k].name}: ${ENEMIES[k].desc}">${ENEMIES[k].icon}×${nw.summary[k]}</span>`);
  const air = (nw.summary.drone ?? 0) > 0 ? '<span style="color:#0e7490">✈ air!</span>' : '';
  const wh = `<span><b>Next:</b></span>${parts.join('')}${air}`;
  if (box.dataset.h !== wh) { box.dataset.h = wh; box.innerHTML = wh; }
  btn.disabled = false;
  const idle = sim.enemies.length === 0;
  btn.textContent = idle ? `▶ Start wave ${sim.wavesStarted + 1}` : `⏩ Next wave now (${sim.wavesStarted + 1})`;
  btn.classList.toggle('ready', idle);
}

function updateHud() {
  const sim = S.sim; if (!sim) return;
  const set = (id: string, v: string) => { const e = $(id).querySelector('b')!; if (e.textContent !== v) { e.textContent = v; return true; } return false; };
  set('stat-wave', `${sim.wavesStarted}/${isFinite(sim.totalWaves) ? sim.totalWaves : '∞'}`);
  if (set('stat-lives', String(sim.lives)) && sim.lives < lastLives) { $('stat-lives').classList.remove('flash'); void $('stat-lives').offsetWidth; $('stat-lives').classList.add('flash'); }
  lastLives = sim.lives;
  $('stat-lives').classList.toggle('low', sim.lives <= Math.ceil(sim.maxLives * 0.3) && !sim.over);
  set('stat-money', String(Math.floor(sim.money)));
  const inc = $('stat-income'); const it = sim.income > 0 ? `+${sim.income.toFixed(1)}/s` : '';
  if (inc.textContent !== it) inc.textContent = it;
  // hydrant
  const hb = $('btn-hydrant');
  hb.classList.toggle('hidden', !sim.hydrantUnlocked);
  (hb.querySelector('i') as HTMLElement).style.height = sim.hydrantCd > 0 ? (sim.hydrantCd / BOOST.hydrant.cooldown) * 100 + '%' : '0';
  renderShop(); renderWave();
  // tutorial banner
  if (S.tut < 2 && sim.towers.length > 0) S.tut = 2;
  if (S.tut === 2 && sim.wavesStarted > 0) S.tut = 3;
  const bn = $('banner');
  const msgs = ['👇 <b>Pick a tower</b> below. A preview shows a strong spot by the roads — tap the glowing ground to build there.', '▶ <b>Tower built!</b> Press <b>Start wave</b> when you are ready.', '', '☕ <b>Tip:</b> tap a floating ☕ or 🏥 icon to activate real Redmond businesses for bonuses.'];
  let m = '';
  if (S.tut === 0) m = msgs[0]; else if (S.tut === 2) m = msgs[1]; else if (S.tut === 3 && sim.towers.length >= 2 && sim.money >= 80 && sim.wavesStarted >= 1) m = msgs[3];
  if (m) { bn.innerHTML = m; bn.classList.remove('hidden'); } else bn.classList.add('hidden');
  if (S.tut === 3 && sim.facilities.some((f) => f.active)) S.tut = 9;
  if (S.tut >= 4 && !save.tutorial && S.tut !== 2) { save.tutorial = true; writeSave(save); }
  // panel live refresh for tower / facility
  if (S.selTower || S.selFac || S.shop) renderPanel();
}
let lastLives = 20;

const LABEL_KINDS_FAR = new Set(['hospital', 'fire', 'police', 'library', 'market', 'clinic']);
function updateLabels() {
  const sim = S.sim; if (!sim) return;
  updateLandmarks();
  const dist = view.camera.position.distanceTo(view.controls.target);
  for (const f of sim.facilities) {
    let show = false;
    if (f.id === S.selFac || f.id === S.hoverFac?.id) show = true;
    else if (LABEL_KINDS_FAR.has(f.kind)) show = dist < 1600;
    else if (f.kind === 'cafe' || f.kind === 'school') show = dist < 380;
    else show = dist < 230;
    let el = labelEls.get(f.id);
    if (!show) { if (el) el.style.display = 'none'; continue; }
    const p = view.project(f.x, 28, f.z);
    if (!p.visible) { if (el) el.style.display = 'none'; continue; }
    if (!el) { el = document.createElement('div'); el.className = 'lbl'; el.textContent = f.name.length > 26 ? f.name.slice(0, 25) + '…' : f.name; $('labels').appendChild(el); labelEls.set(f.id, el); }
    el.style.display = ''; el.classList.toggle('on', f.active);
    el.style.left = p.x + 'px'; el.style.top = (p.y + Math.max(10, Math.min(34, 5200 / p.dist * 1.2))) + 'px';
  }
}

const LM_ICON: Record<string, string> = { hall: '🏛️', park: '🌳', river: '🌊', trail: '🚲', transit: '🚌', hist: '🏰' };
const lmEls: HTMLDivElement[] = [];
function updateLandmarks() {
  const lms = map.landmarks ?? [];
  const dist = view.camera.position.distanceTo(view.controls.target);
  const on = !S.inMenu && dist < 1700;
  for (let i = 0; i < lms.length; i++) {
    let el = lmEls[i];
    const l = lms[i];
    const p = on ? view.project(l.x, 6, l.z) : null;
    if (!p || !p.visible) { if (el) el.style.display = 'none'; continue; }
    if (!el) { el = document.createElement('div'); el.className = 'lbl lm'; el.textContent = `${LM_ICON[l.t] ?? '📍'} ${l.n}`; $('labels').appendChild(el); lmEls[i] = el; }
    el.style.display = ''; el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  }
}

// ---------------------------------------------------------------- events
function handleEvents(evs: SimEvent[]) {
  const sim = S.sim!;
  let kills = 0, shots = 0, booms = 0;
  for (const e of evs) {
    switch (e.k) {
      case 'death': if (kills++ < 6) { popup(e.x, 6, e.z, `+$${e.reward}`); } sfx.play('kill'); break;
      case 'leak': { toast(`💥 Base hit! −${e.n} ❤️`, 'bad'); sfx.play('leak'); const h = $('hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); break; }
      case 'wave': { const w = sim.wave(e.index); toast(`🌊 Wave ${e.index + 1}${w.boss ? ' — BOSS!' : ''}`, ''); sfx.play('wave'); break; }
      case 'waveClear': toast(`✅ Wave ${e.index + 1} cleared +$${e.bonus}`, 'good'); sfx.play('coin'); break;
      case 'heal': popup(sim.level.base.x, 30, sim.level.base.z, `+${e.n} ❤️`, 'heal'); sfx.play('coin'); break;
      case 'shot': if (shots++ < 2) sfx.play('shot'); break;
      case 'beam': sfx.play('zap'); break;
      case 'boom': if (booms++ < 1 && e.kind !== 'frost') sfx.play('boom'); break;
      case 'end': S.ended = true; S.endTimer = 1.4; break;
      default: break;
    }
  }
}

function showEnd() {
  const sim = S.sim!; const won = sim.phase === 'won';
  const def = LEVELS[S.levelIdx];
  const isBest = recordResult(save, def.id, sim.score, sim.stars, won, LEVELS.length);
  sfx.play(won ? 'win' : 'lose');
  $('end-title').textContent = won ? '🎉 Redmond is safe!' : def.endless ? `💥 Survived ${sim.wavesCleared} wave${sim.wavesCleared === 1 ? '' : 's'}` : '💥 The base has fallen';
  $('end-stars').textContent = won ? '★'.repeat(sim.stars) + '☆'.repeat(3 - sim.stars) : '';
  $('end-stats').innerHTML = `<div><b>${def.name}</b></div><div>Waves cleared <b>${sim.wavesCleared}/${sim.totalWaves}</b> · Bots stopped <b>${sim.kills}</b></div><div>Score <b>${sim.score}</b>${isBest ? ' 🏆 new best!' : ` (best ${save.best[def.id]?.score ?? 0})`}</div>`;
  const lk = Object.entries(sim.leakBy).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
  const hint = won ? '' : lk ? `<div class="hint">Most leaks: ${ENEMIES[lk[0] as keyof typeof ENEMIES].icon} ${ENEMIES[lk[0] as keyof typeof ENEMIES].name}s. ${lk[0] === 'drone' ? 'Drones ignore roads: build Skyhook AA or Pulse Turrets under their dashed flight line.' : lk[0] === 'tank' || lk[0] === 'boss' ? 'Armor shrugs off weak shots: try Railgun or Arc Coil, and upgrade.' : 'Cover every lane, upgrade towers and activate coffee shops beside them.'}</div>` : '<div class="hint">Tip: spend your cash between waves and activate nearby businesses.</div>';
  $('end-stats').insertAdjacentHTML('beforeend', hint);
  $('btn-next').classList.toggle('hidden', !(won && S.levelIdx + 1 < LEVELS.length));
  $('end').classList.remove('hidden');
}

// ---------------------------------------------------------------- loop
let last = performance.now();
let acc = 0;
let uiTimer = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000;
  let dt = Math.min(0.1, raw); last = now;
  if (!S.inMenu && !S.paused) view.perfTick(raw);
  const sim = S.sim;
  let events: SimEvent[] = [];
  if (sim && !S.inMenu && !S.paused) {
    acc += dt * S.speed;
    let steps = 0;
    while (acc >= SIM_DT && steps < 14) {
      S.bot?.step(SIM_DT);
      sim.update(SIM_DT); acc -= SIM_DT; steps++;
    }
    if (steps >= 14) acc = 0;
    events = sim.events; sim.events = [];
    if (events.length) handleEvents(events);
    if (S.auto && !sim.over && sim.enemies.length === 0 && sim.nextWave() && sim.time - S.lastWaveCalled > 3 && sim.towers.length) callWave();
    if (S.ended && S.endTimer > 0) { S.endTimer -= dt; if (S.endTimer <= 0) showEnd(); }
  } else if (sim) { sim.events = []; }
  view.render(dt, sim, events, now / 1000);
  uiTimer -= dt;
  if (sim && !S.inMenu) { updateLabels(); if (uiTimer <= 0) { uiTimer = 0.12; updateHud(); } }
  else if (sim) updateLabels();
}

boot().catch((e) => { console.error(e); });
