"""Build city drives from Geofabrik extracts using osmium-tool and pyosmium."""

from collections import defaultdict
from pathlib import Path
import argparse
import hashlib
import heapq
import importlib
import math
import subprocess
import tempfile

import osmium

osm = importlib.import_module("import-beatty")
# State, extraction envelope, primary endpoints, westbound spur endpoints
CITIES = {
    "orlando": (
        "florida",
        "-81.445,28.26,-81.34,28.57",
        (99499209, 5367573919),
        (611021677, 99515739),
    ),
    "breckenridge": (
        "colorado",
        "-106.07,39.447,-106.015,39.525",
        (178101574, 1467805698),
        (178103050, 1418134945),
    ),
}
STREETS = {
    "trunk",
    "primary",
    "secondary",
    "tertiary",
    "residential",
    "unclassified",
    "trunk_link",
    "primary_link",
    "secondary_link",
    "tertiary_link",
}


def path(n, w, start, end):
    g = defaultdict(list)
    for i, (r, t) in w.items():
        if t.get("highway") not in STREETS or t.get("access") in ("no", "private"):
            continue
        for a, b in zip(r, r[1:]):
            if a not in n or b not in n:
                continue
            d = math.hypot((n[a][0] - n[b][0]) * 98000, (n[a][1] - n[b][1]) * 111195)
            if t["highway"] in ("residential", "unclassified"):
                d *= 3
            if t["highway"] == "tertiary":
                d *= 1.3
            if t.get("oneway") != "-1":
                g[a].append((b, i, d))
            if (
                t.get("oneway") not in ("yes", "1", "true")
                and t.get("junction") != "roundabout"
            ):
                g[b].append((a, i, d))
    q = [(0, start)]
    dist = {start: 0}
    prev = {}
    while q:
        cost, a = heapq.heappop(q)
        if a == end:
            break
        if cost > dist[a]:
            continue
        for b, i, d in g[a]:
            if cost + d < dist.get(b, math.inf):
                dist[b] = cost + d
                prev[b] = a, i
                heapq.heappush(q, (cost + d, b))
    out = [end]
    ids = []
    while out[-1] != start:
        a, i = prev[out[-1]]
        out.append(a)
        ids.append(i)
    return out[::-1], ids[::-1]


def read(filename):
    nodes, ways = {}, {}
    for item in osmium.FileProcessor(str(filename)):
        if item.is_node():
            nodes[item.id] = (item.location.lon, item.location.lat)
        elif item.is_way():
            ways[item.id] = ([node.ref for node in item.nodes], dict(item.tags))
        elif item.is_relation() and item.tags.get("natural") == "water":
            # Single closed outer rings, including Lake Eola. Omit islands.
            for member in item.members:
                if member.type == "w" and member.role == "outer" and member.ref in ways:
                    ways[member.ref][1].update(dict(item.tags))
    return nodes, ways


def build(city, nodes, ways):
    florida = city == "orlando"

    def drive(pair, name, allowed=None):
        candidates = (
            ways
            if allowed is None
            else {i: w for i, w in ways.items() if w[1].get("name") in allowed}
        )
        refs, ids = path(nodes, candidates, *pair)
        result = osm.road(list(dict.fromkeys(ids)), refs, nodes, ways)
        result["tags"] = {"highway": "primary", "name": name}
        if florida and allowed is None:
            result["tags"]["oneway"] = "yes"
        return result, refs

    _, _, endpoints, turn = CITIES[city]
    main, route = drive(
        endpoints,
        "Kissimmee – Orlando" if florida else "Main Street",
        None if florida else {"South Main Street", "North Main Street", "Main Street"},
    )
    spur, side = drive(
        turn,
        "Monument Ave" if florida else "Ski Hill Road",
        (
            {"East Monument Avenue", "West Monument Avenue"}
            if florida
            else {"Ski Hill Road"}
        ),
    )
    assert side[0] in route
    used = {frozenset((a, b)) for line in (route, side) for a, b in zip(line, line[1:])}

    # Detailed centres and a narrower strip along the connecting road.
    def centre(x, y):
        if florida:
            return (
                -81.414 < x < -81.399
                and 28.287 < y < 28.305
                or -81.383 < x < -81.369
                and 28.535 < y < 28.55
            )
        return -106.055 < x < -106.038 and 39.472 < y < 39.489

    bins = defaultdict(list)
    for ref in route + side:
        x, y = nodes[ref]
        bins[round(y * 1000)].append(x)

    def corridor(x, y):
        return any(
            abs(x - u) < 0.0011
            for k in range(round(y * 1000) - 1, round(y * 1000) + 2)
            for u in bins[k]
        )

    roads, buildings, layers = [], [], []
    for wid, (refs, tags) in sorted(ways.items()):
        kind = tags.get("highway")
        if (
            kind in STREETS
            and tags.get("area") != "yes"
            and tags.get("access") != "private"
        ):
            run = []
            for key in refs + [None]:
                valid = key in nodes and (centre(*nodes[key]) or corridor(*nodes[key]))
                if run and (not valid or frozenset((run[-1], key)) in used):
                    if len(run) > 1:
                        roads.append(osm.road([wid], run, nodes, ways))
                    run = []
                if valid and (not run or nodes[key] != nodes[run[-1]]):
                    run.append(key)
        if len(refs) < 4 or refs[0] != refs[-1] or not all(k in nodes for k in refs):
            continue
        x, y = nodes[refs[0]]
        water = tags.get("natural") == "water"
        if not centre(x, y) and not corridor(x, y) and not water:
            continue
        ring = [nodes[k] for k in refs]
        if len(set(ring)) < 3:
            continue
        feature = dict(id=str(wid), tags=osm.select(tags, osm.FEATURE))
        if tags.get("building") not in (None, "no"):
            buildings.append(dict(**feature, ring=ring))
        elif (
            water
            or "natural" in tags
            or tags.get("amenity") == "parking"
            or tags.get("landuse") in ("grass", "forest")
        ):
            layer = (
                "natural"
                if "natural" in tags
                else "parking" if tags.get("amenity") == "parking" else "landuse"
            )
            layers.append(dict(**feature, kind=layer, points=ring))
    print(main["points"][0], len(route), len(side))
    assert len(buildings) > 400 and len(roads) > 100
    return main, spur, roads, buildings, layers


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("city", choices=CITIES)
    parser.add_argument("source", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    state, box, *_ = CITIES[args.city]
    osm.SOURCE = (
        f"https://download.geofabrik.de/north-america/us/{state}-latest.osm.pbf"
    )
    with osmium.io.Reader(str(args.source), osmium.osm.NOTHING) as reader:
        stamp = reader.header().get("osmosis_replication_timestamp")
    with tempfile.TemporaryDirectory() as folder:
        clip = Path(folder) / "city.osm.pbf"
        subprocess.run(
            [
                "osmium",
                "extract",
                "-s",
                "simple",
                "-b",
                box,
                str(args.source),
                "-o",
                str(clip),
            ],
            check=True,
        )
        data = build(args.city, *read(clip))
    with args.source.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    result = osm.render(data, stamp, digest).replace(
        "scripts/import-beatty.py", "scripts/import-cities.py"
    )
    target = osm.ROOT / "src" / (args.city + ".ts")
    if args.check:
        if target.read_bytes() != result.encode():
            raise SystemExit(f"Generated map differs from {target}")
    else:
        target.write_text(result, encoding="utf8")


if __name__ == "__main__":
    main()
