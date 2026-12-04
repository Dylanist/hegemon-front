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
src/ui/          React components (Hud, RadialMenu, Drawer, MapView, commands.ts)
src/audio/       synthesised sound effects
```

The simulation runs at 10 ticks per second; one in-game month is five seconds at normal speed. The renderer keeps a one-pixel-per-cell image and repaints only cells the engine marks dirty, then scales it up with nearest-neighbour sampling, so the per-frame cost is independent of map size.

Rules a scenario can extend hang off two hooks on `Game`: a history system (leaders, succession, counter-strategies) and a politics system (alliances, treaties, trade, spies). `createSystems()` attaches them.

### Combat model

A front is a pool of committed troops pushing into one target. Each cell costs troops based on the defender's troop density, terrain, and nearby castle towns. Speed rises with the square root of the attacker's advantage, slowed by terrain. New ground is held by a garrison until it settles (about three months). A front holding more unsettled cells than its size allows is overextended: its fresh ground costs the enemy far less to retake, each retaken cell kills its garrison, and if it keeps losing ground it routs. Withdrawing saves most troops but gives up every unsettled cell, so it is a real choice rather than a free reset.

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

## Controls

The game is built to pass one test: a new player is attacking within ten seconds without reading anything. The Playwright suite scripts it (`first ten seconds` in `tests/e2e/game.spec.ts`): load the page, press Play, click outward from the capital until a front starts, and fail if that takes more than ten seconds or if anything popped up on the way.

| Action | Desktop | Touch | Clicks |
| --- | --- | --- | --- |
| Attack | Left-click enemy or unclaimed land next to yours | Tap | 1 |
| Strength | 15 / 30 / 50 / All, always on screen; keys 1–4, Shift + wheel. Persists in local storage | Tap | 0 per attack |
| Cancel | Click the same land again (including ground the front just took), click its chip, or Esc | Tap | 1 |
| Build | Right-click own land, pick from the radial | Long-press, pick | 2 |
| Strike | Right-click enemy land, pick the strike | Long-press, pick | 2 |
| Everything else | One Menu drawer (M) | Menu | 1 to open |

`src/ui/commands.ts` holds what a click or a radial choice does; `MapView.tsx` only turns pointer events into those calls. Buildings are city, factory and port (the scenario names them castle town, market and port) plus the strike building. The strike is scenario data (`strike` in `scenario.json`): weapon type (`bombardment` or `missile`), building name, verb, cost, range, radius, power and cooldown. The 1560 scenario uses a siege battery that bombards; a later era sets `missile` and gets a silo, an arc and one large blast instead of a scattered barrage. The Technology upgrades raise strike damage and shorten the reload. Ports are needed to land troops across the sea.

## Design

The look follows Momoyama-period folding screens (byōbu), the dominant visual art of the Sengoku period itself: gold-leaf grounds, mineral pigments (azurite, malachite, cinnabar) and black lacquer. The map is the hero and fills the screen.

- Screen: only troops and gold (top left), the Menu button (top right), the strength control and chips for your own fronts (bottom). Nothing else stays on screen.
- Progressive disclosure: everything beyond attacking sits behind a right-click or long-press (build, strike, who leads them) or in the single Menu drawer (Army upgrades, Diplomacy with Council and Spies, Chronicle, Game). The drawer is a side panel on desktop and a bottom sheet on phones.
- Notices: at most one on screen, auto-dismissing after a few seconds, never stacked, and none in the first 30 seconds. Only gameplay reaches it (you are attacked, a front broke, an ally needs help). History goes to the Chronicle, which shows a dot on the Menu button.
- Hints: three only, each shown once and in context: attack (at the start, with the attackable land shimmering), build (once you can afford something, after the quiet start) and strike (after your first siege battery).
- History in layers: leader cards from the radial ("Who leads them") or the Chronicle; after a battle that really happened, one dismissible "What really happened" card, shown only when none of your fronts is fighting.
- Feedback: hover card with owner, leader and what a click would do; cursor changes over attackable land; drum sound and a rising troop count on launch; +N/−N over your fronts every second; the troop figure flashes green or red; strikes show a barrage or a missile arc. Phones get short vibrations.
- Colour: faction colours are Paul Tol's colour-blind-safe sets (bright, vibrant and muted), checked against the gold land and blue sea. Your own border is drawn light; unclaimed land is desaturated. The attackable band is a light/dark checker shimmering in opposite phase, so it reads on any faction colour.
- Accessibility: tap targets of at least 44 px, keyboard controls for every action except map building, focus moves into the radial menu, `prefers-reduced-motion` turns animations off.
- The default start is the Takeda, not the Oda. With a scripted first-time player (clicks the shimmering land now and then, never opens the menu) the Oda fell within ten years in all 30 test games, while the Takeda, Uesugi, Mōri and Hōjō survived all 20 each. The Oda are one tap away and marked as the hard start (`defaultFaction` and `hardStart` in the scenario).

Type: Shippori Mincho B1 for names and history, Zen Kaku Gothic New for numbers and controls (Latin subsets only; kanji fall back to system fonts). Icons are drawn for the game. Sound is synthesised with WebAudio (taiko, wooden clappers, plucked string).

### Stack choices that differ from the original plan

- Canvas 2D instead of PixiJS: the map is one small image scaled up; a WebGL scene graph adds weight without benefit. The canvas is capped at 1.5x pixel density, which keeps 60 fps on high-density laptops.
- WebAudio synthesis instead of Howler: no audio files to license, host or download.
- Radix primitives (dialog, tabs, tooltip) styled with Tailwind instead of generated shadcn/ui components, whose defaults would all have been overridden.
- CSS animation instead of Framer Motion or GSAP: the motion is a few transitions and keyframes.
- Natural Earth instead of historical-basemaps for borders: historical-basemaps has a single low-precision polygon for all of Japan in its 1530 and 1600 maps and is GPL-3.0, so it cannot give daimyō borders. The Seshat databank could not be reached when the scenario was researched.

## Status

All three feature phases and the interaction redesign are done.

- Battlefield (terrain, fronts, overextension, routs, withdrawal, ports and sea landings, buildings, upgrades, bombardment, battle replays).
- Leaders and history (leader cards, signature strategies, counter-strategies, what-really-happened cards, succession on real dates, timeline).
- Politics and economy (trade routes with blockades and raids, alliances with shared defence and betrayal, treaties with reputation, spies).
- Controls and interface as described above.

Measured on the production build, at four times game speed in a running war: 55–60 fps on a 1440x900 laptop viewport at 2x density with the CPU throttled 2x, and 59–60 fps on a Pixel 7 viewport throttled 4x. In the scripted first-ten-seconds test the first front starts 1.4 s after page load on desktop and 2.4 s on the phone viewport.

## Known issues

- Province borders are approximations grown from seed points, not surveyed boundaries.
- Kanji render in the system font, so seals look different across platforms.
- The map data is bundled into the main script (about 200 kB gzipped in total).
- AI-only balance (200 matches of 30 years, no player, rerun after the redesign with the same result): the Mōri finish as the largest house in 71.5% of matches and the Hōjō in 28%; nobody reaches the 60% victory share and the largest average share is 24%. The two houses with room to grow on the edges of the map win most AI-only games; balance between the central houses still needs work. Without a player the Oda survive 30 years in only 16% of matches.
- The Oda start is very hard for a new player: the Imagawa army is in Owari from the first day. Counter-attacking the Imagawa front once it is stretched, as Nobunaga did, is the way through, but nothing on the main screen points a new player to it.
- At the start view of the largest houses (Miyoshi, Takeda) each map cell is only about three pixels, so the shimmering band is thin; zooming in helps.
- Building has no keyboard path: the radial menu opens only from a right-click or long-press on the map.

## Planned

1. A short first-battle cue for hard starts: when an enemy front into your land is stretched, pulse it and let one click counter-attack it.
2. Saved games in local storage, and a seeded daily challenge with a shared starting position.
3. A second scenario in a later era, using `strike.weapon: "missile"` and silos, to prove new eras need only data files.
4. Keyboard map cursor (arrow keys to move, Enter to attack, B to build) so the whole game is playable without a pointer.
5. A naval layer: sea fronts, pirate allies such as the Murakami, and blockades at sea.

Smaller items: a kanji subset font so seals look the same everywhere, named castles as landmarks, and a Japanese translation.
