import {test} from "node:test";
import assert from "node:assert/strict";
import {spectrum,tune} from "../src/radio.ts";

test("ten channels wrap and remap legacy channel saves",()=>{
  assert.equal(tune(10),10);
  assert.equal(tune(11),1);
  assert.equal(tune(12),2);
  assert.equal(tune(0),10);
});

test("all channels transmit intermittently even when another channel is selected",()=>{
  const frames=Array.from({length:90},(_,i)=>spectrum(i,123,0,()=>.7));
  assert.equal(frames[0].length,10);
  for(let i=0;i<10;i++){
    assert.ok(frames.some(f=>f[i].received));
    assert.ok(frames.some(f=>!f[i].received));
  }
});

import {ionosphere} from "../src/atmosphere.ts";
import {propagation,stations} from "../src/radio.ts";
import {readFileSync} from "node:fs";

test("distance attenuates a carrier and depleted mid-path charge can erase it",()=>{
  const clear=()=>.6;
  assert.ok(propagation(0,0,10000,clear).strength>propagation(0,0,600000,clear).strength);
  assert.ok(spectrum(1,0,0,clear)[0].received);
  const weak=spectrum(1,0,0,(_,y)=>y>2000 && y<73000 ? 0 : .6)[0];
  assert.ok(!weak.received && weak.level===weak.noise);
  assert.equal(propagation(100,0,100,clear).path,.6);
});

test("local and long range ionization join continuously and evolve with sunlight",()=>{
  const field=ionosphere(123,45,12,-3000);
  for(const x of [0,500,4000,6000,25000,600000]){
    assert.ok(Math.abs(field(x-.01,-3000)-field(x+.01,-3000))<.00001);
    assert.ok(field(x,-3000)>ionosphere(123,45,0,-3000)(x,-3000));
  }
});

test("each transmission matches a mono PCM recording",()=>{
  stations.forEach(([,,,duration],i)=>{
    const data=readFileSync(new URL('../public/radio/'+(i+1)+'.wav',import.meta.url));
    assert.equal(data.toString('ascii',8,12),'WAVE');
    assert.equal(data.readUInt16LE(22),1);
    assert.ok(Math.abs(data.readUInt32LE(40)/data.readUInt32LE(28)-duration)<.01);
  });
});
