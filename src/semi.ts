import * as T from "three";
import {pin,cargoFloor} from "./trailer.ts";
import {Parts} from "./model.ts";
import {semiSize} from "./worldScale.ts";
import {vanOrigin} from "./vanSpace.ts";

// Coordinates relative to the pavement beneath the sleeper cab. The cab
// shares the one-level interior, doors and controls with the compact layout.
export function semiTruck(){
  const {height:h,width:w,trailerLength:l,trailerFront:f}=semiSize;
  const panels=new Parts(),doors=new Parts(),steps=new Parts();
  const rear=f+l,mid=f+l/2;
  const frame=new Parts(),cab=new Parts(),roof=new Parts(),box=new Parts();
  const red=0xb82f1d,accent=0xef5526,black=0x20262a,steel=0x87939b,
    chrome=0xd6dad9,glass=0x193747,ivory=0xeee9da,navy=0x234451,amber=0xffac28;
  const cylinder=new T.CylinderGeometry(1,1,1,24);
  const wheels:T.Group[]=[];
  for(const z of [-5.9,5.75,8.18,rear-6.1,rear-3.7]){
    const wheel=new Parts();
    for(const side of [-1,1]){
      wheel.box(side*1.98,0,0,.91,z<0?.56:1.06,.91,0x171b20,Math.PI/2,cylinder);
      for(const [x,r,color] of [[2.49,.55,steel],[2.55,.4,black],[2.59,.24,chrome]]){
        wheel.box(side*x,0,0,r,.1,r,color,Math.PI/2,cylinder);
      }
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        wheel.box(side*2.61,.32*Math.sin(a),.32*Math.cos(a),.06,.075,.075,chrome);
      }
    }
    const axle=wheel.finish();
    axle.position.set(0,.91,z);
    wheels.push(axle);
  }
  frame.box(0,1.03,1,2.7,.48,17,black);
  frame.box(0,1.21,-6,3.52,1.25,3.6,red);
  frame.box(0,1.92,-6,3.64,.18,3.65,accent);
  frame.box(0,.56,-7.86,5,.47,.28,chrome);
  frame.box(0,1.38,-7.84,2.7,1.2,.15,black);
  for(let i=-6;i<=6;i++)frame.box(i*.2,1.38,-7.94,.075,1.13,.08,chrome);
  frame.box(0,1.39,-7.99,.43,.23,.02,red);
  frame.box(0,1.04,0,4.26,.4,8.7,red);
  cab.box(0,2.13,4.32,4.42,2.1,.14,red);
  cab.box(0,2.22,-4.23,4.13,1.02,.09,glass);
  cab.box(0,2.22,-4.3,.09,1.04,.08,steel);
  roof.box(0,2.82,-2.55,4.53,.22,3.76,red);
  roof.box(0,3.83,1.78,4.42,1.61,5.18,red);
  for(let i=0;i<12;i++)roof.box(0,2.94+i*.123,-1.75+i*.09,4.38,.19,2.1,red);
  for(const s of [-1,1]){
    frame.box(s*2,1.95,-5.9,1.02,.19,2.48,red);
    frame.box(s*2,.99,-7.66,.88,.33,.2,0xfff6ce);
    frame.box(s*2.2,.69,-2.5,.64,.18,2.45,steel);
    frame.box(s*2.24,.86,.72,.65,.75,3.5,chrome);
    cab.box(s*2.14,2.13,1.7,.12,2.1,5.4,red);
    cab.box(s*2.1,1.37,-2.56,.19,.85,3.33,red);
    cab.box(s*2.1,2.25,-2.56,.13,.93,3.33,glass);
    cab.box(s*2.21,1.55,.12,.06,.17,8.4,ivory);
    cab.box(s*2.22,2.42,1.47,.06,.87,1.87,black);
    cab.box(s*2.4,2.28,-4,.26,.52,.27,steel);
    roof.box(s*2.32,3.14,3.38,.12,3.38,.12,chrome,0,cylinder);
    roof.box(s*2.32,4.85,3.38,.12,.05,.12,black,0,cylinder);
    for(const z of [5.75,8.18])frame.box(s*1.83,.92,z,1.36,.36,.35,black);
    for(const z of [rear-6.1,rear-3.7])box.box(s*1.83,.92,z,1.36,.36,.35,black);
  }
  for(let i=-2;i<=2;i++)roof.box(i*.85,2.98,-4.36,.21,.1,.14,amber);
  // Ribbed box, reflective conspicuity tape, landing gear and rear doors.
  box.box(0,cargoFloor-.07,mid,w-.1,.14,l,0xa4764c);
  box.box(0,(h+2)/2,f,w-.1,h-2,.12,ivory);
  for(let i=-5;i<=5;i++)box.box(i*.44,cargoFloor+.005,mid,.016,.01,l,0x755338);
  for(let i=0;i<6;i++){
    steps.box(0,cargoFloor*(1-i/6)-.14,rear+.25+i*.5,2.3,.12,.5,steel);
    steps.box(0,cargoFloor*(1-i/6)-.07,rear+.47+i*.5,2.3,.04,.06,amber);
  }
  box.box(0,1.73,mid,2.84,.34,l,black);
  panels.box(0,h-.07,mid,w,.14,l,chrome);
  box.box(0,1.92,mid,w,.22,l,steel);
  for(const s of [-1,1]){
    const x=s*w/2;
    panels.box(x-s*.08,(h+2)/2,mid,.12,h-2,l,ivory);
    box.box(x-s*.08,2.12,mid,.14,.22,l,ivory);
    steps.box(s*2.32,(h+2)/2,rear+.16,.35,h-2.2,.24,steel);
    for(let i=0;i<33;i++)panels.box(x,(h+2)/2,f+i*l/32,.05,h-2,.055,chrome);
    for(let i=0;i<32;i++)panels.box(x,1.95,f+(i+.5)*l/32,.065,.09,l/32,i%2?ivory:red);
    panels.box(x,2.44,mid,.06,.49,l,navy);
    panels.box(x,2.8,mid,.07,.1,l,accent);
    box.box(s*1.93,1.18,f+7,.24,1.22,.32,black);
    box.box(s*1.93,.59,f+7,.61,.13,.55,steel);
    box.box(s*1.95,.94,rear-2.4,1.18,1.39,.08,black);
    doors.box(s*1.27,(h+2)/2,rear,2.47,h-2.2,.08,0xd4dbdb);
    for(const x of [.52,1.99 ])doors.box(s*x,(h+2)/2,rear+.08,.06,h-2.38,.09,steel);
    for(const y of [2.5,3.5,4.6])doors.box(s*2.33,y,rear+.09,.46,.08,.08,steel);
    box.box(s*1.9,1.77,rear,.97,.2,.17,red);
    box.box(s*1.75,1.17,rear,.13,1.06,.15,steel);
    box.box(s*1.75,h-.16,rear,.28,.11,.1,red);
  }
  box.box(0,.69,rear,4.78,.23,.28,chrome);
  const root=frame.finish(),walls=cab.finish(),top=roof.finish();
  const trailer=new T.Group(),load=new T.Group();
  const sides=panels.finish(),gate=doors.finish(),stairs=steps.finish();
  load.add(box.finish(),sides,gate,stairs,...wheels.slice(3));
  trailer.position.z=pin;
  load.position.z=-pin;
  trailer.add(load);
  stairs.visible=false;
  root.add(walls,top,trailer,...wheels.slice(0,3));
  root.position.set(-vanOrigin.x,-vanOrigin.height,-vanOrigin.z);
  return {root,walls,roof:top,wheels,trailer,sides,gate,stairs};
}
