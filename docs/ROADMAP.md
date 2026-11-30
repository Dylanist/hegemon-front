# Hegemon Front: developer notes

A single-player browser strategy game. You lead one of the great houses of Japan in the summer of 1560 and push territory across a pixel map against AI rivals who are the real daimyō of that year. The engine is written from scratch; it borrows the general idea of click-to-attack territory fronts from games like OpenFront but no code.

## Running it

```
npm install
npm run dev            # http://localhost:5173/hegemon-front/
npm test               # unit tests (Vitest)
npm run test:e2e       # browser tests on desktop and phone viewports (Playwright, builds first)
npm run build          # static site in dist/
npm run balance -- --games 200 --years 30   # AI-only matches, prints win rates
npm run map            # rebuild the scenario map (needs the raw data in .cache/, see below)
```

The site is static and deploys to GitHub Pages from `.github/workflows/deploy.yml` on every push to `main`. Vite's `base` is `/hegemon-front/`.

### Rebuilding the map

`scripts/build-map.ts` reads `src/scenarios/<id>/geography.json` and raw downloads in `.cache/` (not committed):

- `admin1.geojson`: Natural Earth 10m admin-1 states and provinces
- `lakes.geojson`: Natural Earth 10m lakes
- `terrain/7_<x>_<y>.png`: AWS Open Data terrain tiles (terrarium encoding), zoom 7

It projects with d3-geo (Mercator), scan-fills the prefecture polygons into a grid, samples elevation, derives rivers from flow accumulation over the elevation, classifies terrain, and grows each historical province from a seed point over the prefectures it overlaps (crossing ridges costs more, so borders follow watersheds). Province borders are therefore approximate.

## Architecture

```
src/engine/      pure simulation, no DOM: runs headless in tests and the balance script
  game.ts        Game: grid state, economy, buildings, upgrades, victory, change log
  combat.ts      fronts (attacks): costs, terrain, overextension, routs, withdrawal, landings
  battles.ts     battle records and deterministic replay frames
  ai.ts          AI brain driven by strategy presets
  scenario.ts    scenario data types, validation, map decoding
  calendar.ts    tick <-> historical date
  rng.ts         seeded generator; every random choice goes through it
src/scenarios/   one folder per scenario, data only
src/render/      canvas renderer for the map
src/game/        game loop (runner) and UI store (Zustand)
src/ui/          React components
src/audio/       synthesised sound effects
```

The simulation runs at 10 ticks per second; one in-game month is five seconds at normal speed. The renderer keeps a one-pixel-per-cell image and repaints only cells the engine marks dirty, then scales it up with nearest-neighbour sampling, so the per-frame cost is independent of map size.

Rules a scenario can extend hang off two hooks on `Game`: a history system (leaders, succession, counter-strategies) and a politics system (alliances, treaties, trade, spies). `createSystems()` attaches them.

### Combat model

A front is a pool of committed troops pushing into one target. Each cell costs troops based on the defender's troop density, terrain, and nearby posts or castle towns. Speed rises with the square root of the attacker's advantage, slowed by terrain. New ground is held by a garrison until it settles (about three months). A front holding more unsettled cells than its size allows is overextended: its fresh ground costs the enemy far less to retake, each retaken cell kills its garrison, and if it keeps losing ground it routs. Withdrawing saves most troops but gives up every unsettled cell, so it is a real choice rather than a free reset.

Armies are supplied from castle towns: ground more than 40 cells from the attacker's nearest city costs progressively more, and a house that has lost every city fights at a flat penalty. This keeps very large domains from rolling over distant land and makes cities worth building near a front.

### History model

`history.json` holds leaders, counter-strategies, historical battles and timeline events, each with sources. `src/engine/history.ts` applies them:

- Leaders die on their real date, or when a rule ties their death to an event (Yoshimoto if his march is routed by the Oda before mid-1561; Katsuyori, Ujimasa, Yoshikage and Tatsuoki if they lose their home province). Heirs bring a different AI strategy. A player's succession costs at most 10% of troops and a few months of slower growth, so it never ends the game.
- Each leader has a strategy preset in `src/engine/ai.ts` (grand march, methodical, fortress, schemer and so on). The AI's temper varies a little per seed.
- Counter-strategies change combat costs when a side fights a strategy the way history beat it (Okehazama, Nagashino, Odawara, outlasting Kenshin, the salt embargo) and the UI explains why.
- A major battle that matches a historical one by factions, provinces and date window is renamed and gets a "What really happened" panel.

### Politics model

`politics.json` sets the alliances and trade of 1560 (the Takeda–Hōjō–Imagawa alliance, the Matsudaira under the Imagawa, salt sold to landlocked Kai). `src/engine/politics.ts` handles:

- Treaties: alliance, ceasefire (one year), non-aggression pact (three years) and tribute (two years). AI acceptance is a deterministic score from the leader's diplomacy, your reputation, their opinion of you, shared enemies and relative strength, so the Council can say whether an offer is likely. Breaking a treaty costs reputation.
- Alliances: allies cannot attack each other, may march through each other's land, and an ally that borders an aggressor joins the war. AI lords with treacherous strategies may break an alliance with a weakened neighbour; Kenshin never does.
- Coalitions: once a house holds more than 18% of the land, its AI neighbours tend to ally against it.
- Trade: salt routes are drawn between capitals over land and sea. A route through the land of a house at war with either partner is blockaded; a neighbour can raid it for gold at the cost of a war and some reputation. Embargoes from the history data close routes for three years.
- Spies: count an army (exact troop numbers for six months), sabotage a front, or stir unrest. Agents can be caught, which costs reputation.

## Design

The look follows Momoyama-period folding screens (byōbu), the dominant visual art of the Sengoku period itself: gold-leaf grounds laid in square sheets, golden cloud bands (suyari-gasumi) that frame scenes, mineral pigments (azurite, malachite, cinnabar) and black lacquer. The HUD is built as those cloud bands floating over the map, which is the one bold element; everything else is quiet.

- Type: Shippori Mincho B1 for names and history, Zen Kaku Gothic New for numbers and controls. Only the Latin subsets are bundled; kanji fall back to the system's Japanese fonts to keep the download small.
- Colour: faction colours are saturated pigments chosen to stay distinct on gold land and blue sea; cinnabar is reserved for danger and the primary attack action.
- Information: the map is the interface. One contextual action at a time sits in the bottom band; details open on demand in a side scroll (desktop) or bottom sheet (phone). First-time tips explain each feature once.
- Icons are drawn for the game (nobori banner, koban, war fan, watch post); no icon library.
- Sound is synthesised with WebAudio (taiko, wooden clappers, plucked string).

What we took from strategy and history interfaces: Into the Breach's telegraphing (enemy fronts show strength and whether they are overextended before you commit), Polytopia's flat legible colour, and the "details on demand" pattern of good interactive history pieces.

### Stack choices that differ from the original plan

- Canvas 2D instead of PixiJS: the map is one small image scaled up; a WebGL scene graph adds weight without benefit.
- WebAudio synthesis instead of Howler: no audio files to license, host or download.
- Radix primitives styled directly with Tailwind instead of generated shadcn/ui components: the handful of components needed (dialog, tabs, slider, tooltip) carry a bespoke look, so the shadcn defaults would all have been overridden.
- CSS animation instead of Framer Motion or GSAP: the motion is a few transitions; a library is not needed.
- Natural Earth instead of historical-basemaps for borders: historical-basemaps has a single low-precision polygon for all of Japan in its 1530 and 1600 maps and is GPL-3.0, so it cannot give daimyō borders. The Seshat databank could not be reached when the scenario was researched, so no data was taken from it.

## Status

Performance, measured on the production build at four times game speed: 60 fps with the CPU throttled 2x at 1366x768, and 59 fps throttled 4x on a 390x844 phone viewport. The headless simulation runs about 5,000–7,500 ticks a second, so a 30-year match simulates in about four seconds.


- Battlefield (terrain, fronts, overextension, routs, withdrawal, sea landings, buildings, upgrades, fire bombs, battle replays): done.
- Leaders and history (leader cards, signature strategies, counter-strategies, what-really-happened panels, succession on real dates, timeline): done.
- Politics and economy (trade routes with blockades and raids, alliances with shared defence and betrayal, treaties with reputation, spies): done.

## Known issues

- Province borders are approximations grown from seed points, not surveyed boundaries.
- Kanji render in the system font, so seals look different across platforms.
- The map data is bundled into the main script (about 200 kB gzipped in total).
- AI-only balance (200 matches, 30 years each, no player): the Mōri finish as the largest house in 71.5% of matches and the Hōjō in 28%; nobody reaches the 60% victory share, and the largest average share is 24%. The two houses with the most room to grow on the edges of the map, both real regional powers of the period, win most AI-only games, so balance between the central houses still needs work. The AI Oda rarely survive without a player; with a player the Okehazama counter works as intended.

## Planned

1. A second scenario, Mongol-era Asia, to prove that new eras need only data files.
2. Saved games in local storage, and a seeded daily challenge with a shared starting position.
3. A naval layer: sea fronts, pirate allies such as the Murakami, and blockades at sea as well as on land.
4. Named castles as landmarks with their own garrisons and fall events (Inabayama, Odawara, Ichijōdani).
5. The Ikkō-ikki and other religious leagues as active houses, with their own way of fighting.

Smaller items: a kanji subset font so seals look the same everywhere, keyboard navigation of the map, and a Japanese translation.
