# Hegemon Front

A territory war across Sengoku Japan, played in the browser. It is the summer of 1560: you lead one of ten great houses and push your borders across a pixel map of central Japan against rivals who are the real lords of that year, with the armies, habits and fates history gave them.

Play it at https://dylanist.github.io/hegemon-front/

## How to play

Press **Play** and click (or tap) the shimmering land next to yours. That is an attack: your troops start pushing at once and keep going until the land is taken, you stop them, or they run low.

| Do this | Desktop | Phone |
| --- | --- | --- |
| Attack | Click land next to yours | Tap it |
| Stop an attack | Click that land again, click its chip at the bottom, or press Esc | Tap it again, or tap its chip |
| How many troops go | 15%, 30%, 50% or All at the bottom; keys 1–4 or Shift + wheel | Tap 15%, 30%, 50% or All |
| Build | Right-click your land, pick a building | Press and hold your land |
| Bombard | Right-click enemy land near your siege battery | Press and hold it |
| Everything else | **Menu** (or M) | **Menu** |

- The side with more troops at a border wins ground. Forests, rivers and mountains help the defender, and so do castle towns.
- A front that pushes too far is **stretched**: its chip turns red and enemies retake that ground cheaply. Pull back in time.
- **Castle towns** raise your troop cap and fortify the land around them, **markets** earn gold, **ports** let your armies cross the sea, and a **siege battery** bombards enemy land within range (the scenario file sets which long-range weapon an era has).
- The menu holds upgrades (Army), alliances, salt trade and spies (Diplomacy), the timeline, leader cards and battle replays (Chronicle), and speed, sound and help (Game).
- Every rival is a real lord of 1560 who fights the way they did. After a battle that really happened, a card offers what really happened; leader cards tell their story and how history beat them.
- Hold 60% of the land to win, or the most when the scenario ends in 1590. The Takeda are the default start; the Oda are the hard one, with the Imagawa army already in Owari.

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
