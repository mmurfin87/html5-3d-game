// Furniture for a building that was drawn by hand. Each room is fitted out by its
// name, and some of what stands in it has been knocked over since. Nothing is put
// where it would cut one part of a floor off from another, in a doorway, at the head
// or foot of stairs, or where someone stands to work a gun or a switch.
//
// Every piece fills one cell with its back to one of the four sides. `turn` counts
// the sides round from the top: 0 has its back to the cell above, 1 to the right.

// The game knows pieces by their place in this list: `pieces` in `src/blueprint.ts`.
export const pieces = ["bed", "wardrobe", "sofa", "table", "counter", "stove", "fridge", "tub", "sink", "shelf", "crate", "bench", "desk", "cabinet", "pew", "altar", "plant",
  "cot", "gurney", "wheelchair", "drip", "cart", "monitor", "chair", "screen", "locker", "hamper", "tank", "scanner", "couch", "lamp", "machine", "vending",
  "gurneyDown", "chairDown", "cartDown", "wheelchairDown", "dripDown",
  "terminal", "labBench", "bin", "cotLeft", "cotDown", "screenDown", "shelfDown", "cabinetDown", "tableDown", "benchDown", "lockerOpen", "plantDown", "binDown", "heap", "body", "pile", "engine"];
// What each may become when it has been knocked over, emptied or left in a hurry.
const down = { gurney: ["gurneyDown"], chair: ["chairDown"], cart: ["cartDown"], wheelchair: ["wheelchairDown"], drip: ["dripDown"], monitor: ["dripDown"],
  cot: ["cotLeft", "cotLeft", "cotDown"], screen: ["screenDown"], shelf: ["shelfDown"], cabinet: ["cabinetDown"], table: ["tableDown"], bench: ["benchDown"],
  locker: ["lockerOpen"], plant: ["plantDown"], bin: ["binDown"], hamper: ["heap"] };

import { cells } from "../src/worldScale.ts";
const clearance = cells(1);
const floor = 1, wall = 1, glass = 2, door = 3, port = 5, lock = 6;
const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// A small generator of numbers from 0 up to 1, the same every time for the same seed.
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6d2b79f5 >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// What goes in a room, by the start of its name. The first that matches is used.
const kits = [
  [/^(Secure|Seclusion)/, r => {
    r.against("cot", 1);
    r.loose(["chair", "heap"], 1);
  }],
  [/^(Bed|Child |Isolation)/, r => {
    for (const bed of r.bay("cot", 4, r.per(24), 2)) {
      r.divide(bed, 2);
      r.beside(bed, "cabinet", 1);
      r.beside(bed, r.pick(["drip", "monitor"]), -1);
      if (r.chance(.4)) r.ahead(bed, r.pick(["chair", "screen", "wheelchair", "table"]), 2);
    }
    r.against("sink", 1);
    r.against("locker", 1);
    r.against("chair", 2, { glazed: true });
    r.against(["sofa", "bin", "plant"], 2);
    r.loose(["screen", "wheelchair", "hamper", "cart", "chair", "table", "drip"], r.per(26));
  }],
  [/^(Exam|Fast track|Test|Triage)/, r => {
    for (const bed of r.bay("gurney", 5, r.per(45), 2)) {
      r.beside(bed, "cart", 1);
      r.beside(bed, "monitor", -1);
      if (r.chance(.6)) r.near(bed, r.pick(["screen", "lamp", "drip"]), 2);
    }
    for (const desk of r.against("desk", 1)) r.ahead(desk, "chair");
    r.against("chair", 1, { glazed: true });
    r.against("sink", 1);
    r.against("bin", 1);
    r.against("cabinet", 2);
    r.loose(["drip", "screen", "chair", "cart", "hamper", "wheelchair"], r.per(24));
  }],
  [/^Resus/, r => {
    const stalls = r.stalls("gurney", 4);
    for (const bed of stalls.length ? stalls : r.bay("gurney", 4, r.per(40))) {
      r.beside(bed, "monitor", 1);
      r.beside(bed, "drip", -1);
      r.ahead(bed, r.pick(["cart", "lamp", "machine", "bin"]), 2);
    }
    r.against("cart", r.per(130));
    r.against("machine", r.per(85));
    r.against("tank", r.per(85));
    r.against("cabinet", r.per(40));
    r.against("counter", r.per(65));
    r.against("sink", r.per(130));
    r.loose(["screen", "chair", "drip", "hamper", "gurney"], r.per(40));
  }],
  [/^(Theatre|Cath lab|Endoscopy)/, r => {
    for (const table of r.middle("couch", 1)) {
      r.beside(table, "lamp", 1);
      r.beside(table, "machine", -1);
      for (const name of ["cart", "cart", "drip", "monitor", "lamp", "bin", "tank"]) r.near(table, name, 2);
    }
    r.against("monitor", r.per(145));
    r.against("cabinet", r.per(60));
    r.against("counter", r.per(60));
    r.against("tank", r.per(145));
    r.against("sink", r.per(145));
    r.against("bin", 1);
    r.loose(["cart", "drip", "machine", "monitor", "hamper", "chair", "gurney"], r.per(28));
  }],
  [/^(CT|MRI$|Nuclear)/, r => {
    for (const ring of r.middle("scanner", 1)) {
      const couch = r.ahead(ring, "couch");
      if (couch) for (const name of ["drip", "gurney", "machine"]) r.near(couch, name, 2);
    }
    r.against("cabinet", r.per(75));
    r.against("counter", r.per(75));
    r.against("terminal", r.per(150));
    r.against("chair", r.per(150));
    r.against("cart", 1);
    r.against("tank", 1);
    r.loose(["screen", "wheelchair", "chair", "drip", "gurney", "hamper"], r.per(22));
  }],
  [/^(X-ray|Fluoroscopy|Mammography|Ultrasound)/, r => {
    for (const table of r.middle("couch", 1)) {
      r.beside(table, "machine", 1);
      r.near(table, "lamp", 2);
    }
    r.against("terminal", r.per(100));
    r.against("screen", 1);
    r.against("cabinet", r.per(50));
    r.against("chair", r.per(100));
    for (const desk of r.against("desk", 1)) r.ahead(desk, "chair");
    r.loose(["wheelchair", "gurney", "cart", "screen", "chair", "drip"], r.per(32));
  }],
  [/^(Pre-op)/, r => {
    for (const bed of [...r.bay("gurney", 4, 24, 4), ...r.stalls("gurney", 4)]) {
      r.divide(bed, 2);
      r.beside(bed, r.pick(["monitor", "drip"]), 1);
      if (r.chance(.5)) r.beside(bed, r.pick(["cabinet", "cart", "chair"]), -1);
    }
    r.against("cabinet", r.per(250));
    r.against("sink", r.per(625));
    r.loose(["screen", "cart", "wheelchair", "hamper", "gurney", "bin", "chair", "drip"], r.per(30));
  }],
  [/(waiting|Lounge|lounge|Discharge|Day room|Sun room|Family)/, r => {
    r.rows("bench", 5, 2, { run: 4, gap: 2, upset: .8 });
    r.against("vending", r.per(325));
    r.against("plant", r.per(215), { glazed: true });
    r.against("table", r.per(325), { glazed: true });
    r.against("bin", 1);
    r.loose(["wheelchair", "chair", "drip", "gurney"], r.per(55));
  }],
  // Seats round planters, and those there were no rooms left for.
  [/^Lobby/, r => {
    for (const plant of r.middle("plant", r.per(300), { apart: 9 })) r.round(plant, "bench", 4, true);
    for (const bed of r.middle("gurney", r.per(115), { apart: 4 })) if (r.chance(.6)) r.near(bed, r.pick(["drip", "chair", "monitor"]), 1);
    r.against("bench", r.per(150), { glazed: true });
    r.against("plant", r.per(350), { glazed: true });
    r.against("vending", r.per(700));
    r.against("bin", r.per(700));
    r.loose(["wheelchair", "chair", "body", "heap", "cart", "screen", "crate", "bin"], r.per(45));
  }],
  [/^Gallery/, r => {
    r.against("bench", r.per(85), { glazed: true });
    r.against("plant", r.per(125), { glazed: true });
    r.loose(["wheelchair", "chair", "heap"], 4);
  }],
  [/^(Nurse station|Fast-track desk|Desk)/, r => {
    r.ring(["counter", "counter", "terminal"]);
    r.middle("chair", r.per(60) + 1);
    r.middle("cabinet", Math.round(r.cells.length / 90) + 1);
    r.middle("bin", 1);
  }],
  [/^Medical records/, r => {
    r.rows("shelf", 4, 2, { run: 5, gap: 2, upset: .8 });
    for (const desk of r.against("desk", r.per(165))) r.ahead(desk, "chair");
    r.against("cabinet", r.per(65));
    r.loose(["crate", "heap", "chair"], r.per(60));
  }],
  [/^(Registration|Imaging reception|Control|Security|Reading room|Staff base|Admitting)/, r => {
    for (const desk of [...r.against("desk", r.per(60), { apart: 3 }), ...r.stalls("desk", 4)]) {
      r.ahead(desk, "chair");
      if (r.chance(.4)) r.beside(desk, r.pick(["cabinet", "shelf"]), 1);
    }
    r.against("cabinet", r.per(35));
    r.against("shelf", r.per(200));
    r.against("plant", 1, { glazed: true });
    r.against("bin", 1);
    r.loose(["chair", "crate", "chair"], r.per(60));
  }],
  [/^(Pharmacy|Medicines|Blood bank|Gift shop)/, r => {
    r.rows("shelf", 5, 2, { run: 5, gap: 2, holes: .08, upset: .8, double: r.cells.length > 300 });
    r.against("counter", r.per(120));
    r.against("fridge", r.per(200));
    r.loose(["cart", "crate", "chair"], r.per(60));
  }],
  [/^(Laboratory|Blood draw|Sterile processing|Biomedical workshop|Work room)/, r => {
    // Benches, with something tall between every two lines of them.
    r.rows([["labBench", "labBench", "counter"], ["shelf", "shelf", "cabinet"]], 5, 3, { run: 5, gap: 3, holes: .08, upset: .6 });
    r.against(["counter", "cabinet", "labBench"], r.per(45), { glazed: true });
    r.against("fridge", r.per(450));
    r.against("sink", r.per(450));
    r.against("machine", r.per(300));
    r.against("bin", r.per(450));
    r.loose(["chair", "cart", "chair", "crate"], r.per(45));
  }],
  [/^(Soiled|Housekeeping)/, r => {
    r.against("hamper", r.per(25));
    r.against("shelf", r.per(45));
    r.against("sink", 1);
    r.against("bin", r.per(65));
    r.loose(["cart", "crate", "heap"], 3);
  }],
  [/^(Equipment)/, r => {
    for (const name of ["gurney", "wheelchair", "drip", "monitor", "tank"]) r.against(name, r.per(60));
    r.against("machine", r.per(90));
    r.loose(["wheelchair", "drip", "lamp"], 2);
  }],
  [/^(Store|Suppl|Clean supply|Receiving|Engineering|MRI plant)/, r => {
    r.against("shelf", r.per(24));
    r.rows("shelf", 6, 3, { run: 5, gap: 2, holes: .12, upset: .8, double: r.cells.length > 300 });
    r.against("crate", r.per(60));
    r.loose(["crate", "crate", "cart", "tank", "heap"], r.per(30));
  }],
  [/^Kitchen/, r => {
    r.against("stove", r.per(120));
    r.against("fridge", r.per(180));
    r.against("sink", r.per(235));
    r.against("counter", r.per(90));
    r.rows("counter", 6, 3, { run: 5, gap: 2 });
    r.against("shelf", r.per(140));
    r.loose(["cart", "crate", "bin", "chair", "table"], r.per(40));
  }],
  [/^(Dining|Café)/, r => {
    for (const table of r.middle("table", r.per(28), { apart: 4 })) r.round(table, "chair", 3);
    r.against("counter", r.per(190));
    r.against("vending", r.per(570));
    r.against("fridge", 1);
    r.against("bin", r.per(570));
    r.against("plant", r.per(380), { glazed: true });
  }],
  [/^(Chapel|Prayer)/, r => {
    r.front("altar");
    r.rows("pew", 3, 3, { run: 7, gap: 2, toward: true });
    r.loose(["heap", "body", "chair"], r.per(60));
    r.against("plant", r.per(155), { glazed: true });
  }],
  [/^Staff lockers/, r => {
    r.rows("locker", 5, 3, { run: 5, gap: 3, double: true });
    r.against("bench", r.per(75));
    r.against("sink", r.per(145));
    r.loose(["bench", "chair", "heap", "hamper"], r.per(35));
  }],
  [/^Staff/, r => {
    r.against("locker", r.per(24));
    r.against("bench", r.per(160));
    for (const table of r.middle("table", r.per(160), { apart: 5 })) r.round(table, "chair", 3);
    r.against("sofa", r.per(160));
    r.against("fridge", 1);
    r.against("sink", 1);
    r.against("counter", r.per(240));
    r.loose(["chair", "heap", "crate", "table"], r.per(50));
  }],
  [/^Morgue/, r => {
    r.against("locker", r.per(30));
    r.middle("gurney", r.per(85), { apart: 3 });
    r.middle("body", r.per(50), { apart: 2 });
    r.against("sink", r.per(170));
    r.against("cart", 1);
  }],
  [/^(Decontamination|Ambulance entry|Sally port)/, r => {
    r.against("gurney", r.per(65));
    r.against("wheelchair", r.per(100));
    r.against("tank", r.per(100));
    r.against("hamper", 1);
    r.against("bench", r.per(100));
    r.against("bin", r.per(100));
    r.loose(["body", "gurney", "screen", "drip", "heap"], r.per(20));
  }],
  [/^(Generator|Chillers)/, r => {
    r.middle("engine", r.per(40), { apart: 3 });
    r.against("tank", r.per(120));
    r.against("locker", r.per(200));
    r.against("crate", r.per(150));
    r.against("shelf", r.per(200));
  }],
  [/^Fuel/, r => { r.rows("tank", 4, 2, { run: 3, gap: 2 }); }],
  [/^Breaker/, r => {
    r.against("locker", r.per(45));
    r.against("crate", r.per(90));
    r.loose(["crate", "chair", "tank"], r.per(45));
  }],
  [/./, r => {
    r.against("cabinet", 2);
    r.against("table", 1);
    r.against("chair", 2);
  }],
];

// `levels` are as `blueprint.mjs` has them. `guns` and `controls` are placed as it
// places them. `mess` is how much of what can fall over has, from 0 to 1.
// Returns what the blueprint keeps for each level: i, j, piece, turn, over and over.
export function furnish({ columns, rows, levels, rooms, span, stepped, guns = [], controls = [], open, mess = .3, seed = 1 }) {
  const at = (i, j) => j * columns + i, within = (i, j) => i >= 0 && j >= 0 && i < columns && j < rows;
  return levels.map(({ kind, label, edges, key }, storey) => {
    const taken = new Map(), kept = new Uint8Array(columns * rows);
    const between = (i, j, side) => edges[side === 0 ? key(i, j, true) : side === 1 ? key(i + 1, j, false) : side === 2 ? key(i, j + 1, true) : key(i, j, false)];
    const passes = e => !e || e === door || e === lock;
    const walk = (i, j) => within(i, j) && kind[at(i, j)] === floor && !stepped(i, j, storey) && !taken.has(at(i, j));
    const keep = (i, j) => { if (within(i, j)) kept[at(i, j)] = 1; };
    // A metre clear on both sides of every door.
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) for (const top of [false, true]) {
      const e = edges[key(i, j, top)];
      if (e !== door && e !== lock) continue;
      for (let n = -clearance; n < clearance; n++) keep(top ? i : i + n, top ? j + n : j);
    }
    // A metre clear round the stairs.
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) if (stepped(i, j, storey) || stepped(i, j, storey - 1))
      for (let b = -clearance; b <= clearance; b++) for (let a = -clearance; a <= clearance; a++) keep(i + a, j + b);
    // Where someone stands at a gun or a switch, with a cell behind them and to either side,
    // and the first three cells a gun looks over.
    const clear = ([i, j, top, s, side], ahead) => {
      if (s !== storey) return;
      for (let n = -ahead; n < 2; n++) for (const m of [-1, 0, 1]) {
        const back = side > 0 ? -1 - n : n;
        keep(top ? i + m : i + back, top ? j + back : j + m);
      }
    };
    for (const gun of guns) clear(gun, 3);
    for (const control of controls) clear(control, 0);

    // Taking a cell must leave those around it joined to each other by some way within `reach` cells.
    const safe = (i, j, reach) => {
      const round = sides.flatMap(([x, z], side) => passes(between(i, j, side)) && walk(i + x, j + z) ? [[i + x, j + z]] : []);
      if (round.length < 2) return true;
      const seen = new Set([at(...round[0])]), queue = [round[0]];
      for (const [a, b] of queue) sides.forEach(([x, z], side) => {
        const c = a + x, d = b + z;
        if (c === i && d === j || Math.abs(c - i) > reach || Math.abs(d - j) > reach || seen.has(at(c, d)) || !passes(between(a, b, side)) || !walk(c, d)) return;
        seen.add(at(c, d));
        queue.push([c, d]);
      });
      return round.every(c => seen.has(at(...c)));
    };

    const fit = (cells, rand, mess) => {
      const mine = new Set(cells.map(c => at(...c))), has = (i, j) => mine.has(at(i, j));
      // However little room there is, over half of it is left to walk in.
      const most = Math.floor(cells.length * .45);
      let count = 0;
      const pick = list => list[Math.floor(rand() * list.length)];
      const shuffled = list => {
        const out = [...list];
        for (let n = out.length - 1; n > 0; n--) {
          const m = Math.floor(rand() * (n + 1));
          [out[n], out[m]] = [out[m], out[n]];
        }
        return out;
      };
      const put = (i, j, name, turn, { upset = 1, reach = 3 } = {}) => {
        if (Array.isArray(name)) name = pick(name);
        if (count >= most || !has(i, j) || !walk(i, j) || kept[at(i, j)] || !safe(i, j, reach)) return;
        let now = name, way = turn;
        if (down[name] && rand() < mess * upset) {
          now = pick(down[name]);
          // Beds and lockers stay where they were. The rest has gone over any way round.
          if (now !== "cotLeft" && now !== "lockerOpen") way = Math.floor(rand() * 4);
        }
        taken.set(at(i, j), [i, j, pieces.indexOf(now), way]);
        count++;
        // What goes round it is placed as it was before.
        return { i, j, turn };
      };
      const solid = e => e === wall || e === glass || e === port;
      // The cells with a wall behind them, and which side it is on.
      const edge = shuffled(cells.flatMap(([i, j]) => sides.flatMap((_, side) => solid(between(i, j, side)) ? [{ i, j, side, glazed: between(i, j, side) !== wall }] : [])));
      const inner = shuffled(cells.filter(([i, j]) => sides.every(([x, z], side) => !between(i, j, side) && has(i + x, j + z))));
      const far = (list, i, j, apart) => list.every(p => Math.max(Math.abs(p.i - i), Math.abs(p.j - j)) >= apart);
      const several = (spots, name, count, apart, turnOf) => {
        const out = [];
        for (const s of spots) {
          if (out.length >= count) break;
          if (!far(out, s.i, s.j, apart)) continue;
          const placed = put(s.i, s.j, name, turnOf(s));
          if (placed) out.push(placed);
        }
        return out;
      };
      return {
        cells, pick,
        // One for every so many cells of the room, and never none.
        per: n => Math.max(1, Math.round(cells.length / n)),
        chance: share => rand() < share,
        // A line of beds with their heads to the longest walls that will take them, `every` cells apart.
        bay: (name, every, most, walls = 1) => {
          const lines = new Map(), out = [];
          for (const { i, j, side, glazed } of edge) {
            if (glazed || kept[at(i, j)] || !walk(i, j)) continue;
            const line = side + ":" + (side % 2 ? i : j);
            lines.set(line, [...lines.get(line) ?? [], { i, j, side }]);
          }
          let used = 0;
          for (const line of [...lines.values()].sort((a, b) => b.length - a.length)) {
            if (used === walls) break;
            const before = out.length;
            line.sort((a, b) => a.i - b.i || a.j - b.j);
            // One cell in from the corner, for what stands beside the first.
            for (const { i, j, side } of line.slice(1)) if (out.length < most && far(out, i, j, every)) {
              const placed = put(i, j, name, side);
              if (placed) out.push(placed);
            }
            // A wall with no room for any is passed over for the next.
            if (out.length > before) used++;
          }
          return out;
        },
        // Backed onto a wall. Things keep off the windows unless told they may stand there.
        against: (name, count, { apart = 1, glazed = false } = {}) => several(edge.filter(e => glazed || !e.glazed), name, count, apart, s => s.side),
        // Out in the room, away from every wall.
        middle: (name, count, { apart = 2 } = {}) => several(inner.map(([i, j]) => ({ i, j })), name, count, apart, () => Math.floor(rand() * 4)),
        // Anywhere at all, any way round.
        loose: (names, count) => several(shuffled(cells).map(([i, j]) => ({ i, j })), names, count, 1, () => Math.floor(rand() * 4)).length,
        // To the left or right of something, facing the same way, `gap` cells off.
        beside: ({ i, j, turn }, name, way, gap = 1) => {
          const [x, z] = sides[(turn + (way > 0 ? 1 : 3)) % 4];
          return put(i + x * gap, j + z * gap, name, turn);
        },
        // In front of something, turned to face it.
        ahead: ({ i, j, turn }, name, gap = 1) => {
          const [x, z] = sides[(turn + 2) % 4];
          return put(i + x * gap, j + z * gap, name, name === "couch" ? turn : (turn + 2) % 4);
        },
        // A screen two cells deep on one side of something, `gap` cells off.
        divide: ({ i, j, turn }, gap) => {
          const [x, z] = sides[(turn + 1) % 4], [a, b] = sides[(turn + 2) % 4];
          for (const n of [0, 1]) put(i + x * gap + a * n, j + z * gap + b * n, "screen", (turn + 1) % 4, { upset: .6 });
        },
        // Stalls down the middle of a large room: a line of screens, with things backed onto it
        // from both sides `every` cells apart, and a screen between each and the next.
        stalls(name, every) {
          const [i0, j0, i1, j1] = cells.reduce(([a, b, c, d], [i, j]) => [Math.min(a, i), Math.min(b, j), Math.max(c, i), Math.max(d, j)], [Infinity, Infinity, -Infinity, -Infinity]);
          const wide = i1 - i0 >= j1 - j0, [from, to, low, high] = wide ? [j0, j1, i0, i1] : [i0, i1, j0, j1], out = [];
          const lines = Math.floor((to - from - 3) / 10);
          for (let k = 0; k < lines; k++) {
            const line = Math.round(from + (to - from) * (k + 1) / (lines + 1));
            for (let n = low + 4; n <= high - 4; n += every) {
              for (const [step, turn] of [[-1, wide ? 2 : 1], [1, wide ? 0 : 3]]) {
                const placed = put(wide ? n : line + step, wide ? line + step : n, name, turn);
                if (!placed) continue;
                this.divide(placed, 2);
                out.push(placed);
              }
              // A way through the line between every third and the next.
              for (const m of [-1, 0, 1]) if ((n - low - 4) / every % 3 < 2 || m < 1) put(wide ? n + m : line, wide ? line : n + m, "screen", wide ? 0 : 1, { upset: .4, reach: 5 });
            }
          }
          return out;
        },
        // Somewhere round something, within `reach` cells of it.
        near: ({ i, j }, name, reach) => {
          const spots = [];
          for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) if (Math.max(Math.abs(a), Math.abs(b)) === reach) spots.push({ i: i + a, j: j + b });
          return several(shuffled(spots), name, 1, 1, () => Math.floor(rand() * 4))[0];
        },
        // On the sides of something, turned to face it, or with their backs to it.
        round: ({ i, j }, name, count, away) => {
          for (const side of shuffled([0, 1, 2, 3]).slice(0, count)) put(i + sides[side][0], j + sides[side][1], name, away ? (side + 2) % 4 : side);
        },
        // Something dragged across a passage from wall to wall, with a way left through it.
        block: (names, count, apart) => {
          const made = [];
          for (const [i, j] of shuffled(cells)) {
            if (made.length >= count) break;
            if (!far(made, i, j, apart)) continue;
            for (const [x, z, low, high] of [[1, 0, 3, 1], [0, 1, 0, 2]]) {
              // Out to the wall each way.
              const span = [[i, j]];
              for (const [way, side] of [[-1, low], [1, high]]) {
                let [a, b] = [i, j];
                while (span.length < 14 && has(a, b) && !between(a, b, side)) span[way < 0 ? "unshift" : "push"]([a += x * way, b += z * way]);
              }
              if (span.length < 5 || span.length > 12 || !span.every(([a, b]) => has(a, b) && walk(a, b) && !kept[at(a, b)])) continue;
              const gap = Math.floor(rand() * (span.length - 1));
              span.forEach(([a, b], n) => {
                if (n !== gap && n !== gap + 1) put(a, b, names, Math.floor(rand() * 4), { reach: 14 });
              });
              made.push({ i, j });
              break;
            }
          }
          return made.length;
        },
        // In the middle of the wall that lines of things face.
        front: name => {
          const mean = n => cells.reduce((sum, c) => sum + c[n], 0) / cells.length, [i, j] = [mean(0), mean(1)];
          const wide = Math.max(...cells.map(c => Math.abs(c[0] - i))) >= Math.max(...cells.map(c => Math.abs(c[1] - j)));
          const spots = edge.filter(e => e.side === (wide ? 0 : 3)).sort((a, b) => wide ? Math.abs(a.i - i) - Math.abs(b.i - i) : Math.abs(a.j - j) - Math.abs(b.j - j));
          return several(spots, name, 1, 1, s => s.side)[0];
        },
        // Lines of it across the room, `every` cells apart, with a way through after each `run`
        // of them. `holes` is the share that is missing, and `upset` how readily it goes over.
        // They face each other in pairs, or all `toward` the front.
        // `double` lines stand back to back. Given a list of lists, each line takes the next.
        // Where there is no room to keep `margin` cells off the walls, they stand closer.
        rows(name, every, margin, { run = 5, gap = 1, holes = 0, upset = 0, toward = false, double = false } = {}) {
          const [i0, j0, i1, j1] = cells.reduce(([a, b, c, d], [i, j]) => [Math.min(a, i), Math.min(b, j), Math.max(c, i), Math.max(d, j)], [Infinity, Infinity, -Infinity, -Infinity]);
          const wide = i1 - i0 >= j1 - j0, [from, to, low, high] = wide ? [j0, j1, i0, i1] : [i0, i1, j0, j1];
          let count = 0;
          for (let line = from + margin, k = 0; line <= to - margin; line += every, k++) for (let n = low + margin; n <= high - margin; n++) {
            if ((n - low - margin) % (run + gap) >= run || rand() < holes) continue;
            const back = k % 2 && !toward && !double, names = Array.isArray(name[0]) ? name[k % name.length] : name;
            if (put(wide ? n : line, wide ? line : n, names, wide ? back ? 0 : 2 : back ? 3 : 1, { upset })) count++;
            if (double && put(wide ? n : line + 1, wide ? line + 1 : n, names, wide ? 0 : 3, { upset })) count++;
          }
          return count || margin < 2 ? count : this.rows(name, every, margin - 1, { run, gap, holes, upset, toward, double });
        },
        // A counter round the edge of a place with no walls of its own, open in the middle of each side.
        // Where there is no room for that, a line of it.
        ring(name) {
          const [i0, j0, i1, j1] = cells.reduce(([a, b, c, d], [i, j]) => [Math.min(a, i), Math.min(b, j), Math.max(c, i), Math.max(d, j)], [Infinity, Infinity, -Infinity, -Infinity]);
          const a = i0 + 2, b = j0 + 2, c = i1 - 2, d = j1 - 2, gap = (n, low, high) => Math.abs(n - (low + high) / 2) < 1.5;
          if (c - a < 3 || d - b < 3) return void this.rows(name, 4, 1);
          for (let i = a; i <= c; i++) if (!gap(i, a, c)) {
            put(i, b, name, 2);
            put(i, d, name, 0);
          }
          for (let j = b + 1; j < d; j++) if (!gap(j, b, d)) {
            put(a, j, name, 1);
            put(c, j, name, 3);
          }
        },
      };
    };

    const list = rooms[storey] ?? [], used = new Uint8Array(columns * rows);
    list.forEach((room, n) => {
      const [name, , , , , , type] = room, [i0, j0, i1, j1] = span(room), cells = [];
      if (["stair", "lift", "block", "void"].includes(type)) return;
      for (let j = Math.max(0, j0); j < Math.min(rows, j1); j++) for (let i = Math.max(0, i0); i < Math.min(columns, i1); i++) {
        if (kind[at(i, j)] !== floor || label[at(i, j)] !== (open.has(type) ? 0 : n + 1)) continue;
        cells.push([i, j]);
        used[at(i, j)] = 1;
      }
      if (cells.length < 4) return;
      // Some rooms were barely touched, and some were torn apart.
      const rand = random(seed + 7919 * storey + 104729 * n), torn = mess * [.3, 1, 1, 1.9][Math.floor(rand() * 4)], r = fit(cells, rand, Math.min(.9, torn));
      kits.find(([match]) => match.test(name))[1](r);
      r.loose(["heap", "heap", "body", "chair"], Math.round(cells.length / 40 * torn * (.5 + rand())));
    });
    // The corridors: whatever was being wheeled along them when it all stopped.
    const corridor = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) if (kind[at(i, j)] === floor && !label[at(i, j)] && !used[at(i, j)]) corridor.push([i, j]);
    if (corridor.length) {
      const r = fit(corridor, random(seed + 15485863 * (storey + 1)), mess), count = Math.round(corridor.length / 60);
      // Where someone tried to hold them back.
      r.block(["pile", "pile", "cabinetDown", "tableDown", "benchDown", "gurneyDown", "crate", "cotDown"], mess && Math.ceil(corridor.length / 900), 24);
      for (const name of ["gurney", "gurney", "wheelchair", "cart", "hamper", "drip", "chair", "bin"]) r.against(name, Math.ceil(count / 8), { apart: 3 });
      r.loose(["gurney", "wheelchair", "cart", "chair", "drip", "screen", "heap", "body", "cot"], Math.round(count * mess * 4));
    }
    return [...taken.values()].flat();
  });
}
