import { chance } from "./chance.ts";
import { factoryBody, tile, fitsFloor, interiorStairs, type Structure, type Position } from "./ship.ts";
import { directions } from "./staircase.ts";
import type { CabDoors } from "./doors.ts";
import { nearbyTarget, type Point } from "./roaming.ts";
import { frontStairs, ladderFoot, ladderTop, midpoint, roadHeight, wheelStops } from "./exterior.ts";
import { elevation } from "./model.ts";
import { gatherPoint, span, type Breach } from "./pile.ts";

export function approach(x: number, z: number, heading = Math.atan2(-x, -z)) {
  return {
    x,
    z,
    heading,
    turnIn: 8,
    delay: 0,
    neighbors: 0,
    alignX: 0,
    alignZ: 0,
    centerX: 0,
    centerZ: 0,
    repelX: 0,
    repelZ: 0,
    driftX: 0,
    driftZ: 0,
    headingX: 0,
    headingZ: 0,
    atFoot: false,
    y: roadHeight,
    yaw: heading,
    attacking: false,
    tried: false,
    climbing: false,
    aboard: false,
    waypoint: ladderTop,
  };
}
type Agent = ReturnType<typeof approach> & { storey?: number; skitter?: boolean; gather?: Breach; deck?: number; togo?: number; side?: number; held?: number; coasting?: boolean; prowl?: { to: Position; time: number } };
const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(max, x));

function walk(a: Agent, x: number, z: number, step: number) {
  const dx = x - a.x,
    dz = z - a.z,
    d = Math.hypot(dx, dz);
  if (d > 0) {
    a.yaw = Math.atan2(dx, dz);
    a.x += dx * Math.min(step / d, 1);
    a.z += dz * Math.min(step / d, 1);
  }
  return d <= step;
}

type Hop = { to: Position; steps: number };
// Share one reverse breadth-first search across all boarders. Cell centers
// alone miss bulkheads, so test the crossing between centers as well.
function deckRoutes(structure: Structure, overhead = false) {
  let { plan } = structure;
  const edges = new Map<Position, Position[]>();
  const searches = new Map<Position, Map<Position, Hop>>();
  const goals = new Map<string, Position | undefined>();
  function rebuild() {
    ({ plan } = structure);
    edges.clear();
    searches.clear();
    goals.clear();
    const cockpit = structure.definition.doors.find(d=>d.name==="Cockpit")!;
    const grille = structure.definition.doors.find(d=>d.name==="Engineering");
    const start = overhead ? {deck:cockpit.deck, x:cockpit.x, z:Math.ceil(cockpit.z)} : ladderTop;
    const key = (p: Position) => p.deck + "," + p.x + "," + p.z;
    const cells = new Map([[key(start), start]]);
    // Engineering has a separate ceiling reached through the grille.
    const service = grille && {deck:grille.deck,x:grille.x,z:Math.ceil(grille.z)};
    if (overhead && service) cells.set(key(service),service);
    for (const cell of cells.values()) {
      const neighbors: Position[] = [];
      edges.set(cell, neighbors);
      function connect(p: Position) {
        const dest = cells.get(key(p)) ?? p;
        cells.set(key(p), dest);
        neighbors.push(dest);
      }
      const {deck} = cell;
      for (const dir of Object.values(directions)) {
        const x = cell.x + dir.x, z = cell.z + dir.z;
        const dest = {deck,x,z};
        if (overhead) {
          // Furniture and crops leave room overhead. Shafts interrupt the
          // slab above the lower landing, and the greenhouse has its own roof.
          const type = tile(deck,x,z,plan);
          if (type==="void" || type==="wall" || type==="walk" || type==="patio") continue;
          if (deck===service?.deck && (z<service.z || type==="engine")) continue;
          if (deck===0 && (type==="cab") !== (tile(deck,cell.x,cell.z,plan)==="cab") &&
              (x!==cockpit.x || (z+cell.z)/2!==cockpit.z)) continue;
          if (deck===0 || deck===1) {
            const above = tile(deck+1,x,z,plan);
            if (above==="stairs" || (above==="void" && type!=="cab")) continue;
          }
        } else if (!fitsFloor(dest,plan) ||
          !fitsFloor({deck,x:x-dir.x/2,z:z-dir.z/2},plan)) continue;
        connect(dest);
      }
      // The upper front stairs lead down to Engineering and the motor catwalk.
      if (!overhead) for (const { start, end } of frontStairs.flights) {
        if (start.deck < -1) continue;
        if (key(cell)===key(start)) connect(end);
        if (key(cell)===key(end)) connect(start);
      }
      // The wheel stairs join each side catwalk to the gangway above it.
      const side = Math.sign(cell.x);
      if (!overhead && side && factoryBody(plan) && wheelStops.includes(cell.z)) {
        if (deck === 0 && cell.x === side * 5) connect({ deck: -1, x: side * 7, z: cell.z });
        if (deck === -1 && cell.x === side * 7) connect({ deck: 0, x: side * 5, z: cell.z });
      }
      if (overhead) for (const stairs of interiorStairs(plan)) {
        const bottom = stairs.landings[0], top = stairs.landings.at(-1)!;
        if (key(cell)===key(bottom)) connect(top);
        if (key(cell)===key(top)) connect(bottom);
      }
    }
  }
  // Boarders can chase different people, so keep one search per goal cell.
  function search(goal: Position) {
    const old = searches.get(goal);
    if (old) return old;
    const found = new Map<Position, Hop>([[goal, { to: goal, steps: 0 }]]);
    for (const [from, { steps }] of found)
      for (const neighbor of edges.get(from)!)
        if (!found.has(neighbor)) found.set(neighbor, { to: from, steps: steps + 1 });
    searches.set(goal, found);
    return found;
  }
  function goalFor(cell: Position, target?: Point & {deck?:number}) {
    if (!edges.size || plan !== structure.plan) rebuild();
    const x = Math.round(target?.x ?? 0), z = Math.round(target?.z ?? -7);
    const deck = target?.deck ?? (overhead ? cell.deck : 0);
    const id = deck + "," + x + "," + z;
    let goal = goals.get(id);
    if (!goals.has(id)) {
      // Stays undefined between decks, where there is nowhere to stand.
      let best = Infinity;
      for (const option of edges.keys()) {
        if (option.deck!==deck) continue;
        const d = Math.hypot(x - option.x, z - option.z);
        if (d < best) {
          best = d;
          goal = option;
        }
      }
      goals.set(id, goal);
    }
    return { goal, exact: !!goal && goal.x===x && goal.z===z };
  }
  function hop(cell: Position, goal: Position) {
    const found = search(goal);
    // A layout edit replaces cell objects.
    if (!found.has(cell))
      for (const option of edges.keys())
        if (option.deck===cell.deck && option.x === cell.x && option.z === cell.z) return found.get(option);
    return found.get(cell);
  }
  function route(cell: Position, target?: Point & {deck?:number}, anchor = false) {
    const { goal } = goalFor(cell, target);
    return anchor || !goal ? goal : hop(cell, goal)?.to;
  }
  // Steps to someone standing on this floor graph, or Infinity if they are off it.
  function steps(cell: Position, target: Position) {
    const { goal, exact } = goalFor(cell, target);
    return goal && exact ? hop(cell, goal)?.steps ?? Infinity : Infinity;
  }
  // How many cells are left to the best place to stand for this target.
  function togo(cell: Position, target?: Point & {deck?:number}) {
    const { goal } = goalFor(cell, target);
    return goal ? hop(cell, goal)?.steps ?? 0 : 0;
  }
  // Somewhere on this deck to wander off to.
  function anywhere(cell: Position, range: number) {
    if (!edges.size || plan !== structure.plan) rebuild();
    const options = [...edges.keys()].filter((p) => p.deck === cell.deck && Math.hypot(p.x - cell.x, p.z - cell.z) < range && hop(cell, p));
    return options[Math.floor(chance() * options.length)];
  }
  return Object.assign(route, { steps, togo, anywhere });
}

// Local steering in truck coordinates. Resolve close neighbors once per pair.
export function navigation(structure: Structure) {
  const cells = new Map<number, Agent[]>();
  const route = deckRoutes(structure);
  const boarders: Agent[] = [];
  let climber: Agent | undefined;
  const hoisting = new Map<Breach, Agent>();
  // Accumulate both sides of each pair before anyone moves.
  function begin(crowd: (Agent & { flight?: unknown })[]) {
    cells.clear();
    boarders.length = 0;
    const radius = 4;
    for (const a of crowd) {
      a.neighbors =
        a.alignX =
        a.alignZ =
        a.centerX =
        a.centerZ =
        a.repelX =
        a.repelZ =
          0;
      if (a.delay || a.climbing || a.flight) continue;
      if (a.aboard) {
        if (!a.skitter) boarders.push(a);
        continue;
      }
      a.headingX = Math.sin(a.yaw);
      a.headingZ = Math.cos(a.yaw);
      const key = Math.floor(a.x / radius) + 256 * Math.floor(a.z / radius);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const near = cells.get(key + i + 256 * j);
          if (!near) continue;
          for (const b of near) {
            if (a.coasting && b.coasting) continue;
            // Those on different floors of a building do not crowd one another.
            if ((a.storey ?? 0) !== (b.storey ?? 0)) continue;
            const dx = a.x - b.x,
              dz = a.z - b.z,
              d2 = dx * dx + dz * dz;
            if (d2 >= radius * radius) continue;
            a.neighbors++;
            b.neighbors++;
            a.centerX -= dx;
            a.centerZ -= dz;
            b.centerX += dx;
            b.centerZ += dz;
            a.alignX += b.headingX;
            a.alignZ += b.headingZ;
            b.alignX += a.headingX;
            b.alignZ += a.headingZ;
            if (d2 < 1.21) {
              const d = Math.sqrt(d2);
              const push = (1.1 - d) * 4 + Math.max(0, 0.84 - d) * 18;
              const px = d ? (dx * push) / d : push,
                pz = d ? (dz * push) / d : 0;
              a.repelX += px;
              a.repelZ += pz;
              b.repelX -= px;
              b.repelZ -= pz;
            }
          }
        }
      const group = cells.get(key);
      if (group) group.push(a);
      else cells.set(key, [a]);
    }
  }
  function release(a: Agent) {
    if (climber === a) climber = undefined;
    for (const [at, b] of hoisting) if (a === b) hoisting.delete(at);
    a.climbing = false;
    a.atFoot = false;
  }
  const landed = () => boarders.some(
    (b) => Math.hypot(b.x - ladderTop.x, b.z - ladderTop.z) < 0.85,
  );
  // One at a time, whether they walk up the steps or come over the rail.
  function claim(a: Agent, at: Breach) {
    if (at.stairs) {
      if (climber || landed()) return false;
      climber = a;
    } else {
      if (hoisting.has(at) || boarders.some((b) => b.deck === at.landing.deck &&
        Math.hypot(b.x - at.landing.x, b.z - at.landing.z) < 0.85)) return false;
      hoisting.set(at, a);
    }
    a.climbing = true;
    a.atFoot = false;
    return true;
  }
  // Over the rail. The upper flight still lies ahead of anyone on the front landing.
  function land(a: Agent, at: Breach) {
    const { x, z, deck } = at.landing;
    Object.assign(a, { x, z, y: elevation(deck) });
    if (at.stairs) {
      a.atFoot = true;
      return;
    }
    release(a);
    Object.assign(a, { aboard: true, deck, waypoint: at.landing });
    rejoin(a);
  }
  // Both the upper front stairs and the wheel stairs run two units sideways from the lower level.
  const rung = (a: Agent) => Math.abs(a.x) > 4.9 ? 7 - Math.abs(a.x) : a.x;
  // Partway along either, between the landings.
  const onStairs = (a: Agent) => a.aboard && !a.skitter && a.waypoint.z === a.z &&
    (a.z === ladderTop.z || (wheelStops.includes(a.z) && Math.abs(a.x) > 4.9)) &&
    rung(a) > 0 && rung(a) < 2;
  // Pick up the floor graph again after moving freely across a deck.
  function rejoin(a: Agent) {
    a.waypoint = route(a.waypoint, a, true) ?? a.waypoint;
  }
  // Only a parked truck is solid. Moving tires resolve individual impacts.
  // Anything already inside an obstacle may move out of it.
  function enters(a: Agent, x: number, z: number, scroll: number, lowered: boolean, obstructed?: (x: number, z: number) => boolean) {
    const front = lowered && Math.abs(x) < 2.7 ? -11.9 : -10.6;
    const inTruck = (x: number, z: number) => Math.abs(x) < 6 && z > front && z < 8;
    const entering = (test: (x: number, z: number) => boolean) => test(x, z) && !test(a.x, a.z);
    return (!scroll && entering(inTruck)) || (!!obstructed && entering(obstructed));
  }
  // Slide by an outside force, one axis at a time, stopping at whatever is solid.
  function shove(a: Agent, dx: number, dz: number, deck: number, scroll: number, lowered: boolean,
    doors?: CabDoors, obstructed?: (x: number, z: number) => boolean) {
    // On top of furniture there is no floor to slide along.
    if (a.aboard && !fitsFloor({ deck, x: a.x, z: a.z }, structure.plan)) return;
    for (const [x, z] of [[dx, 0], [0, dz]]) {
      const to = { deck, x: a.x + x, z: a.z + z };
      if (a.aboard
        ? !fitsFloor(to, structure.plan) || (doors?.blocks(to.x, to.z, 0.2, deck) && !doors.blocks(a.x, a.z, 0.2, deck))
        : enters(a, to.x, to.z, scroll, lowered, obstructed)) continue;
      a.x = to.x;
      a.z = to.z;
    }
  }
  // Run in a straight line. Returns true once something is in the way.
  function charge(
    a: Agent,
    heading: number,
    step: number,
    scroll: number,
    lowered: boolean,
    dt: number,
    doors?: CabDoors,
    obstructed?: (x: number, z: number) => boolean,
  ) {
    a.attacking = false;
    release(a);
    const dx = Math.sin(heading), dz = Math.cos(heading);
    const turn = heading - a.yaw;
    a.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-14 * dt));
    if (a.aboard) {
      const deck = a.deck ?? 0;
      doors?.sense({ deck, x: a.x, z: a.z }, dx, dz);
      const x = a.x + dx * step, z = a.z + dz * step;
      if (!fitsFloor({ deck, x, z }, structure.plan) || doors?.blocks(x, z, 0.2, deck)) {
        return true;
      }
      a.x = x;
      a.z = z;
      return false;
    }
    a.z += scroll;
    a.y = Math.max(roadHeight, a.y - 0.15);
    // Edge apart from the crowd without losing speed.
    const aside = clamp(a.repelX * dz - a.repelZ * dx, -0.35, 0.35);
    const x = a.x + (dx + aside * dz) * step, z = a.z + (dz - aside * dx) * step;
    if (enters(a, x, z, scroll, lowered, obstructed)) {
      a.driftX = a.driftZ = 0;
      a.heading = heading + Math.PI + chance() - 0.5;
      a.turnIn = 8;
      return true;
    }
    a.x = x;
    a.z = z;
    a.driftX = dx;
    a.driftZ = dz;
    a.heading = heading;
    a.turnIn = 8;
    return false;
  }
  // Whether someone could walk straight there. Doors open, so only walls and furniture count.
  function straight(a: Point, b: Point, deck: number) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2);
    for (let i = 1; i <= n; i++)
      if (!fitsFloor({ deck, x: a.x + (b.x - a.x) * i / n, z: a.z + (b.z - a.z) * i / n }, structure.plan)) return false;
    return true;
  }
  // Walk the decks as a loose crowd. Everyone makes way for whoever has less far to
  // go, and never the other way round, so no two can stand waiting for each other.
  function roam(a: Agent, step: number, dt: number, prey?: Point & { deck?: number }, doors?: CabDoors) {
    const deck = a.deck ?? 0, level = (prey?.deck ?? 0) === deck;
    let cell = route(a.waypoint, a, true) ?? a.waypoint;
    if (cell !== a.waypoint && !straight(a, cell, deck) && a.waypoint.deck === deck && straight(a, a.waypoint, deck)) cell = a.waypoint;
    a.waypoint = cell;
    const lost = !prey, quarry = prey;
    let near = prey && level ? Math.hypot(prey.x - a.x, prey.z - a.z) : Infinity;
    const shut = near < 4 && !!doors?.blocksSkitter(a, prey!, 0.2, deck);
    const seen = near < 4 && !shut && straight(a, prey!, deck);
    // Those with no way forward, held up by a locked door or with nobody to go after, prowl about.
    if (a.prowl && (seen || (a.prowl.time -= dt) <= 0 || cell === a.prowl.to)) a.prowl = undefined;
    if (a.prowl) {
      prey = a.prowl.to;
      near = Infinity;
    }
    let aim: Point = cell, last = false;
    if (prey && seen) {
      aim = prey;
      last = true;
    } else {
      // Head for the furthest cell of the route in plain view.
      let at: Position = cell;
      for (let i = 0; i < 4; i++) {
        const next = route(at, prey);
        if (!next || next === at) {
          last = true;
          break;
        }
        if (next.deck !== deck || Math.abs(next.x - at.x) + Math.abs(next.z - at.z) > 1) {
          // The stairs begin exactly here.
          if (at === cell && Math.hypot(cell.x - a.x, cell.z - a.z) <= step) {
            a.x = cell.x;
            a.z = cell.z;
            a.waypoint = next;
            a.driftX = a.driftZ = 0;
            return;
          }
          break;
        }
        if (!straight(a, next, deck)) break;
        aim = at = next;
      }
    }
    let dx = aim.x - a.x, dz = aim.z - a.z;
    const left = Math.hypot(dx, dz);
    if (left) {
      dx /= left;
      dz /= left;
    }
    a.togo = route.togo(cell, prey) + left / 100;
    doors?.sense({ deck, x: a.x, z: a.z }, dx, dz);
    const reached = near < 0.85 && !shut && (aim === prey || !left || (prey!.x - a.x) * dx + (prey!.z - a.z) * dz > 0);
    // With nobody in reach it claws at the closest it can get.
    if (reached || (last && aim !== prey && left < 0.9 && !a.prowl && (lost || (quarry!.deck ?? 0) === deck))) a.attacking = true;
    // Head on into someone, go round them.
    let px = 0, pz = 0, queued = false;
    const circling = aim === prey && near < 2.5 && !a.attacking;
    const mine = boarders.indexOf(a);
    for (let i = 0; i < boarders.length; i++) {
      const b = boarders[i];
      if (b === a || (b.deck ?? 0) !== deck) continue;
      const theirs = b.togo ?? 0;
      if (theirs > a.togo || (theirs === a.togo && i > mine)) continue;
      const ox = a.x - b.x, oz = a.z - b.z, d = Math.hypot(ox, oz);
      if (d >= 0.8) continue;
      const push = (0.8 - d) * 6, nx = d ? ox / d : Math.sin(i), nz = d ? oz / d : Math.cos(i);
      px += nx * push;
      pz += nz * push;
      const ahead = -(nx * dx + nz * dz);
      if (ahead > 0.5 && circling) queued = true;
      else if (ahead > 0.5 && !a.attacking) {
        const cross = nx * dz - nz * dx;
        const side = Math.abs(cross) > 0.05 ? Math.sign(cross) : i % 2 ? 1 : -1;
        px += side * dz * 0.8 * ahead;
        pz -= side * dx * 0.8 * ahead;
      }
    }
    const go = a.attacking ? 0 : Math.min(1, left / step);
    if (queued) {
      // Someone has this side. Work round to another, turning back where there is no room.
      a.side ||= mine % 2 ? 1 : -1;
      px += a.side * dz;
      pz -= a.side * dx;
    }
    const vx = dx * go + px, vz = dz * go + pz, force = Math.hypot(vx, vz);
    const scale = force < 0.1 ? 0 : Math.min(1, force) / force, response = 1 - Math.exp(-14 * dt);
    a.driftX += (vx * scale - a.driftX) * response;
    a.driftZ += (vz * scale - a.driftZ) * response;
    const fits = fitsFloor({ deck, x: a.x, z: a.z }, structure.plan), wedged = doors?.blocks(a.x, a.z, 0.2, deck);
    const free = (x: number, z: number) =>
      (!fits || fitsFloor({ deck, x, z }, structure.plan)) && (wedged || !doors?.blocks(x, z, 0.2, deck));
    const x = a.x + a.driftX * step, z = a.z + a.driftZ * step;
    const fromX = a.x, fromZ = a.z;
    if (free(x, a.z)) a.x = x;
    if (free(a.x, z)) a.z = z;
    if (queued && Math.hypot(a.x - fromX, a.z - fromZ) < 0.3 * step) {
      a.held = (a.held ?? 0) + dt;
      if (a.held > 0.8) {
        a.side = -a.side!;
        a.held = 0;
      }
    } else if (!seen && !a.prowl && !a.attacking && Math.hypot(a.x - fromX, a.z - fromZ) < 0.3 * step) {
      a.held = (a.held ?? 0) + dt;
      const to = a.held > 1 ? route.anywhere(cell, 6) : undefined;
      if (to) {
        a.prowl = { to, time: 4 + 5 * chance() };
        a.held = 0;
      }
    } else a.held = 0;
    const facing = reached ? Math.atan2(prey!.x - a.x, prey!.z - a.z)
      : !a.attacking && Math.hypot(a.driftX, a.driftZ) > 0.4 ? Math.atan2(a.driftX, a.driftZ) : left > 0.05 ? Math.atan2(dx, dz) : a.yaw;
    const turn = facing - a.yaw;
    a.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-12 * dt));
  }
  function advance(
    a: Agent,
    step: number,
    scroll: number,
    lowered: boolean,
    crawling: boolean,
    dt = 1 / 60,
    player?: Point,
    range?: number,
    deckPlayer?: Point & { deck?: number },
    doors?: CabDoors,
  ) {
    if (a.aboard) {
      a.attacking = false;
      const deck = a.deck ?? 0, level = (deckPlayer?.deck ?? 0) === deck;
      // Stairs are walked in single file.
      if (!a.skitter && a.waypoint.deck === deck && !onStairs(a)) return roam(a, step, dt, deckPlayer, doors);
      a.togo = route.togo(a.waypoint, deckPlayer) + 0.5;
      doors?.sense(
        { deck, x: a.x, z: a.z },
        a.waypoint.x - a.x,
        a.waypoint.z - a.z,
        a.skitter,
      );
      if (a.x === a.waypoint.x && a.z === a.waypoint.z) {
        const dest = route(a.waypoint, deckPlayer);
        if (!dest || (dest.x === a.x && dest.z === a.z)) {
          a.attacking = !a.skitter ? !deckPlayer || level : (!!deckPlayer && !doors?.blocksSkitter(a,deckPlayer,0.2));
          return;
        }
        a.waypoint = dest;
      }
      const dx = a.waypoint.x - a.x,
        dz = a.waypoint.z - a.z;
      if (
        boarders.some(
          (b) =>
            b !== a && (b.deck ?? 0) === deck && (a.skitter || (b.togo ?? 0) < a.togo!) &&
            Math.hypot(b.x - a.x, b.z - a.z) < 0.8 &&
            (b.waypoint.x - b.x) * dx + (b.waypoint.z - b.z) * dz >= 0 &&
            (b.x - a.x) * dx + (b.z - a.z) * dz > 0,
        )
      )
        return;
      if (
        deckPlayer && level && !onStairs(a) &&
        (!a.skitter || !doors?.blocksSkitter(a,deckPlayer,0.2)) &&
        Math.hypot(deckPlayer.x - a.x, deckPlayer.z - a.z) < 0.85 &&
        (deckPlayer.x - a.x) * dx + (deckPlayer.z - a.z) * dz > 0
      ) {
        a.yaw = Math.atan2(deckPlayer.x - a.x, deckPlayer.z - a.z);
        a.attacking = true;
        return;
      }
      const x = a.x + Math.sign(dx) * step, z = a.z + Math.sign(dz) * step;
      const blocked = a.skitter ? doors?.blocksSkitter(a,{x,z},0.2) : doors?.blocks(x,z,0.2,deck);
      if (!blocked)
        walk(a, a.waypoint.x, a.waypoint.z, step);
      if (!a.skitter && a.deck !== undefined && (a.waypoint.deck !== deck || onStairs(a))) {
        const t = clamp(rung(a) - 0.5, 0, 1);
        a.y = elevation(midpoint.deck) * (1 - t);
        a.deck = t < 0.5 ? midpoint.deck : ladderTop.deck;
      }
      return;
    }
    const target = nearbyTarget(a.x, a.z + scroll, player, range);
    const roaming = !target;
    if (roaming) {
      a.turnIn -= dt;
      if (a.turnIn <= 0) {
        a.heading += (chance() - 0.5) * 1.6;
        a.turnIn = 6 + chance() * 12;
      }
    }
    const striking = a.attacking;
    a.attacking = false;
    // Raising the steps only shakes off whoever is on the lower flight.
    const above = a.atFoot && a.x >= midpoint.x;
    if (a.climbing && ((!lowered && !above) || crawling || roaming)) {
      release(a);
      a.z = ladderFoot.z - 1;
    }
    if (!a.climbing) {
      a.z += scroll;
      a.y = Math.max(roadHeight, a.y - 0.15);
      const close = Math.hypot(a.x - ladderFoot.x, a.z - ladderFoot.z) < 1.65;
      if (!close) a.tried = false;
      if (
        !roaming &&
        close &&
        lowered &&
        !crawling &&
        !a.tried &&
        !climber &&
        !landed()
      ) {
        a.tried = true;
        if (chance() < 0.35) {
          climber = a;
          a.climbing = true;
        }
      }
    }
    if (a.climbing) {
      if (!a.atFoot) {
        a.atFoot = walk(a, ladderFoot.x, ladderFoot.z, step);
      } else {
        a.x = Math.min(ladderTop.x, a.x + step * 0.55);
        a.yaw = Math.PI / 2;
        const start = a.x < midpoint.x ? ladderFoot : midpoint;
        const end = start === ladderFoot ? midpoint : ladderTop;
        const t = clamp(a.x - start.x - 0.5, 0, 1);
        a.y = elevation(start.deck) * (1 - t) + elevation(end.deck) * t;
        if (a.x === ladderTop.x) {
          release(a);
          a.aboard = true;
          a.yaw = 0;
        }
      }
      return;
    }
    // Only the parked truck blocks approach. Moving tires resolve individual impacts.
    // Those heaping up at a side catwalk stay clear of its edge.
    const outside = a.gather?.inward.x && !scroll && Math.abs(a.x) > 7.6 && Math.abs(a.z) < 8;
    const side = outside ? 7.95 : 6,
      rear = 8,
      front = (lowered || a.gather?.stairs) && Math.abs(a.x) < 2.7 ? -11.9 : -10.6;
    const gathering = a.gather && !scroll && !!target && target !== player;
    const aim = gathering ? gatherPoint(a) : target;
    let goalX = (aim?.x ?? 0) - a.x;
    let goalZ = (aim?.z ?? 0) - a.z;
    const distance = Math.hypot(goalX, goalZ);
    if (roaming) {
      goalX = Math.sin(a.heading);
      goalZ = Math.cos(a.heading);
    } else {
      goalX /= Math.max(1, distance);
      goalZ /= Math.max(1, distance);
    }
    const n = a.neighbors || 1;
    // Roamers follow local neighbors more strongly than pursuers.
    const alignment = roaming ? 0.65 : 0.24;
    const cohesion = roaming ? 0.32 : 0.105;
    const vx =
      goalX + a.repelX + (alignment * a.alignX + cohesion * a.centerX) / n;
    const vz =
      goalZ + a.repelZ + (alignment * a.alignZ + cohesion * a.centerZ) / n;
    // Preserve small forces near equilibrium instead of taking a full stride
    // each time the balance between pursuit and separation changes sign.
    const force = Math.hypot(vx, vz);
    const scale = force < 0.04 ? 0 : Math.min(1, (force - 0.04) / 0.96) / force;
    const response = a.neighbors ? 1 - Math.exp(-12 * dt) : 1;
    a.driftX += (vx * scale - a.driftX) * response;
    a.driftZ += (vz * scale - a.driftZ) * response;
    a.x += step * a.driftX;
    a.z += step * a.driftZ;

    // Crowd pressure can move a zombie sideways or backwards without
    // changing its target. Turn toward the goal along the shortest arc.
    let facing =
      roaming && Math.hypot(a.driftX, a.driftZ) > 0.2
        ? Math.atan2(a.driftX, a.driftZ)
        : Math.atan2(goalX, goalZ);
    if (target && distance < (striking ? 1.3 : 1) && (!gathering || span(a) < 1.3)) a.attacking = true;
    const dx = Math.abs(a.x) - side,
      dz = Math.max(front - a.z, a.z - rear);
    if (!scroll && !roaming && Math.max(dx, dz) < (striking ? 0.4 : 0.25)) {
      if (!gathering) {
        a.attacking = true;
        // Blend the two wall normals across corners.
        const weight = clamp(0.5 + dx - dz, 0, 1);
        facing = Math.atan2(
          -Math.sign(a.x) * weight,
          -Math.sign(a.z) * (1 - weight),
        );
      }
      if (dx > dz) {
        a.x = Math.sign(a.x) * Math.max(side, Math.abs(a.x));
      } else {
        a.z = a.z < 0 ? Math.min(front, a.z) : Math.max(rear, a.z);
      }
    }
    const delta = facing - a.yaw;
    a.yaw +=
      Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-8 * dt));
  }
  return { begin, advance, charge, shove, rejoin, release, claim, land, onStairs, deckRoute: route, ceilingRoute: deckRoutes(structure, true) };
}
