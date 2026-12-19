# Sanctuary in Transit

[Play on GitHub Pages](https://mmurfin87.github.io/html5-3d-game/)

Pushes to main run the traversal tests and production build before GitHub Actions publishes the dist directory to Pages.

An HTML5 homeship traversal prototype. See [the design brief](GAME_DESIGN.md) for the broader game.

Use Node.js 24. Run `npm ci`, then `npm run dev`. Run `npm test` for traversal checks and `npm run build` for type checking and the static site in `dist/`. Serve that directory with `npm run preview`.

## Charge by day, travel by night

Start parked at 14:00 on a cleared stretch of interstate with the solar wings deployed and the battery at 52%. Check the upper corners for speed, distance, charge, time and operating state.

| Button | Key | Action |
| --- | --- | --- |
| Retract solar / Deploy solar | P | Stow or extend both arrays. You can reverse them mid-stroke. |
| Walk / Truck view | V | Switch between the full truck and the character. Moving also enters walking mode. |
| Time ×1 / Time ×8 | T | Speed up the journey and charging cycle. Walking speed stays the same. |

A day lasts four minutes at normal speed. Let the battery charge until 18:00, then retract the panels. The truck accelerates automatically at night with the panels stowed. Deploying while in motion brakes before unfolding. At 06:00 the truck stops for the day. Deploy again to collect sunlight. Full extension is required. The charging rate peaks at noon and falls to zero at sunset. An empty battery leaves the truck parked until you recharge. Reloading resets the journey.

On a phone, use portrait or landscape. The lower-left pad controls movement. Solar, view and time buttons sit on the right.

## A first walk

Start on deck 2, Habitat. Use WASD, the arrow keys or the touch pad. In the overhead view, up moves toward the bow. Walk sideways through an open doorway to reach the catwalk. After the camera turns, release the direction key. Left and right now follow the rail, and up walks through an open doorway into the ship. A held key keeps its direction through the turn.

Stand on a striped ladder cell and hold the indicated direction. Up ascends and down descends. Release to pause or reverse to back out. Walk across the stripes sideways to pass a ladder. From spawn, walk two cells left and hold down for Engineering or two right and hold up for Greenhouse. The centerline ladder five cells forward connects Engineering and Greenhouse directly through a sealed Habitat shaft.

For wheel access, take either Engineering catwalk and walk three cells toward the bow or stern from the center doorway. Hold down at a striped opening. Left and right follow the wheel gangway. Hold up at either striped landing to return to Engineering.

## Layout

The grid has 11 columns and 15 rows per deck. The two lower maintenance gangways run outside the hull at X = ±6 on level -1. Negative Z points forward. Movement is continuous within walkable cells. Edit links in src/ship.ts to change ladder endpoints. Deck indices in code start at zero. Ladders reserve the same grid coordinate on all intervening decks. The simulation advances at 60 Hz. Maximum cruise speed is 32.4 km/h. Crew and combat are future work.
