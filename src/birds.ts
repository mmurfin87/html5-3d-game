import { touchdown, wind, type Flight, type Storm } from "./tornadoPhysics.ts";
import { roadHeight } from "./exterior.ts";
import * as T from "three";
import { shelter } from "./exposure.ts";
import { enemyDefaults, groupSize, type GroupSetting } from "./enemySettings.ts";

const V = T.Vector3;
type Bird = {p:T.Vector3; v:T.Vector3; force:T.Vector3};

// Accumulate all steering before integrating so no bird sees tomorrow's flock.
export function steer(flock:Bird[], goal:T.Vector3, predator?:T.Vector3) {
  const offset = new V(), alignment = new V(), cohesion = new V();
  for (const a of flock) {
    const f = a.force.subVectors(goal,a.p).multiplyScalar(.48);
    alignment.setScalar(0);
    cohesion.setScalar(0);
    let count = 0;
    for (const b of flock) {
      if (a===b) continue;
      offset.subVectors(b.p,a.p);
      const d = offset.lengthSq();
      if (d>64) continue;
      if (d<6.25) f.addScaledVector(offset,-8/Math.max(.05,d));
      alignment.add(b.v);
      cohesion.add(offset);
      count++;
    }
    if (count) {
      f.addScaledVector(cohesion,.55/count);
      f.add(alignment.divideScalar(count).sub(a.v));
    }
    if (predator) {
      offset.subVectors(a.p,predator);
      if (offset.lengthSq()<81) f.addScaledVector(offset.normalize(),24);
    }
    f.clampLength(0,16);
  }
}

const walls = shelter.map(b=>new T.Box3(new V(b.left,b.bottom,b.front),new V(b.right,b.top,b.rear)));
export function clearFlight(from:T.Vector3,to:T.Vector3) {
  const ray = new T.Ray(from,new V().subVectors(to,from).normalize());
  return !walls.some(box=>box.containsPoint(from) || box.containsPoint(to) ||
    (ray.intersectBox(box,new V())?.distanceToSquared(from) ?? Infinity)<from.distanceToSquared(to));
}

export const restingHeight = roadHeight+.38;
type FlockMember = Bird & {gone:number; retreat:number; flight?:Flight};

function sweep(b:{p:T.Vector3;v:T.Vector3;flight?:Flight},core:ReturnType<typeof touchdown>,dt:number) {
  if (!core && !b.flight) return;
  const {x,y,z}=b.p;
  const body={x,y,z,yaw:0,flight:b.flight};
  const state=wind(body,core,dt);
  b.p.set(body.x,body.y,body.z);
  b.flight=state==="landed" ? undefined : body.flight;
  if (b.flight) b.v.copy(b.flight.velocity);
  return state;
}

export class Eagle {
  flight?:Flight;
  grounded=false;
  angry=false;

  p = new V(18,13,-12);
  v = new V();
  goal = new V();
  escape = new V();
  phase: "circle"|"lineup"|"dive"|"climb"|"down" = "circle";
  time = 0;
  angle = 0;
  readonly maxHp = 20;
  hp = this.maxHp;
  wings = 0;
  // Each member of a group attacks from its own side, a little after the last.
  private lane = 0;
  private bearing = 0;
  private patience = 3;

  constructor(index=0,count=1) {
    if (!index) return;
    this.angle = index*2*Math.PI/count;
    this.p.applyAxisAngle(new V(0,1,0),-this.angle);
    this.p.y += index%3;
    const place = index%5;
    this.lane = Math.ceil(place/2)*(place%2 ? .55 : -.55);
    this.patience += 1.3*index;
    this.wings = index*2;
  }

  damage(amount:number) {
    if (!this.hp) return false;
    this.hp = Math.max(0,this.hp-amount);
    if (!this.hp) this.angry=false;
    if (this.hp) return false;
    this.flight=undefined;
    this.phase = "down";
    // Start the spiral along the last flight heading, even after a steep dive.
    const yaw=Math.atan2(this.v.x,this.v.z);
    this.v.set(11*Math.sin(yaw),Math.max(-4,Math.min(0,this.v.y)),11*Math.cos(yaw));
    this.time = 0;
    return true;
  }

  step(dt:number, feet?:T.Vector3) {
    this.time += dt;
    this.angle += dt*.53;
    if (this.phase==="down") {
      if (!this.grounded) {
        // Drag tightens the turn as the eagle loses altitude.
        const turn=4.8*dt, drag=Math.exp(-.48*dt);
        const x=this.v.x, z=this.v.z;
        this.v.x=drag*(x*Math.cos(turn)+z*Math.sin(turn));
        this.v.z=drag*(z*Math.cos(turn)-x*Math.sin(turn));
        this.p.x+=(x+this.v.x)*dt/2;
        this.p.z+=(z+this.v.z)*dt/2;
        this.p.y+=(this.v.y-3*dt)*dt;
        this.v.y-=6*dt;
        if (this.p.y<=restingHeight) {
          this.p.y=restingHeight;
          this.grounded=true;
          this.v.y=0;
          this.v.normalize();
        }
      }
      return;
    }
    // Re-enter ahead of a vehicle that has outpaced the circling bird.
    if (Math.hypot(this.p.x,this.p.z)>85 && !feet) {
      this.p.set(22+12*this.lane,16,-60);
      this.phase="circle";
      this.time=0;
    }
    const aim = feet?.clone().add(new V(0,2.05,0));
    const change = (phase:Eagle["phase"])=>{
      this.phase=phase;
      this.time=0;
      if (phase==="climb") {
        // Bank tangentially along the hull as the talons retract.
        this.escape.set(-this.p.z,0,this.p.x).normalize().multiplyScalar(7);
        const end=this.p.clone().add(this.escape);
        end.y=13;
        if (!clearFlight(this.p,end)) this.escape.setScalar(0);
      }
    };
    if (!aim && (this.phase==="lineup" || this.phase==="dive")) change("climb");
    if (this.phase==="circle") {
      this.goal.set(20*Math.cos(this.angle),13+2*Math.sin(this.angle*2),20*Math.sin(this.angle));
      if (aim && this.time>this.patience) {
        this.patience=3;
        this.bearing=this.lane;
        change("lineup");
      }
    }
    if (this.phase==="lineup" && aim) {
      // Approach from the open side of the hull. Commit to a fixed point at the call.
      const outward = new V(aim.x,0,aim.z*.62);
      if (outward.lengthSq()<1) outward.x=1;
      outward.normalize().applyAxisAngle(new V(0,1,0),this.bearing);
      this.goal.copy(aim).addScaledVector(outward,11);
      this.goal.y = Math.max(10,aim.y+6);
      if (this.p.distanceTo(this.goal)<1) {
        if (clearFlight(this.p,aim)) {
          this.goal.copy(aim);
          change("dive");
          return "call";
        }
        // The hull is in the way, so come straight in.
        this.bearing=0;
      }
    }
    if (this.phase==="climb") {
      this.goal.copy(this.p).addScaledVector(this.escape,Math.max(0,1-this.time*.65));
      this.goal.y=13;
      if (this.p.y>=12) change("circle");
    }
    const diving = this.phase==="dive";
    const speed = diving ? 20.4 : 13.2;
    const distance = this.p.distanceTo(this.goal);
    const desired = new V().subVectors(this.goal,this.p).setLength(speed);
    if (diving || this.phase==="climb") this.v.copy(desired);
    else this.v.lerp(desired,1-Math.exp(-5*dt));
    this.p.addScaledVector(this.v,Math.min(dt,distance/speed));
    if (diving && distance<=speed*dt) {
      change("climb");
      if (aim && this.p.distanceTo(aim)<1.25 && clearFlight(this.p,aim)) return "scratch";
    }
  }
}

const maxEagles = 24, wingspan = 5, returnDelay = 55;
// Mutant eagles arrive together. The next group waits until the last body has settled.
export class Eagles {
  flock:FlockMember[] = [];
  members:Eagle[] = [];
  remains:{p:T.Vector3; heading:T.Vector3}[] = [];
  readonly setting:GroupSetting;
  private enabled = false;

  constructor(setting:GroupSetting=enemyDefaults().eagles) {
    this.setting=setting;
    this.setEnabled(setting.enabled);
  }
  get live() { return this.members.filter(e=>e.hp); }
  spawn(size=groupSize(this.setting.size)) {
    const count=this.enabled ? Math.max(0,Math.min(size,maxEagles-this.live.length)) : 0;
    for (let i=0;i<count;i++) this.members.push(new Eagle(i,count));
    return count;
  }
  setEnabled(enabled:boolean) {
    if (enabled===this.enabled) return;
    this.enabled=enabled;
    this.members.length=this.remains.length=0;
    this.spawn();
  }
  // Consider only live birds, even when a spent eagle is still in view.
  proximity(segment:T.Line3, radius:number) {
    const point = new V();
    const near = (p:T.Vector3)=>segment.closestPointToPoint(p,true,point).distanceToSquared(p)<=radius*radius;
    return this.live.some(e=>near(e.p)) || this.flock.some(b=>!b.gone && near(b.p));
  }
  step(dt:number, feet?:T.Vector3, core?:ReturnType<typeof touchdown>) {
    const events = new Set<string>();
    for (const eagle of this.members) {
      const swept=eagle.hp && sweep(eagle,core,dt);
      if (swept==="landed") eagle.damage(eagle.hp);
      const event=swept ? undefined : eagle.step(dt,feet);
      if (event) events.add(event);
    }
    this.members=this.members.filter(e=>{
      if (e.hp || e.time<=returnDelay) return true;
      this.remains.push({p:e.p,heading:e.v});
      return false;
    });
    if (!this.members.length) this.spawn();
    // Keep wings from overlapping, except on the final approach.
    const loose=this.live.filter(e=>!e.flight && (e.phase==="circle" || e.phase==="climb"));
    const offset = new V();
    for (const [i,a] of loose.entries()) for (const b of loose.slice(i+1)) {
      const gap=offset.subVectors(a.p,b.p).length();
      if (gap>=wingspan) continue;
      if (gap<.01) offset.set(1,0,0);
      offset.setY(offset.y*.3).setLength(3*dt);
      a.p.add(offset);
      b.p.sub(offset);
    }
    return events.has("scratch") ? "scratch" : events.has("call") ? "call" : undefined;
  }
}

const fallen = {phase:"down",time:Infinity} as const;
export function birds(scene:T.Scene, setting?:GroupSetting) {
  const eagles = new Eagles(setting);
  const flock:FlockMember[] = eagles.flock = Array.from({length:24},(_,i)=>({
    p:new V(8+(i%6)*1.8,10+Math.sin(i)*1.4,-16+Math.floor(i/6)*2),
    v:new V(-5,0,Math.sin(i)),force:new V(),gone:0,retreat:0,
  }));
  let mesh = new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.84}),256);
  mesh.frustumCulled=false;
  scene.add(mesh);
  const pose = new T.Object3D(), base = new T.Object3D(), color = new T.Color();
  function part(c:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0,pitch=0) {
    pose.position.set(x,y,z);
    pose.rotation.set(pitch,0,roll);
    pose.scale.set(w,h,d);
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count,pose.matrix.premultiply(base.matrix));
    mesh.setColorAt(mesh.count++,color.setHex(c));
  }
  let t=0;
  const goal = new V();
  function draw(p:T.Vector3,v:T.Vector3,beat:number,eagle?:Pick<Eagle,"phase"|"time">,dead=false,falling=false) {
    const large=!!eagle;
    base.position.copy(p);
    base.rotation.set(-Math.atan2(v.y,Math.hypot(v.x,v.z))*(large ? .38 : .75),Math.atan2(v.x,v.z),0,"YXZ");
    if (dead) base.rotation.z=falling ? -1.1 : Math.PI;
    base.scale.setScalar(large?4:1);
    base.updateMatrix();
    const dark=0x282431, rust=0x774037, bone=0xe4d5ac;
    part(dark,0,0,0,.21,.19,.58);
    part(large?bone:dark,0,.075,.28,.2,.18,.23);
    part(large?bone:dark,0,.02,-.37,.31,.045,.25);
    const flap=dead ? -.12 : Math.sin(beat)*.52+.12;
    for (const side of [-1,1]) {
      const x = side*Math.cos(flap), y = Math.sin(flap);
      part(large?rust:dark,.32*x,.32*y,0,.57,.07,.29,side*flap);
      if (!eagle) continue;
      for (let j=0;j<6;j++) {
        const a=flap+.26*Math.cos(beat)-j*.035;
        const r=.32-j*.035;
        part(j%2?dark:0x453542, .55*x+side*r*Math.cos(a),.55*y+r*Math.sin(a),.12-j*.082,
          2*r,.044,.09,side*a);
      }
      part(0xb22218,side*.098,.11,.34,.05,.064,.14);
      part(0xffbb22,side*.117,.113,.37,.03,.032,.054);
      const reach=dead ? .02 : eagle.phase==="dive" ? .19 : .05+.14*Math.max(0,1-eagle.time*4)*Number(eagle.phase==="climb");
      part(0xbd7627,side*.09,-.1-reach/2,.04,.063,reach+.06,.08);
      for (let j=-1;j<=1;j++) {
        const toe=side*.09+j*.045;
        part(bone,toe,-.1-reach,.13,.03,.038,.21);
        part(dark,toe,-.134-reach,.236,.032,.085,.04,0,-.38);
        part(0x16121a,toe,-.182-reach,.226,.022,.03,.064,0,-.56);
      }
    }
    if (large) {
      part(0xe29b27,0,.05,.46,.14,.092,.19,0,.18);
      part(0x382328,0,-.012,.546,.085,.102,.06,0,.32);
      for (let j=0;j<4;j++) part(rust,0,.18-j*.022,.23-j*.087,.05,.155,.066,0,-.6);
    }
  }
  let peckDelay=0;
  function step(dt:number,feet?:T.Vector3,motion?:T.Matrix4,storm?:Pick<Storm,"distance"|"funnel">) {
    t+=dt;
    goal.set(18*Math.cos(t*.32),11+2*Math.sin(t*.6),17*Math.sin(t*.42));
    if (motion) {
      const rotation=new T.Matrix3().setFromMatrix4(motion);
      const yaw=Math.atan2(motion.elements[8],motion.elements[0]);
      for (const b of [...eagles.members,...flock]) {
        if (b.flight) {
          b.flight.velocity.applyMatrix3(rotation);
          b.flight.angle-=yaw;
        }
        b.p.applyMatrix4(motion);
        b.v.applyMatrix3(rotation);
      }
      for (const body of eagles.remains) {
        body.p.applyMatrix4(motion);
        body.heading.applyMatrix3(rotation);
      }
      for (const eagle of eagles.members) if (eagle.phase==="dive") eagle.goal.applyMatrix4(motion);
    }
    const core=touchdown(storm);
    const event=eagles.step(dt,feet,core);
    const live=flock.filter(b=>{
      if (!b.gone) {
        if (sweep(b,core,dt)==="landed") b.gone=40;
        return !b.gone;
      }
      b.flight=undefined;
      b.gone=Math.max(0,b.gone-dt);
      if (b.gone) return false;
      b.p.copy(goal).add(new V(0,4,-24));
      b.v.set(0,0,6);
      return true;
    });
    // Hysteresis keeps the flock together as it leaves the eagle to make a pass.
    const free=live.filter(b=>!b.flight);
    for (const eagle of eagles.members) {
      const range=eagle.angry ? 24 : 15;
      eagle.angry=!eagle.flight && !!eagle.hp && free.some(b=>b.p.distanceToSquared(eagle.p)<range*range);
    }
    const target=eagles.members.some(e=>e.angry) && feet ? feet.clone().add(new V(0,1.42,0)) : undefined;
    steer(free,target ?? goal);
    peckDelay=Math.max(0,peckDelay-dt);
    let peck=false;
    // Keep every landing in road space. Budget instances only for nearby bodies.
    const visible=eagles.remains.filter(body=>body.p.lengthSq()<150*150);
    const required=5*live.length+48*(eagles.members.length+visible.length);
    if (mesh.instanceMatrix.count<required) {
      const old=mesh;
      mesh=new T.InstancedMesh(old.geometry,old.material,required*2);
      mesh.frustumCulled=false;
      scene.remove(old);
      old.dispose();
      scene.add(mesh);
    }
    mesh.count=0;
    for (const [i,b] of live.entries()) {
      if (b.flight) { draw(b.p,b.v,t*21+i); continue; }
      b.retreat=Math.max(0,b.retreat-dt);
      const diving=target && !b.retreat && clearFlight(b.p,target);
      if (diving) {
        // Preserve some separation while the birds close on the player.
        b.force.multiplyScalar(.35).addScaledVector(new V().subVectors(target,b.p).normalize(),26);
      } else if (b.p.y<8 || target) {
        b.force.y+=28;
        if (target && !b.retreat) b.force.addScaledVector(new V().subVectors(target,b.p).setY(0).normalize(),10);
      }
      b.v.addScaledVector(b.force,dt).clampLength(3,diving ? 13 : 8);
      const next=b.p.clone().addScaledVector(b.v,dt);
      if (Math.min(b.p.y,next.y)>7 || clearFlight(b.p,next)) b.p.copy(next);
      else b.v.set(0,7,0);
      b.p.y=Math.max(roadHeight+.4,b.p.y);
      if (diving && b.p.distanceToSquared(target)<.85) {
        b.retreat=1.6+i%5*.19;
        b.v.set(Math.cos(i*2.4)*6,6,Math.sin(i*2.4)*6);
        if (!peckDelay) {
          peck=true;
          peckDelay=.85;
        }
      }
      if (Math.hypot(b.p.x,b.p.z)>85) b.p.set(i%6*2,12+i%3,-54+i*.8);
      draw(b.p,b.v,t*(target ? 21 : 15)+i);
    }
    for (const body of visible) draw(body.p,body.heading,0,fallen,true);
    for (const eagle of eagles.members) {
      eagle.wings+=dt*(eagle.phase==="climb" ? 9 : eagle.phase==="dive" ? 1.6 : 5);
      if (eagle.p.y>-5) draw(eagle.p,eagle.v,eagle.wings,eagle,!eagle.hp,!eagle.hp && !eagle.grounded);
    }
    mesh.instanceMatrix.needsUpdate=true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    return event ?? (peck ? "peck" : undefined);
  }
  mesh.count=0;
  return {step,eagles};
}
