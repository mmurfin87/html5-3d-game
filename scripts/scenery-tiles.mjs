import {Box3,Vector3} from "three";
import {buildings,layers} from "../src/orlando.ts";
import {tileIndex} from "../src/roadTiles.ts";
import {sceneryRandom} from "../src/obstacles.ts";

// Generate with the resident Orlando route so the same lot exclusions consume
// the same seeded sequence, independent of which tile the player visits first.
export async function sceneryTiles(){
  const {blocks,terrain,mainRoad,frame,clearOfRoads}=await import("../src/route.ts");
  const {model}=await import("../src/architecture.ts");
  if(blocks.length!==buildings.length) throw Error("Expected resident Orlando export");
  const tiles=new Map();
  function add(feature,bounds){
    for(let x=tileIndex(bounds.min.x);x<=tileIndex(bounds.max.x);x++)
      for(let z=tileIndex(bounds.min.z);z<=tileIndex(bounds.max.z);z++){
        const key=x+"_"+z;
        if(!tiles.has(key)) tiles.set(key,[]);
        tiles.get(key).push(feature);
      }
  }
  const lots=blocks.map((ring,i)=>{
    const box=new Box3().setFromObject(model(i));
    add({key:"b"+buildings[i].id,building:buildings[i]},box);
    return box.expandByScalar(1.5);
  });
  terrain.forEach(({points},i)=>add({key:"l"+i,layer:layers[i]},new Box3().setFromPoints(points)));
  const random=sceneryRandom(),count=Math.ceil(mainRoad.getLength()/17);
  for(const side of [-1,1]) for(let i=0;i<count;i++){
    const p=new Vector3(side*(12+random()*8),0,-random()*12).applyMatrix4(frame(mainRoad,i/count));
    if(!clearOfRoads(p,1)||lots.some(box=>box.containsPoint(p))) continue;
    add({key:"t"+side+"_"+i,tree:[p.x,p.z,3+random()*3]},new Box3(p.clone(),p.clone()).expandByScalar(2));
  }
  return tiles;
}
