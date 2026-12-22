import test from "node:test";
import assert from "node:assert/strict";
import { Journey } from "../src/power.ts";
import { switchboard } from "../src/switchboard.ts";
import { Structure, homeship } from "../src/ship.ts";
import { Clock } from "../src/clock.ts";

const structure = new Structure(homeship());

test("breaker meters show delivered loads and individual shaded PV outputs", t=>{
  const readings=[];
  const ctx=new Proxy({fillText(value){if(value.endsWith(" W") || value.endsWith(" kW")) readings.push(value);}},
    {get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const j=new Journey(structure, new Clock());
  j.extension=1;
  j.requested=true;
  j.setSun({hours:12,irradiance:1000},[.5,1,0,0,0,0,0,0]);
  j.lights.cab="Red";
  const board=switchboard(j);
  board.update(null,false);
  assert.equal(readings.length,19);
  assert.equal(readings[2],"−6 W");
  assert.equal(readings[3],"+65.00 kW");
  assert.equal(readings[5],"−1.50 kW");
  assert.deepEqual(readings.slice(11,14),["+5.00 kW","0 W","+10.00 kW"]);
  readings.length=0;
  j.toggleBreaker("main");
  board.update(null,false);
  assert.deepEqual(readings,Array(19).fill("0 W"));
});
