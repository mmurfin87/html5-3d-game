# Sanctuary in Transit

[Play on GitHub Pages](https://mmurfin87.github.io/html5-3d-game/)

Pushes to main run the traversal tests and production build before GitHub Actions publishes the dist directory to Pages.

An HTML5 homeship traversal prototype. See [the design brief](GAME_DESIGN.md) for the broader game.

Use Node.js 24. Run `npm ci`, then `npm run dev`. Run `npm test` for traversal checks and `npm run build` for type checking and the static site in `dist/`. Serve that directory with `npm run preview`.

## A first walk

You start on deck 2, Habitat. Use WASD, arrows or the touch pad. Up always moves toward the bow. Walk left or right through the central doors to reach either exterior catwalk. Move along the rail with up/down. Return through the middle opening or one near either end.

Press E or tap the destination prompt on a striped ladder tile. From the starting position, go left two cells for Engineering or right two for Command. On either of those decks, go to the centerline five cells forward of the starting row. The express ladder there connects decks 1 and 3. Its enclosed shaft blocks the corresponding tile on deck 2.

## Layout

The grid has 11 columns and 15 rows per deck. Negative Z points forward. Movement is continuous within walkable cells. Edit links in src/ship.ts to change ladder endpoints. Deck indices in code start at zero. Ladders reserve the same grid coordinate on all intervening decks. The simulation advances at 60 Hz. Travel speed is fixed for this prototype. Crew, combat and power systems are future work.
