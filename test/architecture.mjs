import test from "node:test";
import assert from "node:assert/strict";
import {model} from "../src/architecture.ts";
import {buildings} from "../src/beatty.ts";
import {blocks} from "../src/route.ts";

test("each roof covers its original OSM polygon, including concave outlines",()=>{
  assert.equal(blocks.length,94);
  for(const [i,ring] of blocks.entries()) {
    assert.ok(ring[0].equals(ring.at(-1)));
    const {position,normal}=model(i).geometry.attributes;
    assert.ok(position.array.every(Number.isFinite));
    const area=Math.abs(ring.slice(1).reduce((sum,p,j)=>sum+p.x*ring[j].z-p.z*ring[j].x,0))/2;
    let roof=0;
    for(let j=0;j<position.count;j+=3) {
      // Roof triangles precede all vertical walls and facade details.
      if(normal.getY(j)<.5) break;
      const dx=k=>position.getX(j+k)-position.getX(j);
      const dz=k=>position.getZ(j+k)-position.getZ(j);
      roof+=Math.abs(dx(1)*dz(2)-dx(2)*dz(1))/2;
    }
    assert.ok(Math.abs(roof-area)<.015*area,buildings[i].id+" "+roof+" vs "+area);
  }
});
