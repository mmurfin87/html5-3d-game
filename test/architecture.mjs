import test from "node:test";
import assert from "node:assert/strict";
import {built,model} from "../src/architecture.ts";
import {corner} from "../src/outline.ts";
import {buildings} from "../src/beatty.ts";
import {blocks} from "../src/route.ts";

// Which share of the two shapes they have in common, by sampling.
function overlap(outline,ring) {
  const n=40,inRing=(x,z)=>{
    let odd=false;
    for(let i=1;i<ring.length;i++) {
      const a=ring[i-1],b=ring[i];
      if(a.z>z!==b.z>z && x<a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z)) odd=!odd;
    }
    return odd;
  };
  let both=0,either=0;
  // Slightly past the grid on every side, to notice anything it cut off.
  for(let a=-2;a<n+2;a++) for(let b=-2;b<n+2;b++) {
    const i=(a+.5)/n*outline.columns,j=(b+.5)/n*outline.rows,p=corner(outline,i,j);
    const real=inRing(p.x,p.z),snapped=outline.has(Math.floor(i),Math.floor(j));
    both+=real&&snapped;
    either+=real||snapped;
  }
  return both/either;
}

test("each roof covers its own floor plan, which keeps the OSM outline",()=>{
  assert.ok(blocks.length>=800);
  const shares=[];
  for(const [i,ring] of blocks.entries()) {
    assert.ok(ring[0].equals(ring.at(-1)));
    const mesh=model(i),{position,normal}=mesh.geometry.attributes,plan=built.get(mesh)?.outline;
    assert.ok(position.array.every(Number.isFinite));
    const area=plan ? plan.area*plan.cell**2 : Math.abs(ring.slice(1).reduce((sum,p,j)=>sum+p.x*ring[j].z-p.z*ring[j].x,0))/2;
    let roof=0;
    for(let j=0;j<position.count;j+=3) {
      // Roof triangles precede all vertical walls and facade details.
      if(normal.getY(j)<.5) break;
      const dx=k=>position.getX(j+k)-position.getX(j);
      const dz=k=>position.getZ(j+k)-position.getZ(j);
      roof+=Math.abs(dx(1)*dz(2)-dx(2)*dz(1))/2;
    }
    assert.ok(Math.abs(roof-area)<.015*area,buildings[i].id+" "+roof+" vs "+area);
    if(plan) shares.push(overlap(plan,ring));
    else assert.equal(buildings[i].tags.building,"roof","Only open canopies have no rooms");
  }
  shares.sort((a,b)=>a-b);
  assert.ok(shares[0]>.75,"Worst "+shares[0]);
  assert.ok(shares[shares.length>>1]>.97,"Median "+shares[shares.length>>1]);
});
