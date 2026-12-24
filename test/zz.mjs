globalThis.location = { search: "?route=beatty" };
const { GroundTracks } = await import("../src/groundTracks.ts"); const { Obstacles } = await import("../src/obstacles.ts");
const { homeship, Structure, Walker, fitsFloor } = await import("../src/ship.ts"); const { Vehicle } = await import("../src/vehicle.ts"); const { World } = await import("../src/world.ts");
const w=new World(),s=w.launch(new Vehicle(new Structure(homeship())),{mapped:true,obstacles:new Obstacles(),tracks:new GroundTracks()});w.weather.seed=7;w.weather.cells.length=0;
Object.assign(s.journey,{stepsRequestedUp:true,stairLift:1,requested:false,extension:0,distance:300});const p=w.join("C");p.home="v9";
const {walker:k}=s.board(p,new Walker({deck:-2,x:14,z:2},s.craft));w.fast=true;w.refresh();s.journey.manual(-1);
let a=s.ground.map(k.p),n=0;
const slide=k.slide.bind(k);k.slide=m=>{slide(m);k.after=s.ground.map(k.p)};
for(let i=0;i<240;i++){w.step(1/60);const c=s.ground.map(k.p),af=k.after??a,dSlide=Math.hypot(af.x-a.x,af.z-a.z),dWalk=Math.hypot(c.x-af.x,c.z-af.z);if(dSlide>1e-7||dWalk>1e-7){if(n++<4)console.log(i,"slide",dSlide.toExponential(2),"walk",dWalk.toExponential(2),JSON.stringify(k.p),fitsFloor(k.p,s.craft.structure.plan),JSON.stringify(w.weather.local.surface),w.weather.local.gust)}a=c}
console.log(n,s.journey.distance,s.journey.lateral);
