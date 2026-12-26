# Maintaining Beatty

## Source and baseline

[Geofabrik Nevada](https://download.geofabrik.de/north-america/us/nevada.html) supplies one OpenStreetMap extract for every geographic layer. No Google or Esri imagery is bundled or required. The generated database in [src/beatty.ts](../src/beatty.ts) and the historical street lookup in [src/legacyRoads.ts](../src/legacyRoads.ts) contain data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep attribution on the road view and map table, preserve those headers and make the corresponding database available when distributing the game.

The initial migration used [nevada-261220.osm.pbf](https://download.geofabrik.de/north-america/us/nevada/nevada-261220.osm.pbf), replication timestamp 2026-12-20T21:21:20Z. The generated header records the actual timestamp and SHA-256 after each refresh. The old source was a [GraphHopper sample](https://github.com/graphhopper/graphhopper/blob/7d5d6c3d073fa69d764dcb4390b41d6a72bec8b9/reader-gtfs/files/beatty.osm) whose newest edit was in August 2017.

| Generated objects | 2017 import | Initial Geofabrik import |
| --- | ---: | ---: |
| Navigable road runs, including disconnected components | 123 | 493 |
| Building footprints | 94 | 887 |
| Waterway runs | 0 | 45 |
| Land-use polygons | 0 | 95 |
| Parking polygons | 0 | 22 |
| Natural polygons | 0 | 161 |

These count game objects. One way can yield several runs. Both coverage and selection rules changed. A zero means the old importer skipped that layer. The figures do not measure real construction or completeness. Only Beatty is supported. The statewide input does not imply a statewide playable map.

## Install and refresh

Use the repository root, Node 24, npm, Python 3.11+ and curl. Python and pyosmium are only needed to refresh data. The package script uses the active python3. Keep the environment and large PBF outside the checkout.

```sh
npm ci
python3 -m venv ../beatty-venv
. ../beatty-venv/bin/activate
python3 -m pip install -r scripts/requirements.txt
npm run import-map -- --region beatty
```

This downloads the latest Nevada file into temporary storage, scans nodes then ways, prints counts and atomically replaces the generated file after selection checks. Allow several minutes and several hundred MB of temporary space. Run on demand before releases. No scheduled job, browser download or live map server is involved in gameplay. Do not hand-edit generated records.

For a reproducible refresh, archive the dated PBF separately. Geofabrik rotates daily files. Verify the SHA-256 against the header for the revision being reproduced. This example checks the initial migration.

```sh
curl -fSL https://download.geofabrik.de/north-america/us/nevada/nevada-261220.osm.pbf -o ../nevada.osm.pbf
echo 'a6fec368afc531356e00f3b2dd2b7a7323e3d384dc129ae9f0e28cc5d9022b20  ../nevada.osm.pbf' | sha256sum -c -
npm run import-map -- --region beatty --input ../nevada.osm.pbf --check
```

With a local input, regeneration works offline. Omit `--check` to write. Check mode compares every byte including provenance and exits nonzero for any difference. Latest may legitimately advance during a review. A checksum identifies the exact file and alone cannot authenticate a new download.

## How the data flows

1. [The importer](../scripts/import-beatty.py) retains a temporary node buffer within longitude −116.83 to −116.69 and latitude 36.84 to 36.96. Town bounds are −116.815 to −116.705 and 36.8559 to 36.945 inclusive. Coordinates are WGS84 in longitude, latitude order.
2. US 95 and Beatty Airport Road are special continuous driving corridors. The importer selects by ref or name, snaps geographic anchors to nodes within 100 m and traverses shared-node edges by breadth-first search. It handles split and reversed two-way sections. It rejects one-way corridor changes, disconnected anchors and missing Airport Road or SR 374 connections. A new bypass or competing branch merits a manual path review. Corridor tags describe the first contributing way. Detailed per-section restrictions are not modeled.
3. Remaining primary, secondary, tertiary, residential, unclassified, track and service ways are sorted by numeric OSM ID. Runs break whenever a node leaves town bounds. Consecutive duplicate positions are collapsed. Area highways, footpaths, cycleways and paths are excluded. Access tags are descriptive. Private roads can appear. Shared node IDs define junctions. Crossing lines alone do not connect.
4. The generated exports are `us95`, `airportRoad`, `streets`, `buildings` and `layers`. Roads carry string way IDs (joined with + for corridors), tags and [node ID, longitude, latitude] triples. Kept road tags include highway, ref, name, lanes, maxspeed, oneway, surface, bridge and access. Buildings carry a closed ring of coordinate pairs. Layers carry a kind and an array of coordinate pairs. Linear waterways are split at gaps like roads. Areas must be closed ways entirely inside the bounds. A building takes precedence over parking, land use and natural classifications. Relations, multipolygon holes, standalone point features, edit history and elevation are excluded.
5. [route.ts](../src/route.ts) projects everything to local east and south axes at 1.8 m per map unit from the first US 95 point. [planner.ts](../src/planner.ts) uses road lengths, shared nodes and one-way tags. [beattyDrive.ts](../src/beattyDrive.ts) draws widened road strips, flat ground polygons and stylized channels. Waterways are visual and do not block travel. [mapTable.ts](../src/mapTable.ts) draws those same projected features with chart-specific colors and widths. The regional view omits small polygons. Chart framing, landmark labels and the repeated highway seam are game choices.
6. [architecture.ts](../src/architecture.ts) uses mapped outlines, use tags, numeric heights and levels, colors and roof shape where supported. The importer retains building and roof namespaces plus the explicit FEATURE allowlist. Each outline is first fitted to the walking grid, as described in [Building interiors](#building-interiors). Most features lack architectural measurements. Fallback heights, gables, trim, doors and windows are inferred. Open roof structures use posts. Obstacles sample walls outside the enlarged driving clearance. Some facades overlap the road visually. Driveable slopes and realistic pavement widths remain separate work.

## Save compatibility

Runtime road slots 0 and 1 are US 95 and Airport Road. Other indices can change on each import. [saves.ts](../src/saves.ts) records road count, highway loop length and selected street and destination keys. A street key combines way ID, first node and last node to distinguish clipped runs. The frozen legacy lookup translates pre-migration indices. Never regenerate it during a refresh.

If a surviving way was extended or reversed, both old endpoints must still occur on one segment. The loader offsets the saved distance from the old start and reverses heading and offsets as needed. This is approximate when geometry changed. Missing street matches stop the vehicle on US 95 and cancel navigation. Missing or out-of-range Beatty goals cancel navigation and stop the vehicle. An old merged SR 374 street can trigger this fallback. Highway distance is preserved, so small shifts in location are possible. Back up important saves before refreshing.

## Release checklist and recovery

```sh
python3 scripts/test_import.py
npm test
npm run build
git diff --stat
npm run dev
```

- Review the timestamp, checksum, printed counts and unexpected losses. The importer rejects duplicate street keys, fewer than 800 buildings or fewer than 400 local roads. Inspect the source before changing these Beatty-specific guards.
- Tests exercise split and reversed ways, clipping gaps, shared junctions, layer closure, roof coverage, street snapping, saved journeys, one-way routing, disconnected tracks and vehicle motion. When a named fixture or OSM way changes, inspect its replacement before updating the test.
- Open the local game with `?route=beatty`. Check Region and Town streets, the truck marker, the US 95 bend, the channel east of town, Center Street, Airport Road and SR 374. Test manual steering, dev dragging, multi-turn navigation, save and reload. Check the default straight highway too.
- If the import fails, the previous generated file remains intact. For a bad completed refresh, recover the previous generated file from version control, rerun checks and retain the failed input for diagnosis. For changes spanning the schema or save loader, revert the whole migration together. Commit the generated database alongside importer and test changes. Record new baseline counts here when selection rules change.

## Runtime storage and scaling

### What ships today

The checked-in TypeScript data is about 682 KiB before bundling for the initial migration. It contains selected vector features and tags. The build includes this data in the application bundle. The Nevada PBF, source imagery, generated meshes, individual facade details and collision samples are absent from the shipped map. The USGS mesh supplies the ground beneath the OpenStreetMap features. Building height or level tags describe structures, not terrain.

When the Beatty route starts, [main.ts](../src/main.ts) calls `beattyDrive`. It constructs every road surface, all building meshes and every ground layer for the region. A seeded generator places rocks. The same construction pass registers obstacles. Two adjacent scene copies repeat the highway. They share materials and detailed building geometry, with pavement fitted to the terrain at each copy’s position. Frustum culling saves drawing work outside the camera, but the geometry and obstacle records stay in memory. Saves reference the map through road keys and journey state. Reloading reconstructs the scenery from the installed map and generator.

### Proposed US-scale design

See the [Orlando streaming prototype](streaming.md) for the implemented road layer and the agreed tile rules.

This section describes future work. There is no nationwide tile loader or routing index in this release.

- **Publish data tiles.** Keep source extracts in the build archive. Publish a versioned manifest, compressed local vector features, terrain height grids from a separately licensed source if needed, and a routing graph. Use shared regional boundaries and stable feature IDs. Assign each building one owner tile and retain references in neighboring tiles. Keep shared road endpoints connected across seams.
- **Separate navigation from rendering.** Use a coarse routing graph and simplified map layers for long trips. Fetch detailed road connectivity along the route. Planning a trip across the country should never construct the buildings along its entire length.
- **Bound memory.** Load a neighborhood around the homeship, prefetch along its heading and build detailed meshes and collisions near the vehicle. Use lower detail at distance. Cancel stale work after a developer teleport. Do not allow motion into an area whose collisions have not loaded. Evict distant tiles and dispose unshared GPU resources. A bounded disk cache or explicitly downloaded regions can support offline travel.
- **Make regeneration deterministic.** Derive seeds from feature IDs, world coordinates and generator version so load order cannot change scenery. Save only persistent changes such as destroyed structures or looted containers keyed by feature ID, plus world and generator versions. Migrate or flag unmatched changes when map features split or disappear.
- **Validate before expansion.** Profile tile load latency, peak memory, frame time and cache size in dense urban areas. Test border crossings, long routes, revisits, missing tiles, cold offline starts and saves across map updates. Set budgets from those measurements before choosing tile dimensions or cache limits.

## Building interiors

[outline.ts](../src/outline.ts) turns each footprint into whole cells of 1 m. It turns the grid to follow the building's longest walls, lines it up with them, fills every cell whose center is inside, and removes steps and slivers one cell deep. The result replaces the mapped ring everywhere: [architecture.ts](../src/architecture.ts) builds the roof, walls, windows and door from it, [floorPlan.ts](../src/floorPlan.ts) divides the same cells into rooms, and [site.ts](../src/site.ts) uses them for collisions. Slanted and curved walls become steps. Half of Beatty's buildings share more than 94% of their area with the original, and the worst 77%. Open canopies have no rooms and keep their mapped shape.

Windows and doors cover whole cells, and partitions never meet the middle of one. A storey is 3 m high, or 2.5 m in a house on less than 200 m². Halls, workshops and garages keep the height they have on the map. A building only gets the storeys its stairs can reach. Layouts are seeded by building ID, so they are not saved. [roadside.ts](../src/roadside.ts) places invented buildings beside the procedural highway in the same way. [interiors.ts](../src/interiors.ts) draws only the closest few.

While someone is on foot, the 7 × 7 tile window follows them. A 3 × 3 window stays around their vehicle.

## Beatty mountain relief

The [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program) supplies the public-domain one-arc-second DEMs [n37w117](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/n37w117/USGS_1_n37w117.tif) and [n38w117](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/n38w117/USGS_1_n38w117.tif). To refresh, install NumPy and Rasterio in a Python environment and run `python scripts/import-elevation.py /tmp/beatty-elevation` from the repo root. Use an empty cache for new source files. Check the printed SHA-256 hashes against these originals.

- n37w117 `d6100180753d276b407ec585a872dc41d3515ea838c551ad22ec3aca4e6d8ad1`
- n38w117 `6b5f1ae64da11a3e099dedf2e9bdfde6cd96b00750a7446ebe1aadcff2e96d3a`

The importer bilinearly samples 385 columns by 465 rows every 75 metres in the route projection. The output stores little-endian unsigned 16-bit metres, west to east and north to south. Column 160, row 304 corresponds to the first US 95 node. Regenerate the grid and update the origin test if that node moves.

The Beatty renderer uses a single terrain mesh at 1.8 metres per unit. Roads, paint, waterways and land polygons are split at cell boundaries and diagonals to match the terrain triangles. Buildings sit level at their centre elevation with foundations extending into the slope. Near snow patches sample the same triangles. Further out, snow tints the ground and pavement. Beyond 340 units groups of buildings switch to simplified roofs and walls.

Clear air can have 30 km of meteorological visibility. Beatty fades at about 11 km to stay inside the elevation extract. The default procedural highway retains its shorter rendering distance. The vehicle follows the elevation at its centre, but collision tests, mileage, suspension and energy use still assume level driving. The map origin resets on each route repeat, so distant terrain can change at the boundary. If elevation loading fails, the route falls back to flat ground and the procedural skyline.

## Kissimmee, Orlando and Breckenridge

The city importer reads the [Florida](https://download.geofabrik.de/north-america/us/florida.html) and [Colorado](https://download.geofabrik.de/north-america/us/colorado.html) Geofabrik state files. Install osmium-tool 1.18, the Python packages in scripts/requirements.txt, NumPy and Rasterio. The checked-in files use the 2026-12-20 snapshot. The first lines of each generated TypeScript file record the replication time, attribution and state file SHA-256. Run these commands from the repository root, substituting the paths to the downloaded states.

```sh
python scripts/import-cities.py orlando /path/to/florida.osm.pbf --check
python scripts/import-cities.py breckenridge /path/to/colorado.osm.pbf --check
python scripts/import-elevation.py /tmp/elevation orlando
python scripts/import-elevation.py /tmp/elevation breckenridge
```

Remove `--check` to update the street data. The importer joins directed OSM edges between fixed node IDs, favoring major roads. The Florida through route is treated as one northbound road for planning because it includes divided streets. Kissimmee, downtown Orlando and St. Cloud have denser coverage than the connector. The Colorado route follows Main Street, with Ski Hill Road as a branch. The importer accepts individual closed building ways and closed outer rings of water relations. It omits islands, complex multipolygon buildings and many minor access roads. Heights and levels come from OSM where available. Facades and vegetation are illustrative.

| Map | Streets including main and branch | Buildings | USGS 1 arc-second tiles | Grid and origin column, row |
| --- | ---: | ---: | --- | --- |
| Florida | 3,047 | 4,426 | n29w082 | 705 × 865, 320, 608 |
| Colorado | 214 | 1,473 | n40w107 and n40w106 | 385 × 465, 160, 304 |

The elevation script samples every 75 m and prints source hashes. The grid origin must match the first point of the main drive. The Florida grid covers US 192 through St. Cloud, I-4 and Florida’s Turnpike. The importer joins each direction separately and follows connecting link ways by shared OSM nodes. The game fetches the selected region's street and terrain assets on startup. Each new region has a separate save prefix. All Florida entry points use the same region. Check the main route, branch and chart with `node --test test/cities.mjs` after a refresh.


### Vehicle and map scale

Routes, elevation data, navigation, odometers and saved positions use 1.8 metres per map unit. The renderer scales imported terrain, roads, bridge decks and buildings to match the people in it. Along the ground one unit of the scene, which is one cell of a deck or a building, is 1 m. Up and down, a level of the homeship is 1.9 units and stands for 2.5 m, so one unit is 1.316 m and a person of 1.8 m is 1.368 units tall. `src/worldScale.ts` holds these numbers.

The camper and the semi are drawn larger than life around a cab with room to walk about in. On imported maps, collision checks give them the size of real ones: the camper's 4.24-unit body counts as 2.12 m wide and its 2.97 units up to the roof vent as 2.25 m. Fixed steps increase its overall width to 2.51 m. Seen beside a lane or under a bridge, both look about twice as wide and a little under twice as tall as that. A 3.65 m lane leaves about 57 cm on each side and a 16 ft bridge leaves 2.63 m above the vent. Vehicles, animals and cameras keep their native proportions. The procedural highway keeps its hand-built dimensions.

Collision checks convert vehicle dimensions back to map units. The homeship counts at the size it is drawn, 1 m to a unit. The interchange start accepts `&vehicle=van` for a direct comparison with the homeship.

### I-4 and Florida’s Turnpike

The Orlando importer keeps the first and last point indices, lane count and bridge layer of individual ways in the interchange. The JSON array in the sections tag preserves these details even when many ways share one continuous driving curve. The interchange also includes nearby I-4 Express ways. Short ramp segments can inherit elevation across a shared node.

Each positive OSM level adds 6.3768 m above local ground, with 1.5 m of structure, leaving 4.8768 m between consecutive levels. These are estimates for testing, with no surveyed clearance data. All dimensions use the existing 1.8 m per map unit. Approaches use a cubic easing curve with up to 6% additional grade. Lanes use 3.65 m plus 1.2 m shoulders on each side. Missing lane counts default to three for the main carriageways, two for express and one for ramps.

Driving uses the same lift profile as the mesh. Deck slices and piers block the vehicle's chassis capsule when there is insufficient vertical space. The roof height estimate uses the current deck count and omits rooftop equipment. Barrier faces, signs and lane paint are visual. The vehicle remains level on a slope. The navigation graph follows shared nodes and does not filter paths by vehicle size.


### Tractor-trailer clearance

The [Florida height limit](https://www.flsenate.gov/Laws/Statutes/2025/316.515) of 13 ft 6 in (4.1148 m) is the reference height for the 53 ft dry van. The [FHWA history of Interstate clearance standards](https://highways.dot.gov/history/interstate-system/50th-anniversary/right-passage-controversy-over-vertical-clearance) describes the 16 ft requirement for rural Interstates and a designated route in urban areas. Older structures and other urban routes may have lower clearance. The game assumes a 16 ft opening here, giving the trailer 30 inches (0.762 m) of headroom.

The trailer counts as 13 ft 6 in tall for this, although it is drawn taller. The tractor shares the compact cab controls and one-level editor. The fifth wheel pivots above the drive tandems. The trailer axles follow the kingpin with a fixed wheelbase, so the trailer cuts inside curves and backing up increases the bend. Movement stops at the 65° articulation limit. Separate tractor and trailer footprints check scenery and overhead clearance. Both share the tractor’s road elevation and pitch. Painted lines and guardrails do not constrain the trailer.
