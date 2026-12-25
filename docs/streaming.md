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

## Streamed roads

Run `npm run dev` with Node 24. The game opens on **Florida · OpenStreetMap**, which is `/?route=i4west`. The straight highway is `/?route=highway`. Development and production builds generate the [I-4 corridor](#i-4-corridor) only. The Orlando and Tampa examples below document offline regression fixtures. Run `node scripts/road-tiles.mjs` to generate those fixtures separately.

- `manifest.json` under `maps/orlando/` lists the snapshot, tile keys, projection origin, starts, road names, lengths, save identifiers, coarse chart lines and waterways. The chart supports distant destination selection. It lacks the junction graph and exact road controls. X increases east and Z south. Keys are floor indices joined by an underscore.
- Each `{version}/{x}_{z}.bin` carries roads and scenery. Road entries start with the exported road index, edge ordinal and two complete endpoints in [node ID, longitude, latitude] order. Extra controls, arc distances, road attributes and local bridge data reproduce the original curves, markings and deck heights even in isolation. The source is © OpenStreetMap contributors under ODbL. See [map provenance](maps.md).
- The client requests a 7 × 7 window of 512 m tiles, checks shared endpoints and assembles continuous runs of unique edges. Each deck strip belongs to the edge containing its arc midpoint. The window supplies driving geometry, junctions and bridge fixtures. Only missing tiles are fetched on moves. Departing batches release GPU resources.
- Failed requests retain the previous window and retry after two seconds. Driving waits for initial publication and pauses beyond 2.5 tile widths on either axis from the published center.

### Binary packets

Each versioned road, scenery or routing file is one zlib stream containing a MessagePack object. The client checks the SIT1 format, snapshot and tile key before publication. The manifest and detailed paper chart sheets remain JSON. Terrain keeps its existing binary grid format.

The geometry field uses the Florida archive’s vector record encoding. Each consecutive run contains a road identifier, first edge ordinal, point count and tag byte length as zigzag varints. Orlando uses snapshot road indices and zero inline tag bytes. Attributes live in the packet. Node ID and E7 longitude and latitude deltas reset to zero at each run. Context entries follow edge order and retain double precision. The importer rejects unrepresentable coordinates or IDs.

After building, run `node scripts/check-florida.mjs /path/to/archive` with the Florida sizing archive to compare Orlando’s DEM and the interchange window against the original statewide blocks. The state archive uses raw OSM ways and lacks the game’s curve, grade and routing data. It is an external verification source. No Florida-wide assets are published with this build.

### Pathfinding beyond the window

The build partitions Orlando into 50 populated routing regions based on 4,096 m squares. An edge touching multiple squares belongs to the first key in sorted order for routing. The 512 m render tiles still carry complete overlapping edges. A portal is an original OSM node shared by edges in different regions. A geometric crossing alone creates no connection.

For each region, compute directed shortest distances from each portal to the next portals, stopping expansion at those nodes. Store these shortcuts and the region owning each road distance interval in `{version}/regions.bin`. Keep detailed original edges in `{version}/route_{x}_{z}.bin`.

A local trip can use the loaded driving window. For longer trips the client fetches the directory and the regions containing the start, waypoints and goal. Dijkstra searches these detailed graphs together with the other regions’ shortcuts. Fetch the selected intermediate regions once and repeat the search using only their original edges and the endpoint regions. Publish a single itinerary after every leg connects. The temporary graph can then be released. Costs use distance and one-way rules. Turn restrictions and vehicle clearance are still outside the search.

The Orlando regression test uses a northbound Turnpike waypoint to send the van through the ramp to I-4 east. A direct trip otherwise follows surface streets.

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

Request terrain for the complete polygon bounds before creating meshes. At publication, position signs and piers using their original offsets plus the current ground height. The chart uses the manifest overview. Its three detailed sheets load their own outlines on demand. The full Orlando scenery module is only needed for the build and resident comparison.

The I-4 interchange window contains water polygons but no building or tree samples in this export. Check street geometry there, then use Kissimmee and downtown Orlando for the building and vegetation crossing tests. The scenery window extends three tiles in each direction, so distant buildings can appear as the window advances.

## Tampa district from the Florida archive

The Tampa fixture exercises the westbound I-4 transfer onto southbound I-275. The player-facing Florida map includes this transfer along with the rest of the corridor.

The input `scripts/tampa.blocks` contains selected zlib blocks from the Florida sizing archive, packaged using MessagePack. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), distributed under ODbL 1.0, from [Geofabrik Florida](https://download.geofabrik.de/north-america/us/florida.html) snapshot 2026-12-20. Terrain comes from USGS 3DEP 1 arc second samples resampled onto the archive’s 75 m grid. To reproduce the input with the same archive, run `node scripts/extract-florida.mjs /path/to/archive`. Only the selected blocks are required by the normal build.

The extractor takes a 17 by 11 window of 512 m road and scenery blocks with additional elevation coverage. The district builder reconstructs runs by source way and ordinal. Gaps in the ordinal sequence remain gaps. The builder uses a local projection centered near the interchange and resamples the elevation grid into that projection. Negative or missing heights use sea level. Scenery includes complete buildings, waterways and selected closed land polygons whose first node was in the extract. Unresolved relation polygons and procedural trees are omitted.

Bridge tags select raised road sections, with positive layers capped at two and a default of one. Lane counts use OSM tags or estimates. The builder propagates approach heights through connected nodes and generates deck collision spans and supports. These are gameplay estimates. The planner accounts for direction but does not resolve turn restrictions or guarantee vehicle clearance.

After `node scripts/road-tiles.mjs`, run `node scripts/check-tampa.mjs` to replay the complete transfer against generated terrain, streamed building footprints and deck clearances. The test rejects requests outside Tampa and checks that navigation uses the routing directory, follows a motorway ramp, crosses multiple windows and arrives on I-275.

## I-4 corridor

Open the game, or `/?route=i4west`, to start the homeship northbound on Florida’s Turnpike near St. Cloud toward I-4. The Kissimmee to Tampa regression drive goes through Celebration, SR 417 and I-4 north of central Lakeland. The corridor also includes the I-4 approach from downtown Orlando. Older Orlando and Tampa links open the Florida drive. Retired map saves remain in local storage and are separate from the corridor slots.

The source file `scripts/i4.blocks` uses the same Geofabrik Florida snapshot, ODbL attribution and USGS source as Tampa. Regenerate it with `node scripts/i4-source.mjs /path/to/archive`. Road coverage follows I-4 and US 192 with two neighboring tiles on each side and an extension to I-275. Scenery uses a one-tile margin. This is a strip map and local side streets can end at its edges.

A building can be drawn by hand instead of worked out from its footprint. The drawing is a module in `scripts/buildings`, in metres, with the rooms of each storey, the outside doors, the stairs and any columns. `scripts/blueprint.mjs` turns it into whole cells when the map is built: where each storey has floor, a roof to walk on, a hall open to the storey below or something solid, and whether a wall, window, door or railing runs along each side of each cell. It puts a wall around every room, a door from every room to a corridor, windows along the outside and railings at every drop, and it fails if any floor cannot be reached from an outside door. The result goes out in the tile with the building, under `plan`, and the drawing and the compiler are part of the map’s version. `src/blueprint.ts` reads it for the server and the page alike. Storeys need not match: one can stand out over open ground on columns, or stop short of the one below and leave its roof to walk on.

In a drawn building the dead follow people up and down the stairs. The first time anything gives chase there, the building works out the steps from every cell of every storey to each end of each flight; after that a chase costs one more pass over the storey its quarry is on, kept while they stay within two cells. Nobody is reached from the floor above or below. In a building worked out from its footprint the dead still stop at the foot of the stairs. Rounds from mounted guns stop at the walls of any building someone on foot has come near, as rounds from guns in the hand do; they pass through windows and doorways, over railings and under a floor that stands on columns.

A drawing can also list mounted guns: where the gunner stands, on which level, and which way the gun faces. The build puts each at the first thing to stand at within two metres that way: over a railing or parapet, in a window, in a doorway, or at a port it cuts in a wall. With none of those there, the gun stands on the floor where it was drawn. The map’s manifest lists the buildings that have guns and how many, which numbers them after the truck’s own for every copy of the world. Anyone on foot takes one from behind it on its own storey with the same key as a gun on the truck, and it fires, reloads, saves and shows to other players as those do. Crew do not man them.

Someone on foot beside one of these guns can pick it up and carry it, and stand it somewhere else, turned the way they face. In a drawn building it goes to the first railing, window, doorway or port within two metres that way, or else on the floor a cell ahead of them. In the open it stands just ahead of them. Where each moved gun stands, or who is carrying it, is saved with the vehicle whose guns they are and sent to every player. One whose bearer leaves the game goes back to where it was drawn.

A drawing can give a building electricity of its own: what its generator can carry and for how long, a breaker for each part with its load and the rectangles it feeds on each level, where on a wall the generator’s switch and the panel of breakers are, and which rooms are locked. The build cuts all of that to cells. In the game the generator is started at its switch and the breakers are thrown at the panel, by someone standing in front of them. While the generator runs, emergency lamps are on everywhere. A closed breaker lights its part, and the doors of locked rooms in that part open, for the dead as well as for people. Asking for more than the generator can carry opens the main breaker, which leaves the emergency lamps until someone sheds load and closes it. Fuel runs down with the load. The state of each building’s supply belongs to the world: it is saved, and sent to everyone, like the clock.

The first is the hospital at 700 West Oak Street in Kissimmee, OpenStreetMap way 191638568. Its outline is OpenStreetMap’s. The heights are read from photographs: a four-storey spine with two wings to the north, a five-storey block to the south-west, a two-storey lobby between the wings and one storey elsewhere. The wings stand over the drive on columns. Everything indoors is invented. No road on the map reaches it from where a trip begins, so `?route=i4west&at=hospital` begins one parked on West Oak Street, across from its front door.

The build compiles all districts together with the archive’s Kissimmee origin and 75 m USGS grid. It indexes each source way by its original node ordinals across all selected blocks before deriving curves and approach grades. No runtime origin switch, city reload or synthetic road connector is required. Routing uses the same shared nodes across 4,096 m regions. The westbound grid has 1,985 columns and 1,473 rows. Streaming retains the same 7 by 7 road window and 13 by 13 terrain mesh limit as the shorter drives. The chart and current itinerary remain in memory. Planning temporarily loads routing data along the selected path.

After building, run `node --expose-gc scripts/check-i4.mjs dist` for the full headless drive. The replay waits for each new window, checks ownership and position continuity, compares ground plus deck height, and drives with the game's road meshes, buildings and collision checks enabled. The sampled heap is Node’s live JavaScript heap after collection. Geometry counts sum scene attribute and index byte lengths. Neither measures GPU memory or total browser memory. Network delays and rendering frame rates require separate browser tests.

Infinite power is off by default. Enabling it fills the battery, including a depleted one, and holds it at 100%. Switching it off resumes consumption from full. The setting is stored locally outside individual saves.
