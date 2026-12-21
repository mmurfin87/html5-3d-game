import test from "node:test";
import {execFileSync} from "node:child_process";

// Map selection happens at module load, just as it does on a new browser drive.
for(const region of ["orlando","breckenridge"]) {
  test(region+" loads its own DEM, street graph, chart and save slots",()=>{
    execFileSync(process.execPath,["--input-type=module","-",region],{input:`
      import assert from "node:assert/strict";
      import {readFileSync} from "node:fs";
      import * as T from "three";
      const region=process.argv[2],florida=region==="orlando";
      globalThis.location={search:"?route="+region};
      const data=await import("./src/region.ts");
      const {length,mainRoad,branch,roads,planRoute,junction,viewAt,closestRoad,limitSpur}=await import("./src/route.ts");
      const {marker,snap}=await import("./src/mapTable.ts");
      const {LocalStore}=await import("./src/saves.ts");
      const {landscape}=await import("./src/relief.ts");
      assert.ok(new LocalStore().prefix.includes(region));
      const dem=landscape(Uint8Array.from(readFileSync("src/"+region+"-dem.bin")).buffer,0,florida?560:304);
      assert.equal(dem.height(0,0),0);
      assert.equal(data.region,region);
      assert.ok(data.buildings.length>1000);
      assert.equal(new Set(roads.map(r=>r.key)).size,roads.length);
      assert.ok(mainRoad.getPointAt(junction/length).distanceTo(branch.getPointAt(0))<.001);
      assert.ok(planRoute({road:0,at:0},{road:1,at:branch.getLength()}));
      assert.ok(planRoute({road:0,at:0},{road:0,at:length}));
      for(const t of [0,.12,.25,.75,1]){
        const point=mainRoad.getPointAt(t);
        assert.ok(closestRoad(point,0).gap<1);
        assert.ok(new T.Vector3().setFromMatrixPosition(viewAt(t*length).invert()).distanceTo(point)<.001);
        const m=marker(t*length,true);
        assert.ok(m.x>10 && m.x<502 && m.y>43 && m.y<250);
        assert.ok(Math.abs(snap(m.x,m.y,0,true).distance-t*length)<2);
      }
      const j={distance:length+1,odometer:1,spurOrigin:0,command(action){assert.equal(action,"stop")}};
      limitSpur(j,length-.5);
      assert.equal(j.distance,length);
      if(florida){
        assert.ok(length*1.8>30000 && length*1.8<32000);
        assert.ok(data.layers.some(l=>l.tags.name==="Lake Eola"));
        assert.ok(data.buildings.some(b=>Number(b.tags.height)>=130));
      } else {
        assert.ok(branch.getLength()>length);
        const pose=viewAt(branch.getLength(),true).invert();
        assert.ok(new T.Vector3().setFromMatrixPosition(pose).distanceTo(branch.getPointAt(1))<.001);
      }
    `});
  });
}
