# Sanctuary in Transit

[Play on GitHub Pages](https://mmurfin87.github.io/html5-3d-game/)

Pushes to main run the traversal tests and production build before GitHub Actions publishes the dist directory to Pages.

An HTML5 homeship traversal prototype. See [the design brief](GAME_DESIGN.md) for the broader game.

Use Node.js 24. Run `npm ci`, then `npm run dev`. Run `npm test` for traversal checks and `npm run build` for type checking and the static site in `dist/`. Serve that directory with `npm run preview`.

## A first walk

Start on deck 2, Habitat. Use WASD, the arrow keys or the touch pad. In the overhead view, up moves toward the bow. Walk sideways through an open doorway to reach the catwalk. After the camera turns, release the direction key. Left and right now follow the rail, and up walks through an open doorway into the ship. A held key keeps its direction through the turn.

Stand on a striped ladder cell and hold the indicated direction. Up ascends and down descends. Release to pause or reverse to back out. Walk across the stripes sideways to pass a ladder. From spawn, walk two cells left and hold down for Engineering or two right and hold up for Command. The centerline ladder five cells forward connects Engineering and Command directly through a sealed Habitat shaft.

For wheel access, take either Engineering catwalk and walk three cells toward the bow or stern from the center doorway. Hold down at a striped opening. Left and right follow the wheel gangway. Hold up at either striped landing to return to Engineering.

## Layout

The grid has 11 columns and 15 rows per deck. The two lower maintenance gangways run outside the hull at X = ±6 on level -1. Negative Z points forward. Movement is continuous within walkable cells. Edit links in src/ship.ts to change ladder endpoints. Deck indices in code start at zero. Ladders reserve the same grid coordinate on all intervening decks. The simulation advances at 60 Hz. Travel speed is fixed for this prototype. Crew, combat and power systems are future work.
