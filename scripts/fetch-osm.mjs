// Fetches raw OSM data for the play area from Overpass and writes scripts/raw/osm.json.
// Then run `node scripts/bake-osm.mjs` to produce the compact public/map.json.
import { writeFileSync, mkdirSync } from 'node:fs';
import { BBOX } from './bbox.mjs';
const { s, w, n, e } = BBOX;
const bb = `${s},${w},${n},${e}`;
const query = `[out:json][timeout:120];
(
  way["highway"](${bb});
  way["building"](${bb});
  way["leisure"~"park|pitch|playground|garden|golf_course"](${bb});
  way["landuse"~"grass|forest|recreation_ground|meadow|cemetery"](${bb});
  way["natural"~"water|wood|scrub"](${bb});
  way["waterway"~"river|stream"](${bb});
  way["railway"](${bb});
  rel["natural"~"water|wood"](${bb});
  rel["leisure"~"park|golf_course"](${bb});
  rel["landuse"~"grass|forest|recreation_ground|meadow"](${bb});
  nwr["amenity"](${bb});
  nwr["shop"~"supermarket|convenience|mall|department_store"](${bb});
  nwr["leisure"~"fitness_centre|sports_centre"](${bb});
  nwr["tourism"~"hotel|museum"](${bb});
);
out body geom;`;
const endpoints = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
let data;
for (const url of endpoints) {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': 'redmond-defense-game/1.0 (one-off data bake)', 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: 'data=' + encodeURIComponent(query) });
    if (!res.ok) { console.error(url, res.status); continue; }
    data = await res.json();
    break;
  } catch (err) { console.error(url, err.message); }
}
if (!data) { console.error('all endpoints failed'); process.exit(1); }
mkdirSync('scripts/raw', { recursive: true });
writeFileSync('scripts/raw/osm.json', JSON.stringify(data));
console.log('elements', data.elements.length);
