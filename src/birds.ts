import { touchdown, wind, type Flight, type Storm } from "./tornadoPhysics.ts";
import { roadHeight } from "./exterior.ts";
import * as T from "three";
import { shelter } from "./exposure.ts";
import { enemyDefaults, groupSize, type GroupSetting } from "./enemySettings.ts";

const V = T.Vector3;
type Bird = {p:T.Vector3; v:T.Vector3; force:T.Vector3};

// Accumulate all steering before integrating so no Crow sees tomorrow's flock.
export function steer(group:Bird[], goal:T.Vector3, predator?:T.Vector3) {
  const offset = new V(), alignment = new V(), cohesion = new V();
  for (const a of group) {
    const f = a.force.subVectors(goal,a.p).multiplyScalar(.48);
    alignment.setScalar(0);
    cohesion.setScalar(0);
    let count = 0;
    for (const b of group) {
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
export type Crow = Bird & {gone:number; retreat:number; flight?:Flight};
// An eagle's own Crows, unlike the wild ones, can be sent to attack.
export type Minion = Crow & {id:number; hp:number; phase:"escort"|"attack"};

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

// Eagles stand off beyond flak range, and come in no lower than this until their Crows are dead.
const standoff = {radius:48,height:27}, overhead = {radius:18,height:23};
const rallyRange = 14, summonDelay = 4, joinDelay = 2, scare = 3.5;

// Anyone out in the open. Eagles leave the guarded alone, but Crows do not.
export type Quarry = { victim: object; kind: "player"|"person"|"animal"; feet: T.Vector3; guarded?: boolean };
const swoop = 40.8, nestDelay = 25;
// The eagle's own height above its victim's feet, and seconds before it can lift them.
const clutch = {
  player: { height: 2.35, lift: Infinity }, // Until they run out of time to break free.
  person: { height: 2.35, lift: 3.5 },
  animal: { height: 1.8, lift: 1 },
};
const reachFor = (q:Quarry) => q.feet.clone().add(new V(0,clutch[q.kind].height,0));

export class Eagle {
  flight?:Flight;
  grounded=false;
  crows:Minion[] = [];
  // Whether the Crows have joined up and may attack.
  sent = false;

  p = new V();
  v = new V();
  goal = new V();
  escape = new V();
  phase: "standoff"|"circle"|"lineup"|"dive"|"grip"|"carry"|"nest"|"climb"|"down" = "standoff";
  time = 0;
  // Seconds spent at a safe distance since last under fire.
  calm = 0;
  angle = 0;
  readonly maxHp = 20;
  hp = this.maxHp;
  // Each member of a group attacks from its own side, a little after the last.
  private lane = 0;
  private bearing = 0;
  private patience = 3;
  private fled = false;
  // Who it is after, and then who it has in its talons.
  private target?:object;
  catch?:Quarry;

  readonly id:number; // Tells it from the others for as long as the world runs.
  private hatched=0;

  constructor(index=0,count=1,id=0) {
    this.id=id;
    this.angle = -.6+index*Math.min(.3,2*Math.PI/count);
    this.orbit(standoff);
    this.p.copy(this.goal);
    if (!index) return;
    this.p.y += index%3;
    const place = index%5;
    this.lane = Math.ceil(place/2)*(place%2 ? .55 : -.55);
    this.patience += 1.3*index;
  }

  private orbit({radius,height}:typeof standoff) {
    this.goal.set(radius*Math.cos(this.angle),height+2*Math.sin(this.angle*2),radius*Math.sin(this.angle));
  }

  // Any fire, even a near miss, drives the eagle back to a safe distance.
  flee() {
    this.calm=0;
    // It takes more than a near miss to make it give up a catch.
    if (!this.hp || this.phase==="standoff" || this.catch || this.phase==="nest") return;
    this.fled=true;
    if (this.phase==="climb") return;
    // Clear the hull before turning away.
    this.change(this.p.y<12 ? "climb" : "standoff");
  }

  get liftDelay() { return clutch[this.catch?.kind ?? "player"].lift; }
  get clutching() { return this.hp>0 && this.phase==="grip"; }
  // Shaken off, or hurt enough to drop what it holds.
  letGo() {
    if (!this.catch) return;
    this.catch=undefined;
    if (!this.hp || this.phase==="nest") return;
    this.fled=true;
    this.change("climb");
  }

  // Take off with whoever it holds.
  carryOff() {
    if (!this.clutching) return;
    this.p.copy(this.goal);
    this.change("carry");
    this.escape.set(this.p.x,0,this.p.z*.62);
    if (this.escape.lengthSq()<1) this.escape.set(1,0,0);
    this.escape.setLength(20);
    this.v.setLength(.1);
  }

  private change(phase:Eagle["phase"]) {
    this.phase=phase;
    this.time=0;
    if (phase==="standoff") {
      this.fled=false;
      this.calm=0;
      this.angle=Math.atan2(this.p.z,this.p.x);
    }
    if (phase==="climb") {
      // Bank tangentially along the hull as the talons retract.
      this.escape.set(-this.p.z,0,this.p.x).normalize().multiplyScalar(7);
      const end=this.p.clone().add(this.escape);
      end.y=13;
      if (!clearFlight(this.p,end)) this.escape.setScalar(0);
    }
  }

  private summon() {
    const outward=new V(this.p.x,0,this.p.z).normalize();
    const count=5+Math.floor(Math.random()*4);
    this.sent=false;
    this.crows=Array.from({length:count},(_,i)=>({
      id:++this.hatched,
      p:this.p.clone().addScaledVector(outward,18+Math.floor(i/3)*2).add(new V(i%3*1.6-1.6,1+Math.sin(i),i%3*1.6-1.6)),
      v:outward.clone().multiplyScalar(-8),force:new V(),gone:0,retreat:0,hp:1,phase:"escort",
    }));
  }

  damage(amount:number) {
    if (!this.hp) return false;
    this.hp = Math.max(0,this.hp-amount);
    if (this.hp) {
      // One already on its way up holds on until it is shot down.
      if (this.phase==="grip") this.letGo();
      else this.flee();
      return false;
    }
    this.catch=undefined;
    this.flight=undefined;
    this.phase = "down";
    // Start the spiral along the last flight heading, even after a steep dive.
    const yaw=Math.atan2(this.v.x,this.v.z);
    this.v.set(11*Math.sin(yaw),Math.max(-4,Math.min(0,this.v.y)),11*Math.cos(yaw));
    this.time = 0;
    return true;
  }

  step(dt:number, prey:readonly Quarry[]=[]) {
    this.time += dt;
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
    if (this.phase==="grip") {
      // The goal is where it holds them, which stays put until it lifts.
      this.p.lerp(this.goal,1-Math.exp(-14*dt));
      if (this.time<this.liftDelay) return;
      this.carryOff();
    }
    if (this.phase==="carry") {
      // Labor straight up, clear of the rails, then away.
      const away=this.escape.clone().multiplyScalar(T.MathUtils.smoothstep(this.time,.5,2.5)).setY(5);
      this.v.lerp(away,1-Math.exp(-3*dt));
      this.p.addScaledVector(this.v,dt);
      if (Math.hypot(this.p.x,this.p.z)<90) return;
      this.change("nest");
    }
    if (this.phase==="nest") {
      // Far out of sight and range.
      this.p.set(0,-1000,0);
      if (this.time<nestDelay) return;
      this.catch=undefined;
      this.p.x=1000; // Return the way it would after being outpaced.
    }
    // Re-enter ahead of a vehicle that has outpaced the bird.
    if (Math.hypot(this.p.x,this.p.z)>100) {
      this.p.set(22+12*this.lane,standoff.height,-60);
      this.fled=false;
      this.phase="standoff";
      this.angle=Math.atan2(this.p.z,this.p.x);
      this.time=0;
    }
    this.crows=this.crows.filter(c=>!c.gone);
    const open = prey.filter(q=>!q.guarded);
    if (this.phase==="circle") this.target = open.length ? open.reduce((a,b)=>
      b.feet.distanceToSquared(this.p)<a.feet.distanceToSquared(this.p) ? b : a).victim : undefined;
    const quarry = open.find(q=>q.victim===this.target);
    const aim = quarry && reachFor(quarry);
    if (!aim && (this.phase==="lineup" || this.phase==="dive")) this.change("climb");
    if (this.phase==="standoff") {
      this.angle += dt*10.6/standoff.radius;
      this.orbit(standoff);
      const safe=Math.hypot(this.p.x,this.p.z)>40 && this.p.y>22;
      this.calm=safe ? this.calm+dt : 0;
      if (!this.crows.length) {
        if (this.calm>summonDelay) {
          this.summon();
          this.calm=0;
        }
      } else if (this.calm>joinDelay && (this.sent || this.calm>9 ||
          this.crows.every(c=>c.p.distanceTo(this.p)<rallyRange))) {
        this.sent=true;
        this.change("circle");
      }
    }
    if (this.phase==="circle") {
      this.angle += dt*10.6/overhead.radius;
      this.orbit(overhead);
      // Stay up while any Crow lives to do the fighting.
      if (this.crows.length) this.time=0;
      else if (aim && this.time>this.patience) {
        this.patience=3;
        this.bearing=this.lane;
        this.change("lineup");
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
          this.change("dive");
          return "call";
        }
        // The hull is in the way, so come straight in.
        this.bearing=0;
      }
      // Give up on anyone the hull keeps covering.
      if (this.phase==="lineup" && this.time>10) this.change("climb");
    }
    if (this.phase==="climb") {
      this.goal.copy(this.p).addScaledVector(this.escape,Math.max(0,1-this.time*.65));
      this.goal.y=13;
      if (this.p.y>=12) this.change(this.fled ? "standoff" : "circle");
    }
    const diving = this.phase==="dive";
    const retreating = this.fled || (this.phase==="standoff" && !this.calm);
    const speed = diving ? swoop : retreating ? 18 : 13.2;
    const distance = this.p.distanceTo(this.goal);
    const desired = new V().subVectors(this.goal,this.p).setLength(speed);
    if (diving || this.phase==="climb") this.v.copy(desired);
    else this.v.lerp(desired,1-Math.exp(-5*dt));
    this.p.addScaledVector(this.v,Math.min(dt,distance/speed));
    if (diving && distance<=speed*dt) {
      if (quarry && aim && this.p.distanceTo(aim)<1.25 && clearFlight(this.p,aim)) {
        this.catch=quarry;
        this.change("grip");
        this.goal.copy(aim);
        this.v.setY(0);
        if (this.v.lengthSq()<.01) this.v.set(0,0,1);
        return "latch";
      }
      this.change("climb");
    }
  }
}

const maxEagles = 24, wingspan = 5, returnDelay = 55;
// Mutant eagles arrive together. The next group waits until the last body has settled.
export class Eagles {
  wild:Crow[] = [];
  members:Eagle[] = [];
  remains:{p:T.Vector3; heading:T.Vector3}[] = [];
  readonly setting:GroupSetting;
  private enabled = false;
  private hatched = 0;

  constructor(setting:GroupSetting=enemyDefaults().eagles) {
    this.setting=setting;
    this.setEnabled(setting.enabled);
  }
  get live() { return this.members.filter(e=>e.hp); }
  get minions() { return this.members.flatMap(e=>e.crows.filter(c=>!c.gone)); }
  // Every bird that can be shot from the sky, wild Crows included.
  get crows():(Crow | Minion)[] { return [...this.wild.filter(c=>!c.gone),...this.minions]; }
  spawn(size=groupSize(this.setting.size)) {
    const count=this.enabled ? Math.max(0,Math.min(size,maxEagles-this.live.length)) : 0;
    for (let i=0;i<count;i++) this.members.push(new Eagle(i,count,++this.hatched));
    return count;
  }
  setEnabled(enabled:boolean) {
    if (enabled===this.enabled) return;
    this.enabled=enabled;
    for (const e of this.members) e.catch=undefined;
    this.members.length=this.remains.length=0;
    this.spawn();
  }
  // Consider only live birds, even when a spent eagle is still in view.
  proximity(segment:T.Line3, radius:number) {
    const point = new V();
    const near = (p:T.Vector3)=>segment.closestPointToPoint(p,true,point).distanceToSquared(p)<=radius*radius;
    return this.live.some(e=>near(e.p)) || this.crows.some(b=>near(b.p));
  }
  // A shot along this segment scares off every eagle it passes closely.
  disturb(segment:T.Line3, margin=scare) {
    const point = new V();
    for (const e of this.live) {
      const along=segment.closestPointToPointParameter(e.p,true);
      segment.at(along,point);
      if (along>0 && point.distanceTo(e.p)<margin && clearFlight(segment.start,point)) e.flee();
    }
  }
  step(dt:number, prey:readonly Quarry[]=[], core?:ReturnType<typeof touchdown>) {
    const events = new Set<string>();
    for (const eagle of this.members) {
      const swept=eagle.hp && sweep(eagle,core,dt);
      if (swept==="landed") eagle.damage(eagle.hp);
      if (swept) eagle.letGo();
      // One victim has room for one pair of talons.
      const event=swept ? undefined : eagle.step(dt,prey.filter(q=>
        !this.members.some(e=>e!==eagle && e.catch?.victim===q.victim)));
      if (event) events.add(event);
    }
    this.members=this.members.filter(e=>{
      if (e.hp || e.time<=returnDelay) return true;
      this.remains.push({p:e.p,heading:e.v});
      return false;
    });
    if (!this.members.length) this.spawn();
    // Keep wings from overlapping, except on the final approach.
    const loose=this.live.filter(e=>!e.flight && ["standoff","circle","climb"].includes(e.phase));
    const offset = new V();
    for (const [i,a] of loose.entries()) for (const b of loose.slice(i+1)) {
      const gap=offset.subVectors(a.p,b.p).length();
      if (gap>=wingspan) continue;
      if (gap<.01) offset.set(1,0,0);
      offset.setY(offset.y*.3).setLength(3*dt);
      a.p.add(offset);
      b.p.sub(offset);
    }
    return events.has("latch") ? "latch" : events.has("call") ? "call" : undefined;
  }
}

// Every bird in the sky around one vehicle: the wild Crows, and the eagles with theirs.
export class Flock {
  readonly eagles:Eagles;
  readonly pecked = new Set<object>(); // Players struck this tick.
  time = 0;
  #goal = new V();
  #peckDelay = 0;
  constructor(setting?:GroupSetting) {
    this.eagles = new Eagles(setting);
    this.eagles.wild = Array.from({length:24},(_,i)=>({
      p:new V(8+(i%6)*1.8,10+Math.sin(i)*1.4,-16+Math.floor(i/6)*2),
      v:new V(-5,0,Math.sin(i)),force:new V(),gone:0,retreat:0,
    }));
  }
  // Move one group. Only a group with a target attacks.
  #fly(group:Crow[],dt:number,goal:T.Vector3,target?:T.Vector3,cruise=8) {
    let peck=false;
    steer(group.filter(b=>!b.flight),target ?? goal);
    for (const [i,b] of group.entries()) {
      if (b.flight) continue;
      b.retreat=Math.max(0,b.retreat-dt);
      const diving=target && !b.retreat && clearFlight(b.p,target);
      if (diving) {
        // Preserve some separation while the birds close on the player.
        b.force.multiplyScalar(.35).addScaledVector(new V().subVectors(target,b.p).normalize(),26);
      } else if (b.p.y<8 || (target && b.p.y<20)) {
        b.force.y+=28;
        if (target && !b.retreat) b.force.addScaledVector(new V().subVectors(target,b.p).setY(0).normalize(),10);
      }
      b.v.addScaledVector(b.force,dt).clampLength(3,diving ? 13 : cruise);
      const next=b.p.clone().addScaledVector(b.v,dt);
      if (Math.min(b.p.y,next.y)>7 || clearFlight(b.p,next)) b.p.copy(next);
      else b.v.set(0,7,0);
      b.p.y=Math.max(roadHeight+.4,b.p.y);
      if (diving && b.p.distanceToSquared(target)<.85) {
        b.retreat=1.6+i%5*.19;
        b.v.set(Math.cos(i*2.4)*6,6,Math.sin(i*2.4)*6);
        if (!this.#peckDelay) {
          peck=true;
          this.#peckDelay=.85;
        }
      }
      if (Math.hypot(b.p.x,b.p.z)>(cruise>8 ? 100 : 85)) b.p.set(i%6*2,12+i%3,-54+i*.8);
    }
    return peck;
  }
  // The ground slides and turns beneath the vehicle by `motion`.
  #slide(motion:T.Matrix4) {
    const {eagles}=this;
    const rotation=new T.Matrix3().setFromMatrix4(motion);
    const yaw=Math.atan2(motion.elements[8],motion.elements[0]);
    // One with a catch keeps pace with the truck, or the hull would run into it.
    for (const b of [...eagles.members.filter(e=>!e.catch),...eagles.wild,...eagles.members.flatMap(e=>e.crows)]) {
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
    // A dive keeps its aim on the deck, which moves with the truck.
  }
  // Only the wild Crows, for a copy of a server's world. The server says where the rest are.
  wander(dt:number,storm:Pick<Storm,"distance"|"funnel">) { this.#fly(this.#calm(dt,touchdown(storm)),dt,this.#goal); }
  #calm(dt:number,core:ReturnType<typeof touchdown>) {
    const goal=this.#goal, t=this.time;
    goal.set(18*Math.cos(t*.32),11+2*Math.sin(t*.6),17*Math.sin(t*.42));
    return this.eagles.wild.filter(b=>{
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
  }
  step(dt:number,prey:readonly Quarry[]=[],motion?:T.Matrix4,storm?:Pick<Storm,"distance"|"funnel">) {
    const {eagles,pecked}=this;
    this.time+=dt;
    if (motion) this.#slide(motion);
    const core=touchdown(storm);
    const event=eagles.step(dt,prey,core);
    const calm=this.#calm(dt,core);
    this.#peckDelay=Math.max(0,this.#peckDelay-dt);
    pecked.clear();
    let peck=this.#fly(calm,dt,this.#goal);
    for (const eagle of eagles.members) {
      for (const c of eagle.crows) if (sweep(c,core,dt)==="landed") c.gone=40;
      if (eagle.hp) {
        // Crows mob the nearest player if they can, or else whoever is nearest.
        const nearest=(from:readonly Quarry[])=>from.reduce<Quarry|undefined>((a,b)=>
          a && a.feet.distanceToSquared(eagle.p)<=b.feet.distanceToSquared(eagle.p) ? a : b,undefined);
        const mobbed=eagle.sent && !eagle.flight && eagle.phase!=="nest" ?
          nearest(prey.filter(q=>q.kind==="player")) ?? nearest(prey) : undefined;
        const target=mobbed?.feet.clone().add(new V(0,mobbed.kind==="animal" ? .5 : 1.42,0));
        for (const c of eagle.crows) c.phase=target ? "attack" : "escort";
        const struck=this.#fly(eagle.crows.filter(c=>!c.gone),dt,target ?? eagle.p,target,15);
        if (struck && mobbed?.kind==="player") {
          peck=true;
          pecked.add(mobbed.victim);
        }
      } else {
        // Without their eagle the Crows scatter and are gone.
        for (const c of eagle.crows) {
          c.phase="escort";
          if (eagle.time>12) c.gone=40;
        }
        this.#fly(eagle.crows.filter(c=>!c.gone),dt,new V(70*Math.cos(eagle.angle),45,70*Math.sin(eagle.angle)));
      }
    }
    return event ?? (peck ? "peck" : undefined);
  }
}
