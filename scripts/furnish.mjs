// Furniture for a building that was drawn by hand. Each room is fitted out by its
// name, and some of what stands in it has been knocked over since. Nothing is put
// where it would cut one part of a floor off from another, in a doorway, at the head
// or foot of stairs, or where someone stands to work a gun or a switch.
//
// Every piece fills one cell with its back to one of the four sides. `turn` counts
// the sides round from the top: 0 has its back to the cell above, 1 to the right.
// What someone lies on is two cells long: its head is in one, and its "foot" in the
// next, away from its back. Both are put down together or not at all.
//
// The kits say how far things stand from each other in metres. A cell is the least
// there can be between them.

// The game knows pieces by their place in this list: `pieces` in `src/blueprint.ts`.
export const pieces = ["bed", "wardrobe", "sofa", "table", "counter", "stove", "fridge", "tub", "sink", "shelf", "crate", "bench", "desk", "cabinet", "pew", "altar", "plant",
  "cot", "gurney", "wheelchair", "drip", "cart", "monitor", "chair", "screen", "locker", "hamper", "tank", "scanner", "couch", "lamp", "machine", "vending",
  "gurneyDown", "chairDown", "cartDown", "wheelchairDown", "dripDown",
  "terminal", "labBench", "bin", "cotLeft", "cotDown", "screenDown", "shelfDown", "cabinetDown", "tableDown", "benchDown", "lockerOpen", "plantDown", "binDown", "heap", "body", "pile", "engine", "foot", "toilet"];
// What each may become when it has been knocked over, emptied or left in a hurry.
const down = { gurney: ["gurneyDown"], chair: ["chairDown"], cart: ["cartDown"], wheelchair: ["wheelchairDown"], drip: ["dripDown"], monitor: ["dripDown"],
  cot: ["cotLeft", "cotLeft", "cotDown"], screen: ["screenDown"], shelf: ["shelfDown"], cabinet: ["cabinetDown"], table: ["tableDown"], bench: ["benchDown"],
  locker: ["lockerOpen"], plant: ["plantDown"], bin: ["binDown"], hamper: ["heap"] };

import { long } from "../src/floorPlan.ts";
import { cellMetres, cells } from "../src/worldScale.ts";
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
    r.sure("cot", r.against("cot", 1));
    r.loose(["chair", "heap"], 1);
  }],
  [/^(Bed|Child |Isolation \d)/, r => {
    const beds = r.sure("cot", r.bay("cot", 3, r.per(12), 2));
    for (const bed of beds) {
      r.divide(bed, beds);
      r.beside(bed, "cabinet", 1);
      r.beside(bed, r.pick(["drip", "monitor"]), -1);
      if (r.chance(.4)) r.ahead(bed, r.pick(["chair", "screen", "wheelchair", "table"]));
    }
    r.against("sink", 1);
    r.against("locker", 1);
    r.against("chair", 2, { glazed: true });
    r.against(["sofa", "bin", "plant"], 2);
    r.loose(["screen", "wheelchair", "hamper", "cart", "chair", "table", "drip"], r.per(13));
  }],
  [/^(Exam|Fast track|Test|Triage|Procedure|Plaster|Eye room|Dressings|Consulting|Injection)/, r => {
    for (const bed of r.sure("gurney", r.bay("gurney", 3, r.per(22), 2))) {
      r.beside(bed, "cart", 1);
      r.beside(bed, "monitor", -1);
      if (r.chance(.6)) r.near(bed, r.pick(["screen", "lamp", "drip"]), 1);
    }
    for (const desk of r.against("desk", 1)) r.ahead(desk, "chair");
    r.against("chair", 1, { glazed: true });
    r.against("sink", 1);
    r.against("bin", 1);
    r.against("cabinet", 2);
    r.loose(["drip", "screen", "chair", "cart", "hamper", "wheelchair"], r.per(12));
  }],
  [/^Resus/, r => {
    const stalls = r.stalls("gurney", 3);
    for (const bed of r.sure("gurney", stalls.length ? stalls : r.bay("gurney", 3, r.per(20)))) {
      r.beside(bed, "monitor", 1);
      r.beside(bed, "drip", -1);
      r.ahead(bed, r.pick(["cart", "lamp", "machine", "bin"]));
    }
    r.against("cart", r.per(65));
    r.against("machine", r.per(42));
    r.against("tank", r.per(42));
    r.against("cabinet", r.per(20));
    r.against("counter", r.per(32));
    r.against("sink", r.per(65));
    r.loose(["screen", "chair", "drip", "hamper", "gurney"], r.per(20));
  }],
  [/^(Theatre|Cath lab|Endoscopy|Angiography)/, r => {
    for (const table of r.sure("couch", r.middle("couch", 1))) {
      r.beside(table, "lamp", 1);
      r.beside(table, "machine", -1);
      for (const name of ["cart", "cart", "drip", "monitor", "lamp", "bin", "tank"]) r.near(table, name, 1);
    }
    r.against("monitor", r.per(72));
    r.against("cabinet", r.per(30));
    r.against("counter", r.per(30));
    r.against("tank", r.per(72));
    r.against("sink", r.per(72));
    r.against("bin", 1);
    r.loose(["cart", "drip", "machine", "monitor", "hamper", "chair", "gurney"], r.per(14));
  }],
  [/^(CT|MRI$|Nuclear)/, r => {
    for (const ring of r.middle("scanner", 1)) {
      const couch = r.ahead(ring, "couch");
      if (couch) for (const name of ["drip", "gurney", "machine"]) r.near(couch, name, 1);
    }
    r.against("cabinet", r.per(38));
    r.against("counter", r.per(38));
    r.against("terminal", r.per(75));
    r.against("chair", r.per(75));
    r.against("cart", 1);
    r.against("tank", 1);
    r.loose(["screen", "wheelchair", "chair", "drip", "gurney", "hamper"], r.per(11));
  }],
  [/^(X-ray|Fluoroscopy|Mammography|Ultrasound)/, r => {
    for (const table of r.sure("couch", r.middle("couch", 1))) {
      r.beside(table, "machine", 1);
      r.near(table, "lamp", 1);
    }
    r.against("terminal", r.per(50));
    r.against("screen", 1);
    r.against("cabinet", r.per(25));
    r.against("chair", r.per(50));
    for (const desk of r.against("desk", 1)) r.ahead(desk, "chair");
    r.loose(["wheelchair", "gurney", "cart", "screen", "chair", "drip"], r.per(16));
  }],
  // A bay for one, off the aisle of a ward.
  [/^(Pre-op|Recovery)/, r => {
    for (const bed of r.sure("gurney", r.bay("gurney", 3, 1))) {
      r.beside(bed, "monitor", 1);
      r.beside(bed, "drip", -1);
    }
    r.against("cabinet", 1);
    r.against("chair", 1);
    r.loose(["screen", "cart", "wheelchair", "hamper", "bin"], 1);
  }],
  [/^(Anaesthetic|Preparation|Scan preparation)/, r => {
    const [bed] = r.bay("gurney", 3, 1);
    if (bed) r.beside(bed, "machine", 1);
    r.against("tank", 1);
    r.against("cart", r.per(15));
    r.against("cabinet", r.per(12));
    r.against("counter", r.per(12));
    r.loose(["drip", "monitor", "bin", "chair"], 1);
  }],
  [/^(Scrub|Isolation lobby|Gowning)/, r => {
    r.against("sink", r.per(5));
    r.against("shelf", 1);
    r.against("hamper", 1);
    r.against("bin", 1);
  }],
  [/^Donor/, r => {
    for (const couch of r.bay("couch", 2, 3)) r.beside(couch, "machine", 1);
    r.against("fridge", 1);
    r.against("chair", 2);
    r.against("cabinet", 1);
    r.loose(["cart", "bin", "drip"], 1);
  }],
  // Places to sit out in the lobby, each within planters.
  [/^Lobby seating/, r => {
    r.ring(["plant", "bench", "plant"], .3);
    r.rows("bench", 2, 2, { run: 3, gap: 1, upset: .6 });
    r.loose(["wheelchair", "chair"], 1);
  }],
  [/^Café seating/, r => {
    r.ring(["plant", "plant", "counter"], .3);
    for (const table of r.middle("table", 4, { apart: 2 })) r.round(table, "chair", 2);
  }],
  [/(waiting|Lounge|lounge|Discharge|Day room|Sun room)/, r => {
    r.rows("bench", 2.5, 1, { run: 4, gap: 1, upset: .8 });
    r.against("vending", r.per(162));
    r.against("plant", r.per(108), { glazed: true });
    r.against("table", r.per(162), { glazed: true });
    r.against("bin", 1);
    r.loose(["wheelchair", "chair", "drip", "gurney"], r.per(28));
  }],
  // Seats round planters, and those there were no rooms left for.
  [/^Lobby/, r => {
    for (const plant of r.middle("plant", r.per(150), { apart: 4.5 })) r.round(plant, "bench", 4, true);
    for (const bed of r.middle("gurney", r.per(58), { apart: 3 })) if (r.chance(.6)) r.near(bed, r.pick(["drip", "chair", "monitor"]), 1);
    r.against("bench", r.per(75), { glazed: true });
    r.against("plant", r.per(175), { glazed: true });
    r.against("vending", r.per(350));
    r.against("bin", r.per(350));
    r.loose(["wheelchair", "chair", "body", "heap", "cart", "screen", "crate", "bin"], r.per(22));
  }],
  [/^Gallery/, r => {
    r.against("bench", r.per(42), { glazed: true });
    r.against("plant", r.per(62), { glazed: true });
    r.loose(["wheelchair", "chair", "heap"], 4);
  }],
  [/^(Nurse station|Fast-track desk|Desk)/, r => {
    r.ring(["counter", "counter", "terminal"]);
    r.middle("chair", r.per(30) + 1);
    r.middle("cabinet", r.per(45));
    r.middle("bin", 1);
  }],
  [/^Medical records/, r => {
    r.rows("shelf", 2, 1, { run: 5, gap: 1, upset: .8 });
    for (const desk of r.against("desk", r.per(82))) r.ahead(desk, "chair");
    r.against("cabinet", r.per(32));
    r.loose(["crate", "heap", "chair"], r.per(30));
  }],
  [/^(Registration|Imaging reception|Control$|Security|Reading room|Staff base|Admitting|Post room)/, r => {
    for (const desk of [...r.against("desk", r.per(30), { apart: 1.5 }), ...r.stalls("desk", 3)]) {
      r.ahead(desk, "chair");
      if (r.chance(.4)) r.beside(desk, r.pick(["cabinet", "shelf"]), 1);
    }
    r.against("cabinet", r.per(18));
    r.against("shelf", r.per(100));
    r.against("plant", 1, { glazed: true });
    r.against("bin", 1);
    r.loose(["chair", "crate", "chair"], r.per(30));
  }],
  [/^(Pharmacy|Medicines|Medicine store|Controlled drugs|Blood bank|Gift shop|Newsagent)/, r => {
    r.rows("shelf", 2.5, 1, { run: 5, gap: 1, holes: .08, upset: .8, double: r.area > 75 });
    r.against("counter", r.per(60));
    r.against("fridge", r.per(100));
    r.loose(["cart", "crate", "chair"], r.per(30));
  }],
  [/^Blood draw/, r => {
    for (const seat of r.against("chair", 1)) {
      r.beside(seat, "cart", 1);
      r.beside(seat, "counter", -1);
    }
    r.against("sink", 1);
    r.against("bin", 1);
    r.loose(["chair", "drip"], 1);
  }],
  [/(^(Laboratory$|Sterile processing|Work room|Specimen|Haematology|Microbiology|Chemistry|Histology|Virology|Cross-matching|Returns|Post-mortem)|(workshop|laboratory|preparation|work room)$)/, r => {
    // Benches, with something tall between every two lines of them.
    r.rows([["labBench", "labBench", "counter"], ["shelf", "shelf", "cabinet"]], 2.5, 1.5, { run: 5, gap: 1.5, holes: .08, upset: .6 });
    r.against(["counter", "cabinet", "labBench"], r.per(22), { glazed: true });
    r.against("fridge", r.per(225));
    r.against("sink", r.per(225));
    r.against("machine", r.per(150));
    r.against("bin", r.per(225));
    r.loose(["chair", "cart", "chair", "crate"], r.per(22));
  }],
  [/^(Soiled|Housekeeping|Laundry|Cleaning)/, r => {
    r.against("hamper", r.per(12));
    r.against("shelf", r.per(22));
    r.against("sink", 1);
    r.against("bin", r.per(32));
    r.loose(["cart", "crate", "heap"], 3);
  }],
  [/^(Equipment)/, r => {
    for (const name of ["gurney", "wheelchair", "drip", "monitor", "tank"]) r.against(name, r.per(30));
    r.against("machine", r.per(45));
    r.loose(["wheelchair", "drip", "lamp"], 2);
  }],
  // Kept cold.
  [/^(Cold|Blood cold)/, r => {
    r.against("fridge", r.per(6));
    r.against("shelf", r.per(10));
    r.loose(["crate", "crate", "cart"], r.per(15));
  }],
  [/^Body/, r => {
    r.against("locker", r.per(4));
    r.loose(["body"], 1);
  }],
  [/(^(Store|Suppl|Clean supply|Receiving|Engineering$|MRI plant|Plant receiving)| store$)/, r => {
    r.against("shelf", r.per(7));
    r.rows("shelf", 3, 1.5, { run: 5, gap: 1, holes: .12, upset: .8, double: r.area > 75 });
    r.against("crate", r.per(30));
    r.loose(["crate", "crate", "cart", "tank", "heap"], r.per(15));
  }],
  [/^(Kitchenette|Ward kitchen)/, r => {
    r.against("counter", 2);
    r.against("sink", 1);
    r.against("fridge", 1);
    for (const table of r.middle("table", 1)) r.round(table, "chair", 1);
    r.loose(["chair", "bin", "cart"], 1);
  }],
  [/^(Wash-up|Autoclaves|Instrument wash|Scope wash)/, r => {
    r.against("sink", r.per(14));
    r.against("machine", r.per(12));
    r.against("counter", r.per(9));
    r.against("shelf", r.per(20));
    r.against("bin", 1);
    r.loose(["cart", "hamper", "crate"], r.per(18));
  }],
  [/^Servery/, r => {
    r.rows("counter", 2, 1, { run: 6, gap: 1 });
    r.against("fridge", 2);
    r.against("shelf", 1);
    r.loose(["cart", "bin"], 2);
  }],
  [/^(Kitchen|Café kitchen|Food preparation)/, r => {
    r.against("stove", r.per(60));
    r.against("fridge", r.per(90));
    r.against("sink", r.per(118));
    r.against("counter", r.per(45));
    r.rows("counter", 3, 1.5, { run: 5, gap: 1 });
    r.against("shelf", r.per(70));
    r.loose(["cart", "crate", "bin", "chair", "table"], r.per(20));
  }],
  [/^(Dining|Café)/, r => {
    for (const table of r.middle("table", r.per(14), { apart: 3 })) r.round(table, "chair", 3);
    r.against("counter", r.per(95));
    r.against("vending", r.per(285));
    r.against("fridge", 1);
    r.against("bin", r.per(285));
    r.against("plant", r.per(190), { glazed: true });
  }],
  [/^(Chapel|Prayer)/, r => {
    r.front("altar");
    r.rows("pew", 1.5, 1.5, { run: 7, gap: 1, toward: true });
    r.loose(["heap", "body", "chair"], r.per(30));
    r.against("plant", r.per(78), { glazed: true });
  }],
  [/^Toilet/, r => {
    r.against("toilet", r.per(7));
    r.against("sink", r.per(12));
    r.against("bin", 1);
  }],
  [/^Showers/, r => {
    r.against("tub", r.per(9));
    r.against("sink", 1);
    r.against("bench", 1);
    r.loose(["heap", "hamper"], 1);
  }],
  [/^Changing/, r => {
    r.against("locker", r.per(5));
    r.against("bench", r.per(12));
    r.against("hamper", 1);
    r.loose(["heap", "chair"], 1);
  }],
  // Somewhere to be told something, or to wait for it.
  [/^(Interview|Relatives|Quiet)/, r => {
    r.against("sofa", r.per(9));
    r.against("chair", r.per(9), { glazed: true });
    r.against("table", 1);
    r.against("plant", 1, { glazed: true });
    r.loose(["chair", "heap"], 1);
  }],
  [/^(Seminar|Group)/, r => {
    for (const table of r.middle("table", r.per(12), { apart: 2 })) r.round(table, "chair", 3);
    r.against("cabinet", 1);
    r.against("chair", r.per(8), { glazed: true });
  }],
  [/^Play/, r => {
    for (const table of r.middle("table", 2, { apart: 2 })) r.round(table, "chair", 2);
    r.against("shelf", 2);
    r.against("bench", 2);
    r.loose(["crate", "chair", "heap"], 3);
  }],
  [/^Therapy/, r => {
    for (const couch of r.bay("couch", 3, 2)) r.beside(couch, "chair", 1);
    r.against("bench", 2);
    r.against("shelf", 1);
    r.loose(["wheelchair", "wheelchair", "chair"], 2);
  }],
  // A passage between rooms, with little left in it.
  [/^Passage/, r => {
    r.against("shelf", r.per(16), { apart: 3 });
    r.loose(["cart", "crate", "hamper"], r.per(16));
  }],
  [/( office|Office)$/, r => {
    for (const desk of r.against("desk", r.per(11), { apart: 2, glazed: true })) r.ahead(desk, "chair");
    r.against(["cabinet", "shelf"], r.per(9));
    r.against("plant", 1, { glazed: true });
    r.loose(["chair", "crate", "heap"], r.per(20));
  }],
  [/^Staff lockers/, r => {
    r.rows("locker", 2.5, 1.5, { run: 5, gap: 1.5, double: true });
    r.against("bench", r.per(38));
    r.against("sink", r.per(72));
    r.loose(["bench", "chair", "heap", "hamper"], r.per(18));
  }],
  [/^Staff/, r => {
    r.against("locker", r.per(12));
    r.against("bench", r.per(80));
    for (const table of r.middle("table", r.per(80), { apart: 2.5 })) r.round(table, "chair", 3);
    r.against("sofa", r.per(80));
    r.against("fridge", 1);
    r.against("sink", 1);
    r.against("counter", r.per(120));
    r.loose(["chair", "heap", "crate", "table"], r.per(25));
  }],
  [/^Morgue/, r => {
    r.against("locker", r.per(15));
    r.middle("gurney", r.per(42), { apart: 2 });
    r.middle("body", r.per(25), { apart: 2 });
    r.against("sink", r.per(85));
    r.against("cart", 1);
  }],
  [/^(Decontamination|Ambulance entry|Sally port)/, r => {
    r.against("gurney", r.per(32));
    r.against("wheelchair", r.per(50));
    r.against("tank", r.per(50));
    r.against("hamper", 1);
    r.against("bench", r.per(50));
    r.against("bin", r.per(50));
    r.loose(["body", "gurney", "screen", "drip", "heap"], r.per(10));
  }],
  [/^(Generator|Chillers|Boilers|Compressors|Pump room)/, r => {
    r.middle("engine", r.per(20), { apart: 1.5 });
    r.against("tank", r.per(60));
    r.against("locker", r.per(100));
    r.against("crate", r.per(75));
    r.against("shelf", r.per(100));
  }],
  [/^Fuel/, r => { r.rows("tank", 2, 1, { run: 3, gap: 1 }); }],
  [/^Breaker/, r => {
    r.against("locker", r.per(22));
    r.against("crate", r.per(45));
    r.loose(["crate", "chair", "tank"], r.per(22));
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
    // and the first metre and a half that a gun looks over.
    const clear = ([i, j, top, s, side], ahead) => {
      if (s !== storey) return;
      for (let n = -ahead; n < 2; n++) for (const m of [-1, 0, 1]) {
        const back = side > 0 ? -1 - n : n;
        keep(top ? i + m : i + back, top ? j + back : j + m);
      }
    };
    for (const gun of guns) clear(gun, cells(1.5));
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
      const area = cells.length * cellMetres ** 2;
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
      const vacant = (i, j) => has(i, j) && walk(i, j) && !kept[at(i, j)];
      // Whether a way round is left with all of these taken, in one order or the other.
      const spare = (spots, reach) => [spots, [...spots].reverse()].some(order => {
        const done = order.findIndex(([i, j]) => !safe(i, j, reach) || !taken.set(at(i, j)));
        for (const [i, j] of order) taken.delete(at(i, j));
        return done < 0;
      });
      const put = (i, j, name, turn, { upset = 1, reach = 3, sure = false } = {}) => {
        if (Array.isArray(name)) name = pick(name);
        const [x, z] = sides[(turn + 2) % 4], foot = long.has(name) && [i + x, j + z], spots = foot ? [[i, j], foot] : [[i, j]];
        if (count + spots.length > most && !sure || !spots.every(s => vacant(...s)) || foot && between(i, j, (turn + 2) % 4) || !spare(spots, reach)) return;
        let now = name, way = turn;
        if (down[name] && rand() < mess * upset) {
          now = pick(down[name]);
          // Beds, trolleys and lockers stay where they were. The rest has gone over any way round.
          if (!foot && now !== "lockerOpen") way = Math.floor(rand() * 4);
        }
        taken.set(at(i, j), [i, j, pieces.indexOf(now), way]);
        if (foot) taken.set(at(...foot), [...foot, pieces.indexOf("foot"), way]);
        count += spots.length;
        // What goes round it is placed as it was before.
        return { i, j, turn, foot };
      };
      const solid = e => e === wall || e === glass || e === port;
      // The cells with a wall behind them, and which side it is on.
      const edge = shuffled(cells.flatMap(([i, j]) => sides.flatMap((_, side) => solid(between(i, j, side)) ? [{ i, j, side, glazed: between(i, j, side) !== wall }] : [])));
      const inner = shuffled(cells.filter(([i, j]) => sides.every(([x, z], side) => !between(i, j, side) && has(i + x, j + z))));
      const far = (list, i, j, apart) => list.every(p => Math.max(Math.abs(p.i - i), Math.abs(p.j - j)) >= apart);
      // Distances in the kits are in metres.
      const whole = metres => Math.max(1, Math.round(metres / cellMetres));
      const several = (spots, name, count, apart, turnOf) => {
        const out = [];
        apart = whole(apart);
        for (const s of spots) {
          if (out.length >= count) break;
          if (!far(out, s.i, s.j, apart)) continue;
          const placed = put(s.i, s.j, name, turnOf(s));
          if (placed) out.push(placed);
        }
        return out;
      };
      return {
        area, pick,
        // One for every so many square metres of the room, and never none.
        per: n => Math.max(1, Math.round(area / n)),
        chance: share => rand() < share,
        // A line of beds with their heads to the longest walls that will take them, `every` metres apart.
        bay: (name, every, most, walls = 1) => {
          every = whole(every);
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
        // At least one of it, however small the room: out from a wall, along one, or anywhere.
        sure: (name, found) => {
          if (found.length) return found;
          for (const way of [0, 1, 3]) for (const { i, j, side } of edge) {
            const placed = put(i, j, name, (side + way) % 4, { sure: true });
            if (placed) return [placed];
          }
          for (const [i, j] of cells) for (const turn of [0, 1, 2, 3]) {
            const placed = put(i, j, name, turn, { sure: true });
            if (placed) return [placed];
          }
          return [];
        },
        // Backed onto a wall. Things keep off the windows unless told they may stand there.
        against: (name, count, { apart = 1, glazed = false } = {}) => several(edge.filter(e => glazed || !e.glazed), name, count, apart, s => s.side),
        // Out in the room, away from every wall.
        middle: (name, count, { apart = 2 } = {}) => several(inner.map(([i, j]) => ({ i, j })), name, count, apart, () => Math.floor(rand() * 4)),
        // Anywhere at all, any way round.
        loose: (names, count) => several(shuffled(cells).map(([i, j]) => ({ i, j })), names, count, 1, () => Math.floor(rand() * 4)).length,
        // To the left or right of something, or of its head, facing the same way.
        beside: ({ i, j, turn }, name, way) => {
          const [x, z] = sides[(turn + (way > 0 ? 1 : 3)) % 4];
          return put(i + x, j + z, name, turn);
        },
        // In front of something, or past the foot of it, turned to face it. A couch
        // for a scanner lies with its head to it.
        ahead: ({ i, j, turn, foot }, name) => {
          const [x, z] = sides[(turn + 2) % 4], [a, b] = foot || [i, j];
          return put(a + x, b + z, name, name === "couch" ? turn : (turn + 2) % 4);
        },
        // A screen as long as a bed on one side of something, with room between them to stand.
        // Given all the `others`, only where one of them is next on that side.
        divide: ({ i, j, turn }, others) => {
          const [x, z] = sides[(turn + 1) % 4], [a, b] = sides[(turn + 2) % 4];
          if (others && !others.some(o => [3, 4].some(n => o.i === i + x * n && o.j === j + z * n))) return;
          for (const n of [0, 1]) put(i + x * 2 + a * n, j + z * 2 + b * n, "screen", (turn + 1) % 4, { upset: .6 });
        },
        // Stalls down the middle of a large room: a line of screens, with things backed onto it
        // from both sides `every` metres apart, and a screen between each and the next.
        stalls(name, every) {
          const [i0, j0, i1, j1] = cells.reduce(([a, b, c, d], [i, j]) => [Math.min(a, i), Math.min(b, j), Math.max(c, i), Math.max(d, j)], [Infinity, Infinity, -Infinity, -Infinity]);
          const wide = i1 - i0 >= j1 - j0, [from, to, low, high] = wide ? [j0, j1, i0, i1] : [i0, i1, j0, j1], out = [];
          // A trolley on either side of the line, and a way past at each end of them.
          const across = long.has(name) ? 7 : 5, inset = whole(2);
          every = whole(every);
          const lines = Math.floor((to - from - 1) / across);
          for (let k = 0; k < lines; k++) {
            const line = Math.round(from + (to - from) * (k + 1) / (lines + 1));
            for (let n = low + inset; n <= high - inset; n += every) {
              for (const [step, turn] of [[-1, wide ? 2 : 1], [1, wide ? 0 : 3]]) {
                const placed = put(wide ? n : line + step, wide ? line + step : n, name, turn);
                if (!placed) continue;
                this.divide(placed);
                out.push(placed);
              }
              // A way through the line between every third and the next.
              for (const m of [-1, 0, 1]) if ((n - low - inset) / every % 3 < 2 || m < 1) put(wide ? n + m : line, wide ? line : n + m, "screen", wide ? 0 : 1, { upset: .4, reach: 5 });
            }
          }
          return out;
        },
        // Somewhere round something, `reach` metres from it.
        near: ({ i, j, foot }, name, reach) => {
          const spots = [], [a, b] = foot || [i, j], n = whole(reach);
          for (let y = Math.min(j, b) - n; y <= Math.max(j, b) + n; y++) for (let x = Math.min(i, a) - n; x <= Math.max(i, a) + n; x++)
            if (x === Math.min(i, a) - n || x === Math.max(i, a) + n || y === Math.min(j, b) - n || y === Math.max(j, b) + n) spots.push({ i: x, j: y });
          return several(shuffled(spots), name, 1, 1, () => Math.floor(rand() * 4))[0];
        },
        // On the sides of something, turned to face it, or with their backs to it.
        round: ({ i, j }, name, count, away) => {
          for (const side of shuffled([0, 1, 2, 3]).slice(0, count)) put(i + sides[side][0], j + sides[side][1], name, away ? (side + 2) % 4 : side);
        },
        // Something dragged across a passage from wall to wall, with a way left through it.
        block: (names, count, apart) => {
          const made = [], widest = whole(6), least = whole(2.5), way = whole(1);
          apart = whole(apart);
          for (const [i, j] of shuffled(cells)) {
            if (made.length >= count) break;
            if (!far(made, i, j, apart)) continue;
            for (const [x, z, low, high] of [[1, 0, 3, 1], [0, 1, 0, 2]]) {
              // Out to the wall each way.
              const span = [[i, j]];
              for (const [step, side] of [[-1, low], [1, high]]) {
                let [a, b] = [i, j];
                while (span.length <= widest + 1 && has(a, b) && !between(a, b, side)) span[step < 0 ? "unshift" : "push"]([a += x * step, b += z * step]);
              }
              if (span.length < least || span.length > widest || !span.every(([a, b]) => has(a, b) && walk(a, b) && !kept[at(a, b)])) continue;
              const gap = Math.floor(rand() * (span.length - way + 1));
              span.forEach(([a, b], n) => {
                if (n < gap || n >= gap + way) put(a, b, names, Math.floor(rand() * 4), { reach: widest });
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
        // Lines of it across the room, `every` metres apart, with a way `gap` wide after each
        // `run` of them. `holes` is the share that is missing, and `upset` how readily it goes over.
        // They face each other in pairs, or all `toward` the front.
        // `double` lines stand back to back. Given a list of lists, each line takes the next.
        // Where there is no room to keep `margin` metres off the walls, they stand closer.
        rows(name, every, margin, { run = 5, gap = .5, holes = 0, upset = 0, toward = false, double = false } = {}) {
          const [i0, j0, i1, j1] = cells.reduce(([a, b, c, d], [i, j]) => [Math.min(a, i), Math.min(b, j), Math.max(c, i), Math.max(d, j)], [Infinity, Infinity, -Infinity, -Infinity]);
          const wide = i1 - i0 >= j1 - j0, [from, to, low, high] = wide ? [j0, j1, i0, i1] : [i0, i1, j0, j1];
          const off = whole(margin), way = whole(gap);
          let count = 0;
          for (let line = from + off, k = 0; line <= to - off; line += whole(every), k++) for (let n = low + off; n <= high - off; n++) {
            if ((n - low - off) % (run + way) >= run || rand() < holes) continue;
            const back = k % 2 && !toward && !double, names = Array.isArray(name[0]) ? name[k % name.length] : name;
            if (put(wide ? n : line, wide ? line : n, names, wide ? back ? 0 : 2 : back ? 3 : 1, { upset })) count++;
            if (double && put(wide ? n : line + 1, wide ? line + 1 : n, names, wide ? 0 : 3, { upset })) count++;
          }
          return count || off < 2 ? count : this.rows(name, every, margin - cellMetres, { run, gap, holes, upset, toward, double });
        },
        // A counter round the edge of a place with no walls of its own, open in the middle of each side.
        // Where there is no room for that, a line of it.
        ring(name, upset = 1) {
          const [i0, j0, i1, j1] = cells.reduce(([a, b, c, d], [i, j]) => [Math.min(a, i), Math.min(b, j), Math.max(c, i), Math.max(d, j)], [Infinity, Infinity, -Infinity, -Infinity]);
          const inset = whole(1), a = i0 + inset, b = j0 + inset, c = i1 - inset, d = j1 - inset, gap = (n, low, high) => Math.abs(n - (low + high) / 2) < .75 / cellMetres;
          if (c - a < 2 || d - b < 2) return void this.rows(name, 2, .5);
          for (let i = a; i <= c; i++) if (!gap(i, a, c)) {
            put(i, b, name, 2, { upset });
            put(i, d, name, 0, { upset });
          }
          for (let j = b + 1; j < d; j++) if (!gap(j, b, d)) {
            put(a, j, name, 1, { upset });
            put(c, j, name, 3, { upset });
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
      if (cells.length < 2) return;
      // Some rooms were barely touched, and some were torn apart.
      const rand = random(seed + 7919 * storey + 104729 * n), torn = mess * [.3, 1, 1, 1.9][Math.floor(rand() * 4)], r = fit(cells, rand, Math.min(.9, torn));
      kits.find(([match]) => match.test(name))[1](r);
      r.loose(["heap", "heap", "body", "chair"], Math.round(r.area / 20 * torn * (.5 + rand())));
    });
    // The corridors: whatever was being wheeled along them when it all stopped.
    const corridor = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) if (kind[at(i, j)] === floor && !label[at(i, j)] && !used[at(i, j)]) corridor.push([i, j]);
    if (corridor.length) {
      const r = fit(corridor, random(seed + 15485863 * (storey + 1)), mess), count = Math.round(r.area / 30);
      // Where someone tried to hold them back.
      r.block(["pile", "pile", "cabinetDown", "tableDown", "benchDown", "gurneyDown", "crate", "cotDown"], mess && Math.ceil(r.area / 225), 12);
      for (const name of ["gurney", "gurney", "wheelchair", "cart", "hamper", "drip", "chair", "bin"]) r.against(name, Math.ceil(count / 8), { apart: 2 });
      r.loose(["gurney", "wheelchair", "cart", "chair", "drip", "screen", "heap", "body", "cot"], Math.round(count * mess * 4));
    }
    return [...taken.values()].flat();
  });
}
