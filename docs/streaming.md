# Orlando streaming contract

## Spatial ownership

1. Index every edge between consecutive road nodes in every closed tile its centerline segment intersects. Include both complete original endpoints, even if both lie outside. Include both sides of a grid line and all tiles touching a corner. Never clip edges, snap positions or insert boundary nodes.
2. Keep the spatial index separate from identity. Tile A receives nodes 1–3, B receives 2–5 and C receives 4–6. Edges 2–3 and 4–5 appear twice on the wire and once in the scene. A new grid size changes membership only.
3. Resolve each node ID to one coordinate pair in a common projection. Preserve OSM longitude and latitude and string IDs. Lossless E7 integers, delta coding and compression are acceptable. Project before applying game scales. Use the same nearby rendering origin for every tile.
4. Retain an edge while any active tile references it. Pin anything needed by the vehicle, trailer, collision system or route. Acquire the replacement window before releasing the old one. Ignore stale responses. Arrival order, reversal and reload must yield the same geometry.
5. Preserve ordered way membership, attributes, junctions and restrictions. Never infer a junction from geometric overlap. Within a snapshot the preferred edge key is source way ID plus ordinal. The current Orlando export already joins some ways and lacks per-edge source way IDs. Its temporary key is snapshot version, exported road index and edge ordinal. Never persist this key across map updates.
6. Share tangent, grade, width and cross-section data at continuous joins. Use junction geometry at actual intersections. Keep bridge profiles, clearance, piers, approaches and marking phase independent of tile ownership. A future server may supply derived cross-sections alongside source nodes.
7. Terrain may use regular grids. Share border heights, include neighbors for normals and stitch resolution changes. Physics and roads must keep a stable elevation and triangle interpolation when visual detail changes.
8. Give buildings and structures stable identities. Preserve shared topology for large polygon subdivisions. Seed procedural scenery by world coordinates and feature identity. Persist gameplay edits separately from cached tiles.

## Implemented road surface prototype

Run `npm run dev` with Node 24. The dev and build hooks generate static files from the checked-in Orlando export. No remote map service is required. Open `/?route=orlando&start=interchange&stream=1`. Try `start=offramp` and `start=onramp` for the semi. Remove `stream=1` for the resident comparison.

- `maps/orlando/manifest.json` contains the road snapshot hash, tile size in metres and occupied keys. Absent keys are empty. The origin is the first main route node. X increases east and Z south using the route projection. Keys are floor indices joined by an underscore.
- `maps/orlando/{version}/{x}_{z}.json` contains `{version, edges, scenery}`. Each entry is `[roadIndex, ordinal, start, end]`. Each endpoint is `[nodeId, longitude, latitude]`. The source is © OpenStreetMap contributors under ODbL. See [map provenance](maps.md).
- The client requests a 7 × 7 window of 512 m tiles, validates endpoint pairs against the resident graph and batches each edge under one owner. Entering a new cell fetches missing tiles only. Geometry uses the full route spline and the original bridge tessellation. Each deck strip belongs to the edge containing its arc midpoint. Removed batches release GPU resources.
- Inspect browser Network requests for the manifest and versioned JSON. On failure the last successful window remains and requests retry after two seconds. A cold failure or driving past the loaded area can leave pavement missing. There is no driving interlock yet.
- Road surfaces, buildings, vegetation, land cover and USGS detail stream together. The routing graph and bridge fixtures remain resident. Independent routing, persistent caching and background mesh construction remain future work.

Run `node --test test/roadTiles.mjs` to check coverage, stale loads, ownership during I-4 travel and byte-level triangle positions with material colors against the resident USGS-draped interchange.


## Orlando USGS elevation stream

The same `stream=1` switch enables terrain. The build reads the checked-in USGS 3DEP extract and writes 594 detail tiles under `maps/orlando/terrain/{version}/`. The terrain manifest specifies a separate content version, dimensions, origin indices, spacing and cells per tile. The native 75 m grid gives 32 × 32 cells per tile (2.4 km) and 33 × 33 unsigned little-endian 16-bit metre samples in row-major order. Adjacent tiles include the same boundary samples. Keys are zero-based column and row from the northwest, joined by an underscore.

The terrain manifest supplies the origin elevation in metres. The sparse overview is now a build-time intermediate. The generator preserves exact borders and scenery anchors, interpolating distant samples between every fourth grid point.

Each `base_{x}_{z}.bin` block stores 129 × 129 little-endian unsigned 16-bit overview samples, spanning four terrain patches per side. Partial blocks repeat their last valid row or column. Keep only the blocks intersecting the mesh window and its one-cell normal border, plus any required by complete road edges. Sample native patches first and overview blocks elsewhere. The elevation datum stays fixed at the original map origin.

The snow shader uses one reusable 33 × 33 float height texture (4,356 bytes). Recenter it in whole USGS samples on the road window, clamping to the extract. Update its existing origin uniform and texels together on each publish. Abort superseded requests, stage incoming arrays alongside the current window, then release old references. Memory measurements for committed arrays exclude temporary staging, static startup data, browser caches and GPU copies.

The renderer centers a 13 × 13 window on the terrain patch containing the current road tile center. Six 2.4 km patches on each side cover the clear-weather view. Clip the window at the extract boundary. Keep overlapping meshes, dispose departing geometry before allocating replacements and reuse one material. Each patch uses 33 × 33 vertices and 16-bit indices. The 169 visible or potentially visible patches use at most 7,965,984 bytes of position, normal, UV and index arrays, excluding shared scratch space, renderer overhead and GPU copies.

Use global sample coordinates and compute normals with one extra cell on each available side. Copy only the interior and shared edges into the rendered patch. A sample change one cell inside a patch also invalidates the adjacent patch’s edge normals. Move the window even when the elevation values are unchanged.

Each move requests terrain around the road window plus padded bounds for complete edges. Validate tile lengths and shared borders before publishing either layer. Discard superseded loads. Restore departing interiors from the overview. Update terrain patches, snow heights and normals before draping new road meshes. Shared vertices and the same NE–SW cell diagonal preserve the original ground surface. If the terrain manifest fails the game tries the resident DEM. Later failures retain the previous window and retry.

For verification, watch Network for local base blocks and numbered terrain tiles. A successful streaming start skips both `overview.bin` and `orlando-dem.bin`. The I-4 regression uses generated binary files, compares active heights, nearby normals and snow samples during a moving drive, checks fixture bases and compares the full set of draped interchange triangles. It also checks corrupted borders, interrupted loads and stale updates.

## Buildings and vegetation

The simulator generator uses the existing Orlando route and building models to calculate collision-free tree positions in the original seeded order. Each 512 m file includes every building, tree and land-cover feature whose bounds touch the tile. Complete rings retain their geographic coordinates. Trees carry the original map-space center and height. Keys use building IDs, snapshot-local layer indices or the side and sample number of a tree. One active tile owns each key. Moving ownership replaces the complete batch and releases its old buffers. Building footprints are indexed from the live batches while bridge clearance spans stay registered separately.

Request terrain for the complete polygon bounds before creating meshes. At publication, position signs and piers using their original offsets plus the current ground height. The chart uses a resident road network and overview waterways from `network.json`. Its three detailed sheets load their own outlines on demand. The full Orlando scenery module is only needed for the build and resident comparison.

The I-4 interchange window contains water polygons but no building or tree samples in this export. Check street geometry there, then use Kissimmee and downtown Orlando for the building and vegetation crossing tests. The scenery window extends three tiles in each direction, so distant buildings can appear as the window advances.
