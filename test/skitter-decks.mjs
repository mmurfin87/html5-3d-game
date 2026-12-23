import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { horde } from "../src/horde.ts";
import { Struggle, requiredPresses } from "../src/struggle.ts";
import { climb, underside } from "../src/skitter.ts";
import { navigation } from "../src/zombieNavigation.ts";
import { CabDoors } from "../src/doors.ts";
import { interiorStairs, links, Structure, tile, homeship } from "../src/ship.ts";
import { changeFlight, allLevels, validateLayout, addTurn } from "../src/layout.ts";
import { elevation } from "../src/model.ts";
import { nearestTarget } from "../src/autoAim.ts";
import { stepDoors } from "./support/walk.mjs";
import { people } from "./support/people.mjs";

const structure = new Structure(homeship());

// Crawling has some chance in it. Give each test the same luck every time.
const random = Math.random;
test.beforeEach(() => {
  let seed = 7;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
});
test.after(() => { Math.random = random; });

function hunt(start={deck:0,x:0,z:0}) {
  const enemies = horde(new Scene(), structure,[{x:0,z:0,count:1,heading:0,skitter:true}]);
  const a = enemies.voices[0];
  const doors = new CabDoors(structure);
  const nav = navigation(structure);
  Object.assign(a,start,{aboard:true, waypoint:{...start},surface:Math.PI,
    y:underside(start.deck,start.x), tuck:1});
  function follow(player,check=()=>{}) {
    for(let i=0;i<3200;i++){
      stepDoors(doors, player,0,0,1/60);
      climb(a,.05,0,undefined,14,player,nav.ceilingRoute,structure.plan,doors);
      check(a);
      if (player.guarded && !a.transit.length && a.deck===player.deck && a.x===player.x && a.z===player.z) return;
      if (a.attacking) {
        assert.equal(a.deck,player.deck);
        // Either dropped from overhead or caught them in mid-leap, face high.
        if (a.grounded) assert.ok(a.y>=elevation(a.deck) && a.y<elevation(a.deck)+1.5);
        else assert.ok(Math.abs(a.y-underside(a.deck,a.x))<1e-6);
        assert.ok(Math.hypot(a.x-player.x,a.z-player.z)<.81);
        return;
      }
    }
    assert.fail("No route to "+JSON.stringify(player));
  }
  return {a,doors,enemies,follow};
}

test("a Skitter follows the player up and down through the shaft walls",()=>{
  const {follow} = hunt();
  for(const deck of [1,2,0,2,1,0]){
    let vertical = false;
    follow({deck,x:0,z:0},a=>{
      if (a.surface===Math.PI/2 && a.transit.length) {
        vertical=true;
        assert.ok(interiorStairs(structure.plan).some(s=>s.shaft.some(c=>
          c.x===Math.round(a.x) && c.z===Math.round(a.z))));
      }
    });
    assert.ok(vertical);
  }
});

test("replacing all stairs during a climb invalidates the old shaft and uses both new flights",t=>{
  t.after(()=>structure.install({}));
  const {follow} = hunt();
  const empty = links.reduce((p,l)=>changeFlight(p,l,false),{});
  const plan = allLevels(empty,1,-1,0);
  validateLayout(plan);
  const arrivals = new Set();
  let replaced = false;
  follow({deck:2,x:0,z:0},a=>{
    if(!replaced && a.surface===Math.PI/2){
      structure.install(plan);
      replaced = true;
    } else if(replaced && a.transit.length){
      assert.equal(a.waypoint.x,-1);
      arrivals.add(a.waypoint.deck);
    }
  });
  assert.deepEqual([...arrivals],[1,2]);
});

test("edited switchbacks work in both directions",t=>{
  t.after(()=>structure.install({}));
  const start = {deck:0,x:-1,z:-1};
  const plan = addTurn({},start,"SEN");
  validateLayout(plan);
  structure.install(plan);
  const stairs = interiorStairs(structure.plan).at(-1);
  const {follow} = hunt(start);
  for(const p of [stairs.landings.at(-1),start]){
    const visited = new Set();
    // Guarded, so it never leaps the last stretch.
    follow({...p,guarded:true},a=>{
      if (a.transit.length) visited.add([Math.round(a.x),Math.round(a.z)].join());
    });
    for (const c of stairs.shaft) assert.ok(visited.has([c.x,c.z].join()));
  }
});

test("Engineering uses the exterior grille and respects its closed door",()=>{
  const {follow,doors} = hunt();
  const door = doors.leaves.find(d=>d.name==="Engineering");
  door.setMode("Manual");
  let reached=false;
  follow({deck:-1,x:0,z:-8},a=>{
    if (a.z< -9.6 && Math.abs(a.x)<.1 && a.y<0 && !reached) {
      assert.equal(door.open,0);
      assert.ok(a.climbing);
      reached=true;
      door.setMode("Auto");
    }
  });
  assert.ok(reached);
  follow({deck:0,x:0,z:0});
});

test("upper deck grabs, shots and stun stay on the player's floor",()=>{
  const p={deck:2,x:0,z:0};
  const {a,enemies,doors} = hunt(p);
  const grip = new Struggle();
  function tick(){
    enemies.step(1/60, 0, false, undefined, undefined, undefined, people(undefined, p), 0, doors);
    grip.step(1/60,enemies.voices,true);
  }
  for(let i=0;i<60 && !grip.active;i++) tick();
  assert.ok(grip.active);
  for(let i=0;i<requiredPresses;i++) grip.press();
  for(let i=0;i<60;i++) tick();
  assert.equal(a.y,elevation(2));
  const hand = new Vector3(0,elevation(2)+.75,0);
  assert.equal(nearestTarget(hand,{p,doors,structure},enemies.voices),a.centers[1]);
  assert.equal(nearestTarget(hand,{p:{...p,deck:1},doors,structure},enemies.voices),undefined);
});

test("placing a partition on the next ceiling tile reroutes an active pursuit",t=>{
  t.after(()=>structure.install({}));
  const {follow} = hunt({deck:1,x:0,z:-1});
  const plan = {"1,-1,-1":"wall"};
  validateLayout(plan);
  let edited = false;
  follow({deck:1,x:-3,z:-1},a=>{
    if (!edited) {
      assert.equal(a.waypoint.x,-1);
      structure.install(plan);
      edited = true;
    } else {
      assert.notEqual(tile(1,Math.round(a.x),Math.round(a.z), structure.plan),"wall");
    }
  });
  assert.ok(edited);
});
