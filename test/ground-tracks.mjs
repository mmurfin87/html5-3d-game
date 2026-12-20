import test from "node:test";
import assert from "node:assert/strict";
import {Scene} from "three";
import {GroundTracks} from "../src/groundTracks.ts";
import {horde} from "../src/horde.ts";
import {newSnow,seedExterior} from "../src/snow.ts";
import {zones} from "../src/walkSnow.ts";

test("prints follow the landscape across scroll boundaries and fresh snow covers them",()=>{
  const tracks=new GroundTracks(), actor={x:0,z:-15};
  const ground={mass:10,depth:.1,temperature:-4};
  tracks.update(ground,0,0);
  const {data,width,height}=tracks.texture.image;
  const row=()=>Math.floor(data.findIndex(v=>v>0)/width);
  tracks.step(actor,0,0);
  assert.equal(row(),-1);
  tracks.step(actor,0,-.03);
  const start=row();
  assert.ok(start>0);
  tracks.update(ground,17,.1);
  assert.equal(row(),start+height*16/224);
  tracks.update(ground,0,.1);
  assert.equal(row(),start);
  ground.mass+=5;
  tracks.update(ground,0,.1);
  assert.equal(row(),-1);
  tracks.step({x:40,z:2},.1,0,true);
  assert.ok(row()>0);
  ground.mass=0;
  tracks.update(ground,0,.1);
  tracks.step(actor,0,-.1);
  assert.equal(row(),-1);
});

test("a moving horde stamps the terrain and compresses the lowered stairs",t=>{
  t.mock.method(Math,"random",()=>.1);
  const snow=newSnow(),tracks=new GroundTracks();
  seedExterior(snow);
  Object.assign(snow.at(-1),{mass:10,depth:.1});
  tracks.update(snow.at(-1),0,0);
  const flight=snow[zones.find(z=>z.name==="Front flight 1").index];
  const initial=flight.depth;
  const crowd=horde(new Scene());
  for(let i=0;i<250 && flight.depth===initial;i++) crowd.step(.1,0,true,tracks,snow);
  assert.ok(tracks.texture.image.data.some(v=>v>0));
  assert.ok(flight.depth<initial);
});
