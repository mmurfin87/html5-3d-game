import * as T from "three";
import {visibility,fogBounds} from "../src/visibility.ts";

import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {elevationGrid,landscape,drape} from "../src/relief.ts";
import {mainRoad,branch,repeat} from "../src/route.ts";
import {us95} from "../src/beatty.ts";

test("USGS samples align with the Beatty origin and cover both drives",()=>{
  const bytes=readFileSync(new URL("../src/beatty-dem.bin",import.meta.url));
  const {elevation,heights}=elevationGrid(Uint8Array.from(bytes).buffer);
  assert.deepEqual(us95.points[0].slice(1),[-116.7572303,36.855918]);
  assert.equal(elevation(0,0),946);
  assert.ok(heights.every(h=>h>=823 && h<=1911));
  assert.equal(elevation(37.5,-37.5),
    (946+elevation(75,0)+elevation(0,-75)+elevation(75,-75))/4);
  for(const route of [mainRoad,branch]) {
    const path=route.getSpacedPoints(100).map(p=>elevation(p.x*1.8,p.z*1.8));
    assert.ok(Math.max(...path)-Math.min(...path)>10);
    assert.ok(path.every(h=>h>850 && h<1300));
  }
  assert.throws(()=>elevationGrid(new ArrayBuffer(100)),/Incomplete/);
});

test("OSM overlays stay on the actual DEM triangles across bends and repeats",()=>{
  const bytes=readFileSync(new URL("../src/beatty-dem.bin",import.meta.url));
  const {mesh,height}=landscape(Uint8Array.from(bytes).buffer);
  const ray=new T.Raycaster(new T.Vector3(0,1000,0),new T.Vector3(0,-1,0));
  const source=new T.PlaneGeometry(88,143).rotateX(-Math.PI/2).translate(0,.02,0);
  for(const transform of [new T.Matrix4(),repeat,repeat.clone().invert()]){
    const p=drape(source,transform,height).attributes.position;
    assert.ok(p.count>6);
    let area=0;
    for(let i=0;i<p.count;i+=3){
      const tri=new T.Triangle(...[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(p,i+j)));
      const center=tri.getMidpoint(new T.Vector3());
      assert.ok(Math.abs(center.y-height(center.x,center.z)-.02)<.0002);
      area+=tri.getArea()*tri.getNormal(new T.Vector3()).y;
    }
    assert.ok(Math.abs(area-88*143)<.1);
    ray.ray.origin.setFromMatrixPosition(transform).setY(1000);
    const {x,z}=ray.ray.origin;
    assert.ok(Math.abs(ray.intersectObject(mesh)[0].point.y-height(x,z))<.001);
  }
});

test("clear air reveals the mapped valley and severe weather still limits both routes",()=>{
  const clear=visibility(0,false,0,0,0).metres;
  assert.equal(clear,30000);
  assert.equal(fogBounds(clear,0,true).far,6100);
  assert.equal(fogBounds(clear,0).far,112);
  const storm=visibility(25,false,0,0,0).metres;
  assert.deepEqual(fogBounds(storm,2,true),fogBounds(storm,2));
  assert.ok(visibility(0,false,0,0,0,1).metres<15);
});
