"""Build the offline Beatty world from one Nevada OSM PBF. See docs/maps.md."""
import argparse
import hashlib
import json
import math
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src/beatty.ts"
SOURCE = "https://download.geofabrik.de/north-america/us/nevada-latest.osm.pbf"
BOUNDS = (-116.815, 36.8559, -116.705, 36.945)
ROAD = {"highway", "name", "ref", "lanes", "maxspeed", "oneway", "surface", "bridge", "access"}
FEATURE = {"building", "height", "amenity", "name", "tourism", "aeroway", "shop",
           "waterway", "landuse", "natural", "water", "parking", "surface", "intermittent"}


def extract(path):
    import osmium
    with osmium.io.Reader(str(path)) as reader:
        stamp = reader.header().get("osmosis_replication_timestamp")
    if not stamp:
        raise ValueError("Expected a Geofabrik PBF with a replication timestamp")
    # Two sequential passes keep only a small local node index, including a
    # buffer for finding the corridor endpoints outside the town window.
    nodes = {}
    for n in osmium.FileProcessor(str(path), osmium.osm.NODE):
        x, y = n.location.lon, n.location.lat
        if -116.83 < x < -116.69 and 36.84 < y < 36.96:
            nodes[n.id] = (x, y)
    ways = {}
    keys = ("highway", "building", "waterway", "landuse", "amenity", "natural")
    stream = osmium.FileProcessor(str(path), osmium.osm.WAY)
    for w in stream.with_filter(osmium.filter.KeyFilter(*keys)):
        if any(n.ref in nodes for n in w.nodes):
            ways[w.id] = ([n.ref for n in w.nodes], dict(w.tags))
    return stamp, nodes, ways


def inside(point):
    west, south, east, north = BOUNDS
    return point and west <= point[0] <= east and south <= point[1] <= north


def runs(refs, nodes):
    """Keep shared node identities, never bridge an out-of-bounds excursion."""
    run = []
    for i in refs + [None]:
        if inside(nodes.get(i)):
            if not run or nodes[i] != nodes[run[-1]]:
                run.append(i)
        else:
            if len(run) >= 2:
                yield run
            run = []


def select(tags, keys):
    return {k: v for k, v in sorted(tags.items()) if k in keys or
            (keys is FEATURE and k.startswith(("building:", "roof:")))}


def road(ids, refs, nodes, ways):
    return dict(id="+".join(map(str, ids)), tags=select(ways[ids[0]][1], ROAD),
                points=[[str(i), *nodes[i]] for i in refs])


def corridor(ways, nodes, key, value, start, end):
    """Follow connected segments between geographic anchors, in driving order."""
    from collections import defaultdict, deque
    graph = defaultdict(list)
    for wid, (refs, tags) in ways.items():
        if tags.get(key) != value or "highway" not in tags:
            continue
        if tags.get("oneway") not in (None, "no"):
            raise ValueError(f"Review one-way corridor {wid} before merging")
        for a, b in zip(refs, refs[1:]):
            if a in nodes and b in nodes:
                graph[a].append((b, wid))
                graph[b].append((a, wid))

    def nearest(anchor):
        def metres(i):
            x, y = nodes[i]
            return math.hypot((anchor[0]-x)*89000, (anchor[1]-y)*111195)
        hit = min(graph, key=metres)
        if metres(hit) > 100:
            raise ValueError(f"Missing {value} anchor near {anchor}")
        return hit

    origin, target = nearest(start), nearest(end)
    prev = {origin: None}
    queue = deque([origin])
    while queue and target not in prev:
        a = queue.popleft()
        for b, wid in graph[a]:
            if b not in prev:
                prev[b] = (a, wid)
                queue.append(b)
    if target not in prev:
        raise ValueError(f"Disconnected {value}")
    refs, ids = [target], []
    while refs[-1] != origin:
        a, wid = prev[refs[-1]]
        refs.append(a)
        if not ids or ids[-1] != wid:
            ids.append(wid)
    return road(ids[::-1], refs[::-1], nodes, ways), set(ids)


def build(nodes, ways):
    main, used = corridor(ways, nodes, "ref", "US 95", (-116.75723, 36.85592), (-116.71498, 36.95039))
    airport, spur = corridor(ways, nodes, "name", "Beatty Airport Road",
                             (-116.75562, 36.86810), (-116.81452, 36.88355))
    highway_nodes = {p[0] for p in main["points"]}
    if airport["points"][0][0] not in highway_nodes:
        raise ValueError("Airport Road must begin on US 95")
    roads, buildings, layers = [], [], []
    for wid, (refs, tags) in sorted(ways.items()):
        if wid in used or wid in spur:
            continue
        parts = list(runs(refs, nodes))
        if tags.get("highway") in {"primary", "secondary", "tertiary", "residential",
                                    "unclassified", "track", "service"} and tags.get("area") != "yes":
            roads.extend(road([wid], part, nodes, ways) for part in parts)
        if tags.get("waterway") in {"stream", "river", "canal", "ditch", "drain"}:
            layers.extend(dict(id=str(wid), kind="waterway", tags=select(tags, FEATURE),
                               points=[nodes[i] for i in part]) for part in parts)
        if not parts or not all(inside(nodes.get(i)) for i in refs) or refs[0] != refs[-1]:
            continue
        ring = [nodes[i] for i in parts[0]]
        if len(set(ring)) < 3:
            continue
        feature = dict(id=str(wid), tags=select(tags, FEATURE))
        if tags.get("building") not in (None, "no"):
            buildings.append(dict(**feature, ring=ring))
        elif tags.get("amenity") == "parking" or "landuse" in tags or "natural" in tags:
            kind = "parking" if tags.get("amenity") == "parking" else "landuse" if "landuse" in tags else "natural"
            layers.append(dict(**feature, kind=kind, points=ring))
    if not any(r["tags"].get("ref") == "SR 374" and highway_nodes.intersection(
            p[0] for p in r["points"]) for r in roads):
        raise ValueError("Missing SR 374 junction")
    keys = {(w["id"], w["points"][0][0], w["points"][-1][0]) for w in roads}
    if len(keys) != len(roads):
        raise ValueError("Duplicate street save keys")
    if len(buildings) < 800 or len(roads) < 400:
        raise ValueError("Unexpected coverage loss. Inspect source and bounds before replacing Beatty.")
    return main, airport, roads, buildings, layers


def render(data, stamp, digest):
    from collections import Counter
    main, airport, streets, buildings, layers = data
    counts = dict(roads=len(streets)+2, buildings=len(buildings),
                  **Counter(layer["kind"] for layer in layers))
    print(stamp, counts)
    lines = ["// © OpenStreetMap contributors, ODbL 1.0. Generated by scripts/import-beatty.py",
             "// " + SOURCE, "// Geofabrik replication UTC " + stamp + " SHA-256 " + digest,
             "export type Way = {id:string; tags:Record<string,string>; points:[string,number,number][]};"]
    def emit(name, kind, value):
        if isinstance(value, list):
            payload = "[\n" + ",\n".join(json.dumps(item, ensure_ascii=False) for item in value) + "\n]"
        else:
            payload = json.dumps(value, ensure_ascii=False, allow_nan=False)
        lines.append(f"export const {name}: {kind} = {payload};")
    emit("us95", "Way", main)
    emit("airportRoad", "Way", airport)
    emit("streets", "Way[]", streets)
    emit("buildings", "{id:string; tags:Record<string,string>; ring:[number,number][] }[]", buildings)
    emit("layers", '{id:string; kind:"parking"|"landuse"|"natural"|"waterway"; tags:Record<string,string>; points:[number,number][] }[]', layers)
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--region", choices=["beatty"], default="beatty")
    parser.add_argument("--input", type=Path, help="Local Geofabrik Nevada .osm.pbf")
    parser.add_argument("--check", action="store_true", help="Compare without writing")
    args = parser.parse_args()
    with TemporaryDirectory() as folder:
        path = args.input or Path(folder) / "nevada.osm.pbf"
        if not args.input:
            subprocess.run(["curl", "-fsSL", "--retry", "2", SOURCE, "-o", str(path)], check=True)
        with path.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        stamp, nodes, ways = extract(path)
        result = render(build(nodes, ways), stamp, digest)
    if args.check:
        if OUTPUT.read_bytes() != result.encode():
            raise SystemExit("Generated map differs from src/beatty.ts")
    else:
        with TemporaryDirectory(dir=OUTPUT.parent) as folder:
            temp = Path(folder) / OUTPUT.name
            temp.write_bytes(result.encode())
            temp.replace(OUTPUT)


if __name__ == "__main__":
    main()
