import { Host } from "../../server/host.ts";
import { enemyKinds, everyEnemy } from "../../src/enemySettings.ts";
import { highwayTileLength } from "../../src/exterior.ts";
import { terrain } from "../../src/highway.ts";
import { Mirror } from "../../src/mirror.ts";
import { Navigator } from "../../src/navigator.ts";
import { Obstacles } from "../../src/obstacles.ts";
import { protocolVersion } from "../../src/protocol.ts";
import { homeship, Structure, Walker } from "../../src/ship.ts";
import { Vehicle } from "../../src/vehicle.ts";
import { World } from "../../src/world.ts";

export const tick = 1 / 60;
const key = "correct horse";
export const developerKey = "battery staple";

// A server and some browsers, with messages that take a while each way. They are on
// the endless highway, unless given a map: then load `server/map.ts` or the like first.
// `herds` is how many zombies may walk as herds, as on a real server.
export function network(delay = 4, map, herds = 0) {
  const host = new Host({ key, developerKey, herds }, undefined, map), browsers = [];
  // These begin with every kind of enemy, but none until someone asks.
  const { outdoors } = host.world.voyages[0], every = everyEnemy();
  for (const kind of enemyKinds) Object.assign(outdoors.settings[kind], every[kind]);
  outdoors.enable(false);
  outdoors.horde.voices.length = 0;
  let now = 0, random = 7;
  const jitter = () => (random = random * 16807 % 2147483647) % 3;
  function join(name, token) {
    const me = { rebuilt: 0, events: [], up: [], down: [], sent: 0 };
    const post = (list, text) => list.push({ at: Math.max(list.at(-1)?.at ?? 0, now + delay + jitter()), text });
    const link = host.connect({ send: (text) => {
      const m = JSON.parse(text);
      // Whether the server lets this one use the consoles.
      if (m.t === "developer") return void (me.developer = m);
      if (m.t !== "welcome") return post(me.down, text);
      me.token = m.token;
      me.map = m.map;
      if (me.mirror) return me.mirror.welcome(m.state);
      const world = me.world = new World(), obstacles = map?.obstacles ?? new Obstacles(highwayTileLength);
      if (!map) terrain([], [], obstacles);
      const voyage = me.voyage = world.launch(new Vehicle(new Structure(homeship())), { mapped: !!map, obstacles, land: map?.land }, m.state.vehicles[0].id);
      const player = me.player = world.join(name, m.you), rider = voyage.board(player, new Walker(voyage.berth, voyage.craft));
      me.walker = rider.walker;
      const arms = voyage.arsenal.arms(rider), navigator = new Navigator(voyage.journey, !!map);
      const body = () => ({ player, walker: rider.walker, arms, journey: voyage.journey, ship: voyage, navigator, world,
        company: voyage.household.company, yard: { aboard: voyage.aboard, rebuild() {} } });
      me.mirror = new Mirror({ world, voyage, rider, body, rebuilt: () => { me.rebuilt++; }, link: { send: (text) => { me.sent++; post(me.up, text); } } }, m.state);
    }, close() {} });
    Object.assign(me, { link, move: { x: 0, z: 0, held: false, run: false, effort: 1, dig: false } });
    link.receive(JSON.stringify({ t: "hello", version: protocolVersion, key, name, token }));
    browsers.push(me);
    return me;
  }
  function run(seconds, each = () => {}) {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      now++;
      for (const { up, link } of browsers) while (up[0]?.at <= now) link.receive(up.shift().text);
      host.tick(tick);
      if (now % 3 === 0) host.broadcast();
      for (const me of browsers) {
        while (me.down[0]?.at <= now) me.mirror.receive(JSON.parse(me.down.shift().text));
        if (me.asleep) continue;
        me.mirror.send({ do: "move", ...me.move });
        me.events.push(...me.mirror.step(tick));
      }
      each();
    }
  }
  const real = (me) => host.world.voyages[0].riders.find((r) => r.player.id === me.player.id)?.walker;
  return { host, join, run, real, ship: host.world.voyages[0] };
}
export const gap = (a, b) => a.deck === b.deck ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
