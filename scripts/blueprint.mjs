// Turns a building drawn by hand into the cells, walls and stairs that go out with
// the map, which `src/blueprint.ts` reads. The drawing is in metres, x east and y
// north: see `scripts/buildings/hospital.mjs`.
//
// A drawing says where the rooms are and where the outside doors are. This works
// out the rest: a wall around each room, a door from each room to a corridor,
// windows along the outside, railings at every drop, and a flight in each stair room.
// `through` on a level lists where there are more doors, from one room into the next.
//
// `guns` lists the mounted guns: where the gunner stands, on which level, and which
// way the gun faces. It goes on that side of the gunner's cell: over a railing, in a
// window or a doorway, whichever comes first within two metres. Where that is a wall,
// a port is cut in the wall for it. With nothing there, it stands out on the floor.
//
// `power` gives a building electricity of its own: what its generator can carry, a
// breaker for each part with its load and the rectangles it feeds on each level, and
// where on a wall the generator's switch and the breaker panel are. `locks` names rooms
// whose doors are held shut until the breaker that feeds them is live, but for those
// into other rooms of their own department.
//
// `furnish` fits out the rooms by their names: see `furnish.mjs`. It gives a seed, and
// how much of what can be knocked over has been.

import { cellMetres as cell, cells, verticalMetres } from "../src/worldScale.ts";

import { furnish } from "./furnish.mjs";
const air = 0, floor = 1, deck = 2, well = 3, solid = 4;
const wall = 1, glass = 2, door = 3, rail = 4, port = 5, lock = 6;
const open = new Set(["desk", "atrium"]); // Rooms without walls of their own.
const blank = new Set(["service", "power"]); // Departments with no windows.

function inside(polygon, x, y) {
  let within = false;
  for (let k = 0; k < polygon.length; k++) {
    const [ax, ay] = polygon[k], [bx, by] = polygon[(k + 1) % polygon.length];
    if (ay <= y !== by <= y && x < ax + (bx - ax) * (y - ay) / (by - ay)) within = !within;
  }
  return within;
}

// `latitude` is the one the map is projected at, which decides how many of its
// metres there are to a degree east.
export function compile(drawing, latitude) {
  const stretch = [111195 * Math.cos(latitude * Math.PI / 180) / drawing.survey[0] / cell, 111195 / drawing.survey[1] / cell];
  const columns = Math.ceil(drawing.size[0] * stretch[0]), rows = Math.ceil(drawing.size[1] * stretch[1]);
  // Metres to cells, counted from the north-west corner.
  const along = x => x * stretch[0], down = y => rows - y * stretch[1];
  const at = (i, j) => j * columns + i, within = (i, j) => i >= 0 && j >= 0 && i < columns && j < rows;
  const span = ([, x0, y0, x1, y1]) => [Math.round(along(x0)), Math.round(down(y1)), Math.round(along(x1)), Math.round(down(y0))];
  const fill = ([i0, j0, i1, j1], put) => {
    for (let j = Math.max(0, j0); j < Math.min(rows, j1); j++) for (let i = Math.max(0, i0); i < Math.min(columns, i1); i++) put(at(i, j), i, j);
  };
  const shade = (polygons, put) => {
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const x = (i + .5) / stretch[0], y = (rows - j - .5) / stretch[1];
      if (polygons.some(p => inside(p, x, y))) put(at(i, j));
    }
  };
  // Every flight runs the long way down the middle of its room, with a landing at
  // each end and a way past on both sides, so a door can be in any wall.
  const pitch = drawing.pitch / verticalMetres;
  const stairs = drawing.stairs.map(({ room, low, high }) => {
    const found = drawing.levels[low].rooms.find(r => r[0] === room && r[6] === "stair");
    if (!found) throw Error("No stair room called " + room);
    const [i0, j0, i1, j1] = span(found), length = Math.max(4, Math.ceil(pitch)), width = 2, wide = i1 - i0 >= j1 - j0;
    const [run, depth] = wide ? [i1 - i0, j1 - j0] : [j1 - j0, i1 - i0];
    if (run < length + 2 || depth < width + 2) throw Error(room + " is too small for its stairs");
    const from = Math.floor((run - length) / 2), across = Math.floor((depth - width) / 2);
    // Stairs widen to the right of the way they climb.
    return wide ? [i0 + from, j0 + across, 1, 0, length, width, low, high] : [i1 - 1 - across, j0 + from, 0, 1, length, width, low, high];
  });
  const stepped = (i, j, storey) => stairs.some(([si, sj, di, dj, length, width, low, high]) => {
    if (storey < low || storey > high) return false;
    const a = (i - si) * di + (j - sj) * dj, b = (j - sj) * di - (i - si) * dj;
    return a >= 0 && a < length && b >= 0 && b < width;
  });

  const kinds = [], labels = [], rooms = [];
  drawing.levels.forEach((level, storey) => {
    const kind = new Uint8Array(columns * rows), label = new Int16Array(columns * rows), below = kinds[storey - 1];
    shade(level.floor ?? [], k => { kind[k] = floor; });
    if (level.deck) shade(level.deck, k => { if (!kind[k] && below?.[k]) kind[k] = deck; });
    // Later rooms are drawn over earlier ones.
    level.rooms.forEach((room, n) => {
      const type = room[6] ?? "room";
      fill(span(room), k => {
        if (type === "void") {
          if (below?.[k] === floor || below?.[k] === well) kind[k] = well;
          label[k] = 0;
        } else if (type === "lift" || type === "block") {
          if (kind[k]) kind[k] = solid;
          label[k] = 0;
        } else {
          if (type === "stair" && kind[k] === deck) kind[k] = floor;
          if (kind[k] === floor) label[k] = open.has(type) ? 0 : n + 1;
        }
      });
    });
    // Columns stand on the ground under whatever reaches out over it.
    if (!storey) for (const [x, y] of drawing.posts ?? [])
      fill([Math.round(along(x - .5)), Math.round(down(y + .5)), Math.round(along(x + .5)), Math.round(down(y - .5))], k => { if (!kind[k]) kind[k] = solid; });
    kinds.push(kind);
    labels.push(label);
    rooms.push(level.rooms);
  });

  const levels = drawing.levels.map((level, storey) => {
    const kind = kinds[storey], label = labels[storey];
    const what = (i, j) => within(i, j) ? kind[at(i, j)] : air, room = (i, j) => within(i, j) ? label[at(i, j)] : 0;
    const stands = k => k === floor || k === deck, indoors = k => k === floor || k === well;
    // What runs along the low side of each cell: its left, then its top.
    const edges = new Uint8Array(2 * (columns + 1) * (rows + 1)), key = (i, j, top) => 2 * (j * (columns + 1) + i) + Number(top);
    const outer = new Uint8Array(edges.length); // Walls with the outside on one side.
    const low = (i, j, top) => top ? [i, j - 1] : [i - 1, j];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) for (const top of [false, true]) {
      const [a, b] = low(i, j, top), here = what(i, j), there = what(a, b);
      if (here === there && (here !== floor || room(i, j) === room(a, b))) continue;
      const [one, other] = [here, there].sort((x, y) => x - y), k = key(i, j, top);
      if (other === solid) edges[k] = wall;
      else if (one === air && other === deck) edges[k] = rail;
      else if (one === floor && other === floor) edges[k] = wall;
      else if (one === floor && other === well) edges[k] = room(i, j) || room(a, b) ? glass : rail;
      else if (indoors(one) || indoors(other)) {
        edges[k] = wall;
        outer[k] = 1;
      }
    }
    // Windows along each straight stretch of outside wall: one a metre and a half wide every three.
    const bay = cells(3), glazed = cells(1.5), first = Math.ceil((bay - glazed) / 2);
    const dept = (i, j) => rooms[storey][room(i, j) - 1]?.[5], type = (i, j) => rooms[storey][room(i, j) - 1]?.[6];
    for (const top of [false, true]) for (let line = 0; line <= (top ? rows : columns); line++) for (let n = 0, from = 0; n <= (top ? columns : rows); n++) {
      const [i, j] = top ? [n, line] : [line, n], k = key(i, j, top);
      if (n < (top ? columns : rows) && outer[k]) continue;
      for (let m = from; m < n; m++) {
        const [a, b] = top ? [m, line] : [line, m], [c, d] = low(a, b, top), [ri, rj] = indoors(what(a, b)) ? [a, b] : [c, d];
        const lobby = !room(ri, rj) && what(ri, rj) !== deck && n - from > cells(10);
        const pane = lobby ? (m - from) % cells(2.5) !== 0 : n - from >= bay - 1 && Math.abs((m - from + Math.floor((bay - (n - from) % bay) / 2)) % bay - first - (glazed - 1) / 2) < glazed / 2;
        if (pane && !blank.has(dept(ri, rj)) && type(ri, rj) !== "stair" && !stepped(ri, rj, storey)) edges[key(a, b, top)] = glass;
      }
      from = n + 1;
    }
    // The doors that were drawn, each moved onto the nearest wall.
    for (const [x0, y0, x1, y1] of level.doors ?? []) {
      const top = Math.abs(x1 - x0) > Math.abs(y1 - y0);
      const [from, to] = (top ? [along(x0), along(x1)] : [down(y0), down(y1)]).map(Math.round).sort((a, b) => a - b), line = Math.round(top ? down(y0) : along(x0));
      const fits = offset => {
        const found = [];
        for (let n = from; n < to; n++) {
          const [i, j] = top ? [n, line + offset] : [line + offset, n];
          if (i >= 0 && j >= 0 && i <= columns && j <= rows && outer[key(i, j, top)]) found.push(key(i, j, top));
        }
        return found;
      };
      const best = [0, -1, 1, -2, 2, -3, 3, -4, 4].filter(n => Math.abs(n) <= cells(2)).map(fits).reduce((a, b) => b.length > a.length ? b : a);
      if (best.length < cells(1)) throw Error(`No wall for the door at ${x0}, ${y0} on storey ${storey}`);
      for (const k of best) edges[k] = door;
    }
    return { kind, label, edges, outer, what, room, key, stands, low };
  });

  // Give every room a door. On each storey, start from the widest stretch of
  // corridor in each part of the building and work outward a room at a time.
  const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  levels.forEach(({ kind, edges, what, room, key, stands }, storey) => {
    const between = (i, j, side) => side === 0 ? key(i, j, true) : side === 1 ? key(i + 1, j, false) : side === 2 ? key(i, j + 1, true) : key(i, j, false);
    // Number the cells by which can be walked to from which, through doors or not.
    const group = (through) => {
      const id = new Int32Array(columns * rows).fill(-1), sizes = [];
      for (let start = 0; start < id.length; start++) {
        if (id[start] >= 0 || !stands(kind[start])) continue;
        const queue = [start], n = sizes.length;
        id[start] = n;
        for (let q = 0; q < queue.length; q++) {
          const i = queue[q] % columns, j = Math.floor(queue[q] / columns);
          sides.forEach(([x, z], side) => {
            const a = i + x, b = j + z;
            if (!within(a, b) || id[at(a, b)] >= 0 || !stands(kind[at(a, b)])) return;
            const e = edges[between(i, j, side)];
            if (!through && e && e !== door) return;
            id[at(a, b)] = n;
            queue.push(at(a, b));
          });
        }
        sizes.push(queue.length);
      }
      return { id, sizes };
    };
    const parts = group(true);
    for (let round = 0; round < 200; round++) {
      const { id, sizes } = group(false);
      // The corridor each part starts from: its largest stretch of floor with no room around it.
      const corridor = sizes.map(() => 0), reached = new Set(), widest = new Map();
      for (let k = 0; k < id.length; k++) if (id[k] >= 0 && kind[k] === floor && !room(k % columns, Math.floor(k / columns))) corridor[id[k]]++;
      for (let k = 0; k < id.length; k++) {
        if (id[k] < 0) continue;
        const best = widest.get(parts.id[k]);
        if (!best || corridor[id[k]] > best.size) widest.set(parts.id[k], { id: id[k], size: corridor[id[k]] });
      }
      for (const { id } of widest.values()) reached.add(id);
      // The best wall to open for each group that cannot be reached yet.
      const found = new Map();
      for (const top of [false, true]) for (let line = 0; line <= (top ? rows : columns); line++) {
        let run;
        for (let n = 0; n <= (top ? columns : rows); n++) {
          const [i, j] = top ? [n, line] : [line, n], [a, b] = top ? [i, j - 1] : [i - 1, j];
          const here = within(i, j) ? id[at(i, j)] : -1, there = within(a, b) ? id[at(a, b)] : -1, e = n < (top ? columns : rows) ? edges[key(i, j, top)] : 0;
          const joins = (e === wall || e === glass) && here >= 0 && there >= 0 && reached.has(here) !== reached.has(there) &&
            !stepped(i, j, storey) && !stepped(a, b, storey);
          const from = joins ? reached.has(here) ? there : here : -1, pair = joins ? room(i, j) + "," + room(a, b) : "";
          if (run && (run.from !== from || run.pair !== pair)) {
            const best = found.get(run.from);
            if (!best || run.rank < best.rank || run.rank === best.rank && run.length > best.length) found.set(run.from, run);
            run = undefined;
          }
          if (!joins) continue;
          // A door to a corridor is better than one through another room of the same department,
          // and that is better than one from another department or onto a roof.
          const apart = room(i, j) && room(a, b) && rooms[storey][room(i, j) - 1][5] !== rooms[storey][room(a, b) - 1][5];
          const rank = what(i, j) === deck || what(a, b) === deck ? 3 : apart ? 2 : room(i, j) && room(a, b) ? 1 : 0;
          run ??= { from, pair, rank, top, line, at: n, length: 0 };
          run.length++;
        }
      }
      if (!found.size) {
        const lost = sizes.map((size, n) => reached.has(n) ? 0 : size).reduce((a, b) => a + b, 0);
        if (lost) throw Error(`${lost} cells on storey ${storey} cannot be reached`);
        return;
      }
      // While some can still be reached from their own department, the others wait for that.
      const least = Math.min(...[...found.values()].map(run => run.rank));
      for (const { top, line, at: start, length, rank } of found.values()) {
        if (rank > Math.max(least, 1)) continue;
        const width = Math.min(length, length >= cells(6) ? cells(2) : cells(1)), first = start + Math.floor((length - width) / 2);
        for (let n = first; n < first + width; n++) edges[top ? key(n, line, true) : key(line, n, false)] = door;
      }
    }
    throw Error("The doors on storey " + storey + " never settled");
  });

  // Every room has its door by now. These are the others, from one room into the next.
  drawing.levels.forEach(({ through }, storey) => {
    const { edges, room, key, low } = levels[storey];
    for (const [x, y] of through ?? []) {
      // The nearest stretch of wall between two rooms, within a metre and a half.
      const [u, v] = [along(x), down(y)], reach = cells(1.5);
      let best;
      for (let j = Math.floor(v) - reach; j <= v + reach; j++) for (let i = Math.floor(u) - reach; i <= u + reach; i++) for (const top of [false, true]) {
        const [a, b] = low(i, j, top);
        if (edges[key(i, j, top)] !== wall || !room(i, j) || !room(a, b)) continue;
        const gap = Math.hypot(i + (top ? .5 : 0) - u, j + (top ? 0 : .5) - v);
        if (!best || gap < best.gap) best = { gap, k: key(i, j, top) };
      }
      if (!best) throw Error(`No wall between two rooms at ${x}, ${y} on storey ${storey}`);
      edges[best.k] = door;
    }
  });

  const pack = kind => {
    const out = [];
    for (let k = 0; k < kind.length; k++) {
      if (out.length && out.at(-2) === kind[k]) out[out.length - 1]++;
      else out.push(kind[k], 1);
    }
    return out;
  };
  const strips = ({ edges, key }) => {
    const out = [];
    for (const top of [false, true]) for (let line = 0; line <= (top ? rows : columns); line++) for (let n = 0, length = 0; n <= (top ? columns : rows); n++) {
      const e = n < (top ? columns : rows) ? edges[top ? key(n, line, true) : key(line, n, false)] : 0;
      const before = length ? edges[top ? key(n - 1, line, true) : key(line, n - 1, false)] : 0;
      if (length && e !== before) {
        out.push(...top ? [n - length, line] : [line, n - length], length, 2 * before + Number(top));
        length = 0;
      }
      if (e) length++;
    }
    return out;
  };
  const facings = { N: [0, 0, 1, -1], S: [0, 1, 1, 1], W: [0, 0, 0, -1], E: [1, 0, 0, 1] };
  const guns = (drawing.guns ?? []).map(([x, y, storey, facing]) => {
    const level = levels[storey], [di, dj, top, side] = facings[facing] ?? [];
    if (top === undefined) throw Error("A gun faces N, E, S or W, not " + facing);
    const stands = (i, j) => level && within(i, j) && level.stands(level.kind[at(i, j)]) && !stepped(i, j, storey);
    // Rounding to whole cells moves an edge by up to half of one. Where that has passed
    // the gunner, they stand on the near side of it.
    const [i0, j0] = [0, .5].map(back => [Math.floor(along(x) - back * side * (1 - top)), Math.floor(down(y) - back * side * top)])
      .find(c => stands(...c)) ?? [-1, -1];
    if (!stands(i0, j0)) throw Error("Nobody can stand at the gun at " + [x, y] + " on storey " + storey);
    // The first thing to stand at within two metres that way.
    for (let i = i0, j = j0, n = 0; n < cells(2) && stands(i, j); n++, i += side * (1 - top), j += side * top) {
      const k = level.key(i + di, j + dj, !!top);
      if (!level.edges[k]) continue;
      if (level.edges[k] === wall) level.edges[k] = port;
      return [i + di, j + dj, top, storey, side];
    }
    // Or on a stand of its own, out on the floor.
    return [i0 + di, j0 + dj, top, storey, side];
  });
  // The switch and the panel go on the first wall within two metres of where they are drawn.
  const control = ([x, y, storey, facing], kind) => {
    const level = levels[storey], [di, dj, top, side] = facings[facing];
    for (let i = Math.floor(along(x)), j = Math.floor(down(y)), n = 0; n < cells(2); n++, i += side * (1 - top), j += side * top) {
      if (!level || !within(i, j) || !level.stands(level.kind[at(i, j)])) break;
      const edge = level.edges[level.key(i + di, j + dj, !!top)];
      if (edge === wall) return [i + di, j + dj, top, storey, side, kind];
      if (edge) break;
    }
    throw Error("There is no wall for the controls at " + [x, y] + " on storey " + storey);
  };
  const { power } = drawing;
  for (const name of power?.locks ?? []) {
    let found = 0;
    levels.forEach(({ edges, room, key, low }, storey) => {
      const locked = (i, j) => rooms[storey][room(i, j) - 1]?.[0].startsWith(name);
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) for (const top of [false, true]) {
        const k = key(i, j, top), [a, b] = low(i, j, top);
        if (edges[k] !== door || !locked(i, j) && !locked(a, b)) continue;
        // Once in, there is nothing to hold the way on into the rest of the same department.
        if (room(i, j) && room(a, b) && rooms[storey][room(i, j) - 1][5] === rooms[storey][room(a, b) - 1][5]) continue;
        edges[k] = lock;
        found++;
      }
    });
    if (!found) throw Error("No room called " + name + " has a door to lock");
  }
  const supply = power && {
    capacity: power.capacity, standby: power.standby, hours: power.hours,
    breakers: power.breakers.map(([name, load]) => [name, load]),
    // Breaker, storey, then the cells from one corner up to the other.
    feeds: power.breakers.flatMap(([, , feeds], n) => Object.entries(feeds).flatMap(([storey, list]) => list.map(r => [n, +storey, ...span(["", ...r])]))),
    controls: [control(power.generator, 0), control(power.panel, 1)],
  };
  // What stands in the rooms, if the drawing asks for any.
  const furniture = drawing.furnish
    ? furnish({ columns, rows, levels, rooms, span, stepped, guns, controls: supply?.controls, open, ...drawing.furnish })
    : levels.map(() => []);
  const blueprint = {
    label: drawing.label,
    at: [drawing.at[0], drawing.at[1] + rows / stretch[1] / drawing.survey[1]],
    columns, rows, pitch: drawing.pitch, stairs,
    levels: levels.map((l, storey) => ({ cells: pack(l.kind), edges: strips(l), furniture: furniture[storey] })),
    guns,
    ...supply && { power: supply },
  };
  check(blueprint);
  return blueprint;
}

// Everyone who comes in by an outside door can get to every floor and roof.
function check({ columns, rows, levels, stairs }) {
  const size = columns * rows, kinds = levels.map(l => {
    const kind = new Uint8Array(size);
    for (let n = 0, k = 0; n < l.cells.length; k += l.cells[n + 1], n += 2) kind.fill(l.cells[n], k, k + l.cells[n + 1]);
    return kind;
  });
  const edges = levels.map(l => {
    const e = new Uint8Array(2 * (columns + 1) * (rows + 1));
    for (let n = 0; n < l.edges.length; n += 4) for (let m = 0; m < l.edges[n + 2]; m++) {
      const top = l.edges[n + 3] & 1;
      e[2 * ((l.edges[n + 1] + (top ? 0 : m)) * (columns + 1) + l.edges[n] + (top ? m : 0)) + top] = l.edges[n + 3] >> 1;
    }
    return e;
  });
  // Nobody stands where there is furniture, which must leave a way to everywhere else.
  const filled = levels.map(l => {
    const cells = new Set();
    for (let n = 0; n < l.furniture.length; n += 4) cells.add(l.furniture[n + 1] * columns + l.furniture[n]);
    return cells;
  });
  const stands = (s, i, j) => i >= 0 && j >= 0 && i < columns && j < rows && (kinds[s][j * columns + i] === floor || kinds[s][j * columns + i] === deck) && !filled[s].has(j * columns + i);
  const edge = (s, i, j, top) => edges[s][2 * (j * (columns + 1) + i) + top];
  const seen = kinds.map(() => new Uint8Array(size)), queue = [];
  const visit = (s, i, j) => {
    if (!stands(s, i, j) || seen[s][j * columns + i]) return;
    seen[s][j * columns + i] = 1;
    queue.push([s, i, j]);
  };
  // In by every door that has the open air on one side.
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) for (const top of [0, 1]) {
    if (edge(0, i, j, top) !== door) continue;
    const [a, b] = top ? [i, j - 1] : [i - 1, j];
    if (stands(0, i, j) !== stands(0, a, b)) {
      visit(0, i, j);
      visit(0, a, b);
    }
  }
  if (!queue.length) throw Error("The building has no way in");
  for (let q = 0; q < queue.length; q++) {
    const [s, i, j] = queue[q];
    for (const [x, z, a, b, top] of [[0, -1, i, j, 1], [1, 0, i + 1, j, 0], [0, 1, i, j + 1, 1], [-1, 0, i, j, 0]]) {
      const e = edge(s, a, b, top);
      if (!e || e === door || e === lock) visit(s, i + x, j + z);
    }
    // Onto the stairs at either end, and off at the other on the next storey.
    for (const [si, sj, di, dj, length, width, low, high] of stairs) for (let w = 0; w < width; w++) {
      const foot = [si - di - dj * w, sj - dj + di * w], top = [si + di * length - dj * w, sj + dj * length + di * w];
      if (i === foot[0] && j === foot[1] && s >= low && s < high) visit(s + 1, top[0], top[1]);
      if (i === top[0] && j === top[1] && s > low && s <= high) visit(s - 1, foot[0], foot[1]);
    }
  }
  kinds.forEach((kind, s) => {
    let lost = 0;
    for (let k = 0; k < size; k++) {
      const i = k % columns, j = Math.floor(k / columns);
      // Nobody stands where the stairs are.
      if (stands(s, i, j) && !seen[s][k] && !stairs.some(([si, sj, di, dj, length, width, low, high]) => {
        const a = (i - si) * di + (j - sj) * dj, b = (j - sj) * di - (i - si) * dj;
        return s >= low && s <= high && a >= 0 && a < length && b >= 0 && b < width;
      })) lost++;
    }
    if (lost) throw Error(`${lost} cells on storey ${s} cannot be reached from outside`);
  });
}
