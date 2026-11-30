# Hegemon Front

A territory war across Sengoku Japan, played in the browser. It is the summer of 1560: you lead one of ten great houses and push your borders across a pixel map of central Japan against rivals who are the real lords of that year, with the armies, habits and fates history gave them.

Play it at https://dylanist.github.io/hegemon-front/

## How to play

- Pick a house. The Oda are the classic start: one small province, with the Imagawa army already marching through it.
- Tap land next to yours and press **Attack**. The slider sets how much of your army goes. The side with more troops at the border wins ground; forests, rivers and mountains favour the defender.
- New ground is held by part of the front until it settles (the stippled cells). A front that holds too much unsettled ground is **overextended**: its banner turns red and dashed, and striking that ground costs far less. Strike hard enough and the front routs.
- Tap your own banner to **withdraw**. Most of the troops come home, but you give up every cell that has not settled.
- Build **cities** (troop cap and growth), **markets** (gold) and **posts** (border defence). Buy upgrades under Military, Fronts and Technology.
- Coastal land makes salt. Without it your troops grow more slowly. Buy or sell it along trade routes in the **Council**, where you also make alliances, ceasefires, pacts and tribute demands. Breaking your word costs trust.
- **Spies** count an enemy army, sabotage a front or stir up unrest, but can be caught.
- Every rival is a real lord who fights the way they did. Their leader cards (tap their land, or open the Chronicle) give their story, strengths and how history beat them; beating them the same way earns a bonus. Leaders die when they did in history, and heirs play differently.
- After key battles such as Okehazama or Nagashino, compare your result with what really happened.
- Hold 60% of the land to win, or hold the most when the scenario ends in 1590.

Space pauses, 1–3 set the speed, A attacks the selected region and Esc closes panels.

## Running locally

Requires Node.js 22 or later.

```
npm install
npm run dev        # then open http://localhost:5173/hegemon-front/
npm test           # unit tests
npm run test:e2e   # browser tests
npm run build      # static site in dist/
```

## Data sources and licences

- Coastlines, prefecture boundaries and lakes: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Elevation: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (Mapzen/Tilezen). ETOPO1 terrain data from the U.S. National Oceanic and Atmospheric Administration; SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey.
- Historical facts are taken from the English Wikipedia articles cited in the scenario data files (text licensed CC BY-SA 4.0; the game paraphrases and links rather than copying). Army sizes and dates are marked in the data as sourced or as game estimates, and disputed points say so.
- [historical-basemaps](https://github.com/aourednik/historical-basemaps) (GPL-3.0) was consulted while planning but is not used or redistributed: it has no internal borders for Japan in this period.
- Fonts: Shippori Mincho B1 and Zen Kaku Gothic New, SIL Open Font License 1.1, via Fontsource.
- Province borders are approximations grown from historical province centres, not surveyed boundaries.
