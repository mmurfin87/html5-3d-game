import { rooms, zeros, type Room, type Readings } from "./thermal.ts";

export const modes = ["Auto","Heat","Cool","Off"] as const;
type Mode = typeof modes[number];
export function thermostats() {
  const zone = (target:number, mode:Mode="Off") => ({target,mode,vent:true});
  return {Cab:zone(18,"Auto"), Engineering:zone(15), Storage:zone(12),
    Habitat:zone(21,"Auto"), Greenhouse:zone(18)};
}

// Multi-zone inverter with a shared 10 kW compressor and 6 kW resistance bank.
// Duct limits are thermal kW. Split constrained capacity in proportion to demand.
const limits:Readings = {Cab:6, Engineering:7, Storage:14, Habitat:14, Greenhouse:24};
export function condition(t:Readings, controls:ReturnType<typeof thermostats>, outside:number, live:boolean) {
  const output=zeros(), draw=zeros();
  const heating=Math.max(1.2,Math.min(4,3+outside*.065));
  const cooling=Math.max(1.4,Math.min(4,3-(outside-30)*.06));
  let demand=0, heat=0;
  if(live) for(const room of rooms) {
    const {target,mode,vent}=controls[room];
    const error=target-t[room];
    if(!vent || mode==="Off" || (mode==="Heat" && error<0) || (mode==="Cool" && error>0)) continue;
    const request=Math.sign(error)*limits[room]*Math.min(1,Math.max(0,Math.abs(error)-.25)/2);
    output[room]=request;
    heat+=Math.max(0,request);
    demand+=draw[room]=Math.abs(request)/(request>0?heating:cooling);
  }
  const fraction=demand>10?10/demand:1;
  const backup=Math.min(6,heat*(1-fraction));
  for(const room of rooms) {
    const extra=heat?backup*Math.max(0,output[room])/heat:0;
    output[room]=output[room]*fraction+extra;
    draw[room]=draw[room]*fraction+extra;
  }
  return {output,draw,backup,kw:demand*fraction+backup};
}

export function reading(room:Room, air:ReturnType<typeof condition>) {
  const kw=air.output[room];
  return (kw>0?"Heat ":kw<0?"Cool ":"Idle ")+Math.abs(kw).toFixed(1)+" kW · Draw "+air.draw[room].toFixed(1)+" kW";
}
