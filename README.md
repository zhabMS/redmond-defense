# Redmond Defense

A 3D tower defense game played on the **real map of downtown Redmond, WA**. Rogue delivery bots and drones pour in along real roads toward Redmond City Hall (or Redmond Town Center), and you defend with towers and with the **real local businesses** around you: coffee shops, the hospital, the fire station, the police station, the library, supermarkets and more.

Runs in any modern desktop browser and on iPhone Safari (touch controls, capped pixel ratio, instanced and merged geometry).

![Gameplay: towers on a real Redmond street](docs/combat.png)

| | |
| --- | --- |
| ![Menu](docs/menu.png) | ![Facilities](docs/facility.png) |
| ![Phone layout](docs/phone.png) | ![Win screen](docs/win.png) |

## Play

**Live:** https://zhabms.github.io/redmond-defense/ (GitHub Pages, works on desktop and iPhone). Or run it yourself:

```sh
npm install
npm run dev        # http://localhost:5173
# or a production build:
npm run build && npm run preview
```

### How to play

- **Enemies follow the glowing lanes** along real roads. **Drones** ignore roads and fly the dashed straight lines, so they need anti-air near the base. Every enemy that reaches the base costs lives.
- **Build towers:** pick one in the bottom bar (or press `1`–`6`), then click/tap the teal glowing ground next to a road. On a phone, tap once to preview and tap again (or press *Build here*) to place. Tap a tower to upgrade (3 levels), sell (70% back) or change its targeting (first / last / strongest / closest).
- **Wake up local businesses:** tap a floating facility icon, read what it does, and pay to activate it. Boosts are spatial (towers must be inside the ring) or global, so *where* you build matters.
- **Waves:** press *Start wave* (or `N`). Calling waves early is allowed. *Auto* starts the next wave for you. Speed button cycles 1×/2×/3×, `Space` pauses.
- Camera: drag to pan, wheel or pinch to zoom, right-drag or two-finger twist to rotate.

### Real facilities and what they do

| Facility (OSM tag) | Effect once activated |
| --- | --- |
| ☕ Coffee shop (`amenity=cafe`) | **Caffeinated:** towers in the ring fire 35% faster |
| 🏥 Hospital (`amenity=hospital`) | **Emergency Ward:** +1 base life every 20 s |
| ⚕️ Urgent care / clinic (`amenity=clinic`) | +1 base life after every wave |
| 🚒 Fire station (`amenity=fire_station`) | Unlocks **Hydrant Blast**, a callable area strike + slow (35 s cooldown) |
| 🚓 Police station (`amenity=police`) | **Roadblock:** enemies inside the ring move 25% slower |
| 📚 Library / 🎒 School (`amenity=library/school`) | **Study Hall:** towers in range get +12% range and 25% cheaper upgrades |
| 🛒 Supermarket / mall (`shop=supermarket/mall/department_store`) | +$3 income every second |
| 🍔 Restaurant / fast food (`amenity=restaurant/fast_food`) | **Lunch Rush:** kills by towers in range pay +50% bounty |
| 🏦 Bank (`amenity=bank`) | +$30 at the end of every wave |

Several of the same kind stack with diminishing returns. Names on the map are the real OSM names (Starbucks, QFC, Kaiser Permanente Redmond Medical Center, Redmond Library, ...).

### Levels

1. **City Hall Stand** (2 lanes, 12 waves): defend Redmond City Hall.
2. **Town Center Siege** (3 lanes, 16 waves): defend Redmond Town Center.
3. **Rush Hour** (4 lanes, 20 waves): the whole invasion arrives at once in the centre of downtown.
4. **Endless Rush** (3 lanes, unlocked by beating level 3): survive as many waves as you can.

Winning a level unlocks the next. Best score and stars per level are saved in `localStorage`.

### Towers and enemies

Pulse Turret (cheap all-rounder), Mortar (splash, ground only, leads targets), Arc Coil (chain lightning), Railgun (long range, pierces armor and lines of enemies), Cryo Pylon (slows everything in range), Skyhook AA (triple damage vs drones).
Enemies: Delivery Bot, Scooter Bot (fast), Armored Hauler (armor), Drone (flying), Parcel Carrier (bursts into 3 bots), Mega Mainframe (boss on wave 10 and on the final wave).

## Map data

Area: downtown Redmond, WA (47.662–47.684 N, 122.138–122.108 W, about 2.2 × 2.4 km) including Redmond Town Center, City Hall, the Sammamish River and SR-520.

Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). The game never calls Overpass at runtime; it loads the baked `public/map.json`. To refresh the data:

```sh
npm run fetch-osm        # scripts/fetch-osm.mjs (Overpass) then scripts/bake-osm.mjs -> public/map.json
```

The bake projects lat/lon to local metres, keeps roads, buildings (with heights from `height` / `building:levels`), parks, water, rails and named facilities.

## Tests

```sh
npm test                 # unit tests: pathing, waves, damage, boosts, real-map lanes, a scripted full playthrough
npm run build && npm run e2e   # Playwright (system Chrome/Edge): loads the built game, clicks/taps, plays a wave, saves screenshots to shots/
npm run balance -- 0 1 1 10    # headless balance harness: a scripted player plays every level for 10 seeds
```

## Project layout

- `src/core/` pure game logic (no three.js): graph + Dijkstra pathing, lanes, waves, simulation, facilities, a scripted player (`bot.ts`).
- `src/render/` three.js: map meshes (merged geometry), models, effects, camera/controls, picking.
- `src/main.ts`, `src/style.css`, `index.html`: UI and game loop.
- `scripts/` OSM fetch/bake, balance harness, e2e, debug helpers.

`?level=2&autoplay=1&speed=3` in the URL starts a level with the scripted player (handy for demos).

## Round 2 notes

- **Phones:** portrait and landscape layouts (`docs/phone-portrait.png`, `docs/phone-portrait-panel.png`, `docs/phone-landscape.png`), 44px tap targets, safe-area insets, add-to-home-screen icon and manifest. The camera frames the base and the last 450 m of every lane, choosing the view angle that fits best on a tall screen.
- **Landmarks:** real OSM names are labelled on the map (Redmond City Hall, Sammamish River and Trail, Marymoor Park, Downtown Park, Transit Center...). Activating a business shows its real name.
- **First-time help:** selecting your first tower previews a strong build spot; the build area is brighter close to the lanes; a loss explains what leaked.
- **Deploying:** `npm run hooks` once (a pre-push hook dispatches the Pages workflow after pushes to main) or `npm run deploy` (push, dispatch, wait, verify `version.txt` on the live site). GitHub's own push trigger did not fire for this repo; the menu footer shows the live build id.

## Round 3 notes

- **Level 1 is now forgiving:** enemy routes are trimmed to ~480 m (first contact in about 30 s), no armor until wave 7, a single boss on the final wave, 25 lives, and the city's own landmark fires on enemies that get within 55 m of the base. `npm run balance -- 1 -1 1 12` plays a scripted *beginner* (5-7 Pulse Turrets near the suggested spot): it wins level 1 every time (`SLOPPY=50` drifts the placement 50 m off and still wins most runs); level 2 is winnable by it occasionally.
- **Portrait phones:** wave button hides while a build/tower/business card is open, early "call wave" needs a second tap, the card is compact, all 6 tower chips fit 390 px, labels avoid each other and the HUD, enemies and towers scale up when zoomed out.
- `scripts/facilities-check.mjs` checks in a real browser that the cafe speeds towers up and the hospital heals.
