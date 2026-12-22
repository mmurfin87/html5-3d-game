import {test} from "node:test";
import assert from "node:assert/strict";
import {spectrum,tune} from "../src/radio.ts";

test("ten channels wrap and remap legacy channel saves",()=>{
  assert.equal(tune(10),10);
  assert.equal(tune(11),1);
  assert.equal(tune(12),2);
  assert.equal(tune(0),10);
});

test("short exchanges pick a random channel, with 50 to 70 seconds between starts",()=>{
  const draws=[0,0,0,.999,0,.999,0,.1,.5];
  const at=schedule(()=>draws.shift());
  assert.equal(at(6).channel,1);
  assert.equal(at(55).start,6);
  assert.equal(at(56).channel,10);
  assert.equal(at(56).turns,conversations[0]);
  assert.equal(at(125).start,56);
  assert.equal(at(126).turns,conversations[1]);
});

test("a call, reply and sign-off share one channel with silence between turns",()=>{
  const event={start:6,channel:8,turns:conversations[0]};
  const listen=t=>spectrum(t,1,0,()=>.75,event).filter(b=>b.received);
  for(const t of [5,11,16.3,55]) assert.equal(listen(t).length,0);
  assert.deepEqual([7,12,18].map(t=>listen(t).map(b=>b.clip)),[[1],[11],[21]]);
  assert.equal(spectrum(12,1,0,()=>.75,event)[7].name,"Cedar");
  assert.notEqual(listen(7)[0].distance,listen(12)[0].distance);
});

test("the survey team can fall below the noise floor while North Point gets through",()=>{
  const event={start:0,channel:1,turns:conversations[8]};
  const hear=t=>spectrum(t,0,0,()=>.5,event)[0].received;
  assert.deepEqual([1,6,11].map(hear),[true,false,true]);
});

import {ionosphere} from "../src/atmosphere.ts";
import {propagation,conversations,schedule,airtime} from "../src/radio.ts";
import {readFileSync} from "node:fs";

test("distance attenuates a carrier and depleted mid-path charge can erase it",()=>{
  const event={start:0,channel:1,turns:conversations[0]};
  const clear=()=>.6;
  assert.ok(propagation(0,0,10000,clear).strength>propagation(0,0,600000,clear).strength);
  assert.ok(spectrum(1,0,0,clear,event)[0].received);
  const weak=spectrum(1,0,0,(_,y)=>y>2000 && y<73000 ? 0 : .6,event)[0];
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
  conversations.flat().forEach(({clip,duration})=>{
    const data=readFileSync(new URL('../public/radio/'+clip+'.wav',import.meta.url));
    assert.equal(data.toString('ascii',8,12),'WAVE');
    assert.equal(data.readUInt16LE(22),1);
    assert.ok(Math.abs(data.readUInt32LE(40)/data.readUInt32LE(28)-duration)<.01);
  });
});

test("every conversation lasts 30 seconds to five minutes with alternating speakers",()=>{
  for(const turns of conversations){
    assert.ok(airtime(turns)>=30 && airtime(turns)<=300);
    turns.forEach((turn,i)=>assert.equal(turn.source,turns[i%2].source));
  }
});

test("long calls keep the channel through the final word and release it after a break",()=>{
  const at=schedule(()=>.65);
  const event=at(6);
  const end=event.start+airtime(event.turns);
  assert.ok(end>240);
  assert.equal(at(end+4),event);
  const band=spectrum(end-.1,0,0,()=>1,event)[event.channel-1];
  assert.equal(band.clip,event.turns.at(-1).clip);
  assert.ok(band.received);
  assert.equal(at(end+5).start,end+5);
});

test("manual trigger replaces an active broadcast and reschedules automatic traffic",()=>{
  const at=schedule(()=>0);
  const turns=conversations[6];
  const event=at(20,{channel:10,turns});
  assert.equal(event.channel,10);
  assert.equal(event.turns,turns);
  assert.equal(spectrum(21,1,0,()=>1,event)[9].clip,7);
  assert.equal(at(100),event);
  assert.equal(at(300).channel,1);
});

test("signal overrides follow individual stations and respect silence and noise",()=>{
  const turns=conversations[0];
  const event={start:0,channel:1,turns};
  const levels=new Map([[turns[0].source[0],0],[turns[1].source[0],1]]);
  const bands=t=>spectrum(t,0,0,()=>.4,event,levels);
  assert.equal(bands(1)[0].received,false);
  assert.equal(bands(11)[0].received,false);
  assert.equal(bands(6)[0].level,1);
  assert.ok(bands(6).slice(1).every(b=>!b.received));
  assert.ok(bands(5).every(b=>!b.received));
  levels.set(turns[1].source[0],.05);
  assert.equal(bands(6)[0].received,false);
  levels.delete(turns[0].source[0]);
  event.channel=10;
  assert.equal(bands(1)[9].received,true);
  assert.equal(bands(6)[9].received,false);
  event.turns=conversations[1];
  assert.deepEqual(bands(1),spectrum(1,0,0,()=>.4,event));
});

import {squelchGate} from "../src/radioAudio.ts";
import {defaultRadioSound} from "../src/radio.ts";
import {cabSpeaker} from "../src/acoustics.ts";
import {CabDoors} from "../src/doors.ts";

test("automatic squelch tracks noise, holds short fades and resets between calls",()=>{
  const gate=squelchGate(), sound={...defaultRadioSound};
  const band={clip:2,received:true,level:.3,noise:.2};
  assert.equal(gate(band,sound,1),false);
  assert.equal(gate({...band,noise:.1},sound,2),true);
  assert.equal(gate(band,sound,2.1),true);
  assert.equal(gate(band,sound,2.3),false);
  assert.equal(gate({...band,level:1},sound,3),true);
  assert.equal(gate({...band,clip:3},sound,3.1),false);
  sound.auto=false;
  assert.equal(gate(band,sound,4),true);
  sound.squelch=31;
  assert.equal(gate(band,sound,5),false);
  sound.squelch=0;
  assert.equal(gate({...band,received:false},sound,6),true);
  assert.equal(gate(undefined,sound,7),false);
});

test("cab speaker pans with the listener and spills through the matching doorway",()=>{
  const doors=new CabDoors(structure).leaves;
  const speaker={x:0,y:1.5,z:-9.29};
  const ear={x:1,y:1.35,z:-8,rightX:1,rightZ:0};
  const hear=()=>cabSpeaker(ear,speaker,false,doors);
  const closed=hear();
  assert.ok(closed.pan<0);
  ear.rightX=-1;
  assert.ok(hear().pan>0);
  doors.find(d=>d.name==="Port").open=1;
  assert.equal(hear().gain,closed.gain);
  doors.find(d=>d.name==="Patio").open=1;
  assert.ok(hear().gain>closed.gain && hear().cutoff>closed.cutoff);
  const near=cabSpeaker(ear,speaker,true,doors);
  ear.x=8;
  assert.ok(cabSpeaker(ear,speaker,true,doors).gain<near.gain);
});

import {broadcastReport} from "../src/radio.ts";
import {radioLines} from "../src/radioLines.ts";

test("live report follows the broadcast through pauses, triggers and random resumption",()=>{
  const at=schedule(()=>0);
  const report=t=>broadcastReport(t,at(t));
  assert.match(report(0),/Idle/);
  assert.match(report(7),/Random · CH 1 · 0:01.*\nPine Ridge ↔ Cedar\nPine Ridge · Turn 1.*\n“Pine Ridge calling/);
  assert.match(report(11),/Pause.*Cedar/);
  assert.match(report(12),/Cedar · Turn 2/);
  at(13,{channel:9,turns:conversations[1]});
  assert.match(report(13),/Triggered · CH 9.*\nQuarry ↔ Convoy Two\nStarting/);
  assert.match(report(14),/Quarry dispatch/);
  assert.match(report(63),/Idle/);
  assert.match(report(70),/Random · CH 1/);
});

test("all scheduled voice clips have developer transcripts",()=>{
  for(const {clip} of conversations.flat()) assert.ok(radioLines[clip]?.trim());
});

import {lightningNoise} from "../src/radio.ts";
import {radioHiss} from "../src/radioAudio.ts";
import {Weather} from "../src/weather.ts";
import { Structure, homeship } from "../src/ship.ts";

const structure = new Structure(homeship());

test("lightning lifts the whole band and is audible through closed squelch",()=>{
  const w=new Weather(), noise=lightningNoise();
  assert.equal(noise(w,1800,0,true),0);
  w.strikeAt(0,-1000,1000);
  const far=noise(w,1800,1,true);
  const event=schedule(()=>0)(0);
  const bands=spectrum(0,1,1800,()=>1,event);
  const noisy=spectrum(0,1,1800,()=>1,event,undefined,far);
  noisy.forEach((band,i)=>{
    assert.ok(Math.abs(band.noise-bands[i].noise-far)<1e-9);
    assert.ok(radioHiss(band,false,0)>0);
    assert.equal(radioHiss(bands[i],false,0),0);
  });
  w.visibleStrike={...w.strike,target:"Cloud",y:1800,altitude:90};
  const close=noise(w,1800,2,true);
  assert.ok(close>far && far>0);
  assert.ok(noise(w,1800,3,true)<close);
  assert.equal(noise(w,1800,4.5,true),0);
  w.strikeAt(0,0,1000);
  assert.equal(noise(w,1800,5,false),0);
  assert.equal(noise(w,1800,6,true),0);
  w.cells=[];
  w.strikeAt(0,0,1000);
  assert.equal(noise(w,1800,7,true),0);
});
