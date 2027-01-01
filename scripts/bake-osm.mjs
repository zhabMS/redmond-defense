// Bakes scripts/raw/osm.json (Overpass output) into a compact public/map.json.
// Coordinates are local metres: x = east, z = south (three.js ground plane), origin = centre of the play area.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { BBOX } from './bbox.mjs';

const raw = JSON.parse(readFileSync('scripts/raw/osm.json', 'utf8'));
const lat0 = (BBOX.s + BBOX.n) / 2, lon0 = (BBOX.w + BBOX.e) / 2;
const R = 6371008.8, D = Math.PI / 180;
const proj = (lat, lon) => [R * (lon - lon0) * D * Math.cos(lat0 * D), -R * (lat - lat0) * D];
const r1 = (v) => Math.round(v * 10) / 10;
const flat = (g) => { const o = []; for (const p of g) { const [x, z] = proj(p.lat, p.lon); o.push(r1(x), r1(z)); } return o; };
const ringClosed = (g) => g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;

const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
{ const [x0, z0] = proj(BBOX.s, BBOX.w), [x1, z1] = proj(BBOX.n, BBOX.e); bounds.minX = x0; bounds.maxX = x1; bounds.minZ = z1; bounds.maxZ = z0; }

const ROAD = new Set(['motorway', 'motorway_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'service', 'pedestrian', 'cycleway', 'footway', 'path', 'track', 'construction']);
const roads = [], buildings = [], areas = [], waterways = [], rails = [], facilities = [];

const FAC = (t) => {
  const a = t.amenity, s = t.shop, l = t.leisure;
  if (a === 'cafe' || a === 'ice_cream') return 'cafe';
  if (a === 'hospital') return 'hospital';
  if (a === 'clinic') return 'clinic';
  if (a === 'fire_station') return 'fire';
  if (a === 'police') return 'police';
  if (a === 'school' || a === 'kindergarten' || a === 'prep_school' || a === 'college') return 'school';
  if (a === 'library') return 'library';
  if (a === 'townhall') return 'townhall';
  if (s === 'supermarket' || s === 'mall' || s === 'department_store') return 'market';
  if (a === 'restaurant' || a === 'fast_food' || a === 'food_court' || a === 'pub' || a === 'bar') return 'food';
  if (a === 'bank') return 'bank';
  return null;
};
const areaKind = (t) => {
  if (t.natural === 'water') return 'water';
  if (t.natural === 'wood' || t.landuse === 'forest') return 'wood';
  if (t.natural === 'scrub') return 'wood';
  if (t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'golf_course' || t.leisure === 'playground') return 'park';
  if (t.leisure === 'pitch') return 'pitch';
  if (t.landuse === 'grass' || t.landuse === 'meadow' || t.landuse === 'recreation_ground' || t.landuse === 'cemetery') return 'grass';
  return null;
};
const bHeight = (t, id) => {
  const h = parseFloat(t.height);
  if (h > 0) return Math.min(h, 80);
  const lv = parseFloat(t['building:levels']);
  if (lv > 0) return Math.min(lv * 3.3 + 1.5, 80);
  const b = t.building;
  const j = (id % 7) * 0.6;
  if (b === 'house' || b === 'detached' || b === 'residential') return 6.5 + j * 0.5;
  if (b === 'garage' || b === 'garages' || b === 'carport' || b === 'shed' || b === 'roof') return 3.2;
  if (b === 'apartments') return 14 + j;
  if (b === 'retail' || b === 'commercial') return 9 + j;
  if (b === 'industrial' || b === 'warehouse') return 9;
  return 8 + j;
};
const centroid = (g) => { let a = 0, b = 0; for (const p of g) { a += p.lat; b += p.lon; } return [a / g.length, b / g.length]; };

// stitch relation member ways into closed rings
function stitch(segs) {
  segs = segs.filter((s) => s.length > 1).map((s) => s.slice());
  const rings = [];
  const key = (p) => p.lat + ',' + p.lon;
  while (segs.length) {
    let cur = segs.pop();
    let guard = 0;
    while (key(cur[0]) !== key(cur[cur.length - 1]) && guard++ < 500) {
      const end = key(cur[cur.length - 1]);
      let idx = segs.findIndex((s) => key(s[0]) === end);
      if (idx >= 0) { cur = cur.concat(segs.splice(idx, 1)[0].slice(1)); continue; }
      idx = segs.findIndex((s) => key(s[s.length - 1]) === end);
      if (idx >= 0) { cur = cur.concat(segs.splice(idx, 1)[0].slice().reverse().slice(1)); continue; }
      break;
    }
    if (cur.length > 3 && key(cur[0]) === key(cur[cur.length - 1])) rings.push(cur);
  }
  return rings;
}

for (const e of raw.elements) {
  const t = e.tags || {};
  if (e.type === 'way' && e.geometry) {
    if (t.highway && ROAD.has(t.highway)) {
      roads.push({ k: t.highway, ...(t.name ? { n: t.name } : {}), ...(t.bridge && t.bridge !== 'no' ? { br: 1 } : {}), ...(t.tunnel && t.tunnel !== 'no' ? { tn: 1 } : {}), p: flat(e.geometry) });
    } else if (t.building && ringClosed(e.geometry)) {
      const p = flat(e.geometry.slice(0, -1));
      buildings.push({ p, h: Math.round(bHeight(t, e.id) * 10) / 10, ...(t.name ? { n: t.name } : {}) });
    } else if (t.waterway === 'river' || t.waterway === 'stream') {
      waterways.push({ p: flat(e.geometry), w: t.waterway === 'river' ? 14 : 4 });
    } else if (t.railway) {
      rails.push({ p: flat(e.geometry) });
    }
    const ak = areaKind(t);
    if (ak && ringClosed(e.geometry)) areas.push({ k: ak, p: flat(e.geometry.slice(0, -1)) });
  } else if (e.type === 'relation' && e.members) {
    const ak = areaKind(t);
    if (ak) {
      const outers = stitch(e.members.filter((m) => m.type === 'way' && m.role === 'outer' && m.geometry).map((m) => m.geometry));
      for (const r of outers) areas.push({ k: ak, p: flat(r.slice(0, -1)) });
    }
  }
  // facilities
  const fk = FAC(t) || (t.shop === 'mall' ? 'market' : null);
  if (fk && t.name !== undefined || (fk && ['hospital', 'fire', 'police', 'library', 'townhall'].includes(fk))) {
    let lat, lon;
    if (e.type === 'node') { lat = e.lat; lon = e.lon; }
    else if (e.type === 'way' && e.geometry) [lat, lon] = centroid(e.geometry);
    else if (e.type === 'relation' && e.bounds) { lat = (e.bounds.minlat + e.bounds.maxlat) / 2; lon = (e.bounds.minlon + e.bounds.maxlon) / 2; }
    if (lat === undefined) continue;
    const [x, z] = proj(lat, lon);
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) continue;
    facilities.push({ id: e.type[0] + e.id, k: fk, n: t.name || ({ hospital: 'Hospital', fire: 'Fire Station', police: 'Police Station', library: 'Library', townhall: 'City Hall' }[fk]), x: r1(x), z: r1(z), ...(t.brand ? { b: t.brand } : {}) });
  }
}
// de-duplicate facilities: same kind + name within 60 m (way + node for the same store)
const seen = [];
const fac2 = [];
for (const f of facilities.sort((a, b) => (a.id[0] === 'n' ? -1 : 1) - (b.id[0] === 'n' ? -1 : 1))) {
  if (seen.some((g) => g.k === f.k && g.n === f.n && Math.hypot(g.x - f.x, g.z - f.z) < 60)) continue;
  seen.push(f); fac2.push(f);
}
// named landmarks for on-map labels: [OSM name, label kind]; position = mean of in-bounds geometry (areas) or the middle of the in-bounds part (lines)
const LANDMARKS = { 'Redmond City Hall': 'hall', 'Marymoor Park': 'park', 'Downtown Park': 'park', 'Sammamish River': 'river', 'Sammamish River Trail': 'trail', 'Redmond Central Connector Trail': 'trail', 'Redmond Transit Center': 'transit', 'Clise Mansion': 'hist', 'Bear Creek': 'river', 'Heron Rookery Park': 'park', 'Luke McRedmond Landing': 'park' };
const inB = (x, z) => x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
const lmBest = new Map();
for (const e of raw.elements) {
  const n = e.tags && e.tags.name; const kind = LANDMARKS[n];
  if (!kind) continue;
  const geoms = e.type === 'node' ? [[{ lat: e.lat, lon: e.lon }]] : e.type === 'way' && e.geometry ? [e.geometry] : e.type === 'relation' && e.members ? e.members.filter((m) => m.geometry).map((m) => m.geometry) : [];
  const pts = geoms.flat().map((p) => proj(p.lat, p.lon)).filter(([x, z]) => inB(x, z));
  if (pts.length === 0) continue;
  const line = kind === 'river' || kind === 'trail';
  let x, z;
  if (line) { [x, z] = pts[Math.floor(pts.length / 2)]; } else { x = pts.reduce((a, p) => a + p[0], 0) / pts.length; z = pts.reduce((a, p) => a + p[1], 0) / pts.length; }
  const prev = lmBest.get(n);
  if (!prev || pts.length > prev.c) lmBest.set(n, { n, t: kind, x: r1(x), z: r1(z), c: pts.length });
}
const landmarks = [...lmBest.values()].map(({ c, ...l }) => l);
console.log('landmarks', landmarks);
const map = { v: 1, source: 'OpenStreetMap contributors (ODbL)', origin: { lat: lat0, lon: lon0 }, bounds, roads, buildings, areas, waterways, rails, facilities: fac2, landmarks };
mkdirSync('public', { recursive: true });
const out = JSON.stringify(map);
writeFileSync('public/map.json', out);
const byK = {}; for (const f of fac2) byK[f.k] = (byK[f.k] || 0) + 1;
console.log('bytes', out.length, { roads: roads.length, buildings: buildings.length, areas: areas.length, waterways: waterways.length, rails: rails.length, facilities: byK, bounds });
