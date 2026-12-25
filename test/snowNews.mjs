import test from "node:test";
import assert from "node:assert/strict";
import { applySnow, newSnow, seedRoof } from "../src/snow.ts";
import { hear, SnowTeller } from "../src/snowNews.ts";
import { network } from "./support/network.mjs";

const flat = (v) => JSON.parse(JSON.stringify(v));
const off = (a, b) => Math.max(...a.map((d, i) => {
  const at = (s, k) => s.grid ? s.grid.depth[k] : s.depth, n = (d.grid ?? b[i].grid)?.depth.length ?? 1;
  return Math.max(...Array.from({ length: n }, (_, k) => Math.abs(at(d, k) - at(b[i], k))));
}));

// Hold the world still, so that everyone shows the same moment.
function still(run, players) {
  for (const me of players) me.mirror.send({ do: "attend", to: "pause" });
  run(1);
}

test("browsers work out falling snow for themselves", () => {
  const { host, join, run, ship } = network(), ann = join("Ann"), bo = join("Bo");
  run(1);
  let bytes = 0;
  const { receive } = ann.mirror;
  ann.mirror.receive = function (tick) {
    bytes += JSON.stringify(tick.snow ?? "").length;
    receive.call(this, tick);
  };
  for (let i = 0; i < 4; i++) host.world.weather.queueSnow(0, 0);
  run(20);
  const { deposits } = ship.craft.snow;
  assert.ok(deposits.some((d) => d.depth > .1), "it snowed");
  assert.ok(bytes / 20 < 2000, bytes / 20 + " bytes a second");
  // Someone who joins now has it too.
  const cy = join("Cy");
  still(run, [ann, bo, cy]);
  for (const me of [ann, bo, cy]) assert.ok(off(deposits, me.voyage.craft.snow.deposits) < .01, String(off(deposits, me.voyage.craft.snow.deposits)));
});

test("footprints reach everyone, and a player's own agree in the end", () => {
  const { join, run, ship } = network(), { deposits } = ship.craft.snow, ann = join("Ann");
  const bo = join("Bo");
  run(1);
  // Lay it in front of everyone.
  for (const d of deposits) if (!d.mass) Object.assign(d, { mass: 20, depth: .2 });
  for (const x of [1, -1]) {
    ann.move.x = x;
    run(3);
  }
  ann.move.x = 0;
  run(2);
  still(run, [ann, bo]);
  for (const me of [ann, bo]) assert.ok(off(deposits, me.voyage.craft.snow.deposits) < .01, String(off(deposits, me.voyage.craft.snow.deposits)));
});

test("what a browser has stays exactly what the server thinks it has", () => {
  const real = newSnow();
  seedRoof(real);
  const teller = new SnowTeller(real), heard = flat(teller.told);
  const sample = { temperature: -2.5, irradiance: 120, ground: 1, slide: .4, panelSlide: .4, snowfall: 1.1, powder: false,
    density: 140, rain: 0, scour: .004, cross: -.7 };
  for (let i = 0; i < 40; i++) {
    const samples = [sample, { ...sample, snowfall: 0, temperature: 6 }];
    applySnow(real, samples);
    // Someone walks and digs.
    const g = real.find((d) => d.grid?.depth.length > 1000).grid;
    for (let k = i * 7; k < i * 7 + 30; k++) { g.depth[k] *= .8; g.mass[k] *= .85; }
    const news = flat(teller.tell(real, [samples]));
    hear(heard, news);
    assert.deepEqual(heard, flat(teller.told));
    assert.ok(off(real, heard) < .005);
  }
});
