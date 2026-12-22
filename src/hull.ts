import { Vector3 } from "three";
import { definitionOf } from "./definitions.ts";
import { exposed } from "./exposure.ts";
import { elevation, ridgeRise, rise } from "./model.ts";
import { roofDeck, tile, type Layout } from "./ship.ts";
import { solarRail, solarWidth } from "./solarGeometry.ts";
import { turretEntries } from "./walls.ts";

// The outside of a vehicle, read from its cells. Each side or top of an
// enclosed cell that meets the open air is a panel, joined to the panels that
// share an edge with it, around corners and from deck to deck.
export type Link = { to: Panel; via?: Vector3; length: number };
export type Panel = {
  id: number;
  deck: number; x: number; z: number; // The cell behind it.
  normal: Vector3;
  at: Vector3; // Where a crawling body rests.
  corners: Vector3[];
  offset: number;
  links: Link[];
  door?: string;
};
export type Point3 = { x: number; y: number; z: number };

const slope = 1.36/4.5, wallGap = .22;
const sides = [[1,0],[-1,0],[0,1],[0,-1]];

export class Hull {
  readonly panels: Panel[] = [];
  readonly doors: Panel[];
  private readonly plan: Layout;
  private readonly inside = new Set<string>();
  // The factory greenhouse has a pitched roof with a gangway along its ridge.
  private readonly ridged: boolean;
  private readonly fields = new Map<Panel, Float64Array>();

  constructor(plan: Layout) {
    this.plan = plan;
    this.ridged = tile(roofDeck,0,0,plan)==="walk";
    for (let deck=-1;deck<=2;deck++) for (let x=-8;x<=8;x++) for (let z=-12;z<=9;z++)
      if (!["void","walk","patio","road"].includes(tile(deck,x,z,plan)) && !exposed({deck,x,z}))
        this.inside.add([deck,x,z].join());
    const open = this.air();
    const { doors } = definitionOf(plan);
    const faces = new Map<string, number>();
    for (const key of this.inside) {
      const [deck,x,z] = key.split(",").map(Number);
      const covered = this.enclosed(deck+1,x,z);
      for (const [nx,nz] of sides) {
        if (!open.has([deck,x+nx,z+nz].join())) continue;
        if (nx && turretEntries.some(f=>f.deck===deck && f.x===x && f.z===z && f.x*nx>0)) continue;
        // Below the main deck only a wall that carries straight on down is
        // clear of the wheels and running gear.
        if (deck<0 && !(covered && open.has([0,x+nx,z+nz].join()))) continue;
        const top = (tx: number) => covered || deck<0 ? rise : this.top(deck,tx);
        const corner = (t: number, y: number) =>
          new Vector3(x+nx/2-nz*t,elevation(deck)+y,z+nz/2+nx*t);
        const upper = (t: number) => corner(t,top(x+nx/2-nz*t));
        for (const [row,y] of [.45,1.24].entries()) {
          const corners = row ? [corner(-.5,.95),corner(.5,.95),upper(.5),upper(-.5)]
            : [corner(-.5,0),corner(.5,0),corner(.5,.95),corner(-.5,.95)];
          const panel = this.add(deck,x,z,new Vector3(nx,0,nz),corners,wallGap);
          panel.at.y = elevation(deck)+y;
          if (row) panel.door = doors.find(d=>d.deck===deck &&
            (d.axis==="x" ? nx && d.z===z && Math.abs(d.x-x-nx/2)<.1 : nz && d.x===x && Math.abs(d.z-z-nz/2)<.1))?.name;
          faces.set([deck,x,z,nx,nz,row].join(),panel.id);
        }
      }
      if (deck<0 || covered || !open.has([deck+1,x,z].join())) continue;
      const pitched = this.ridged && deck===2;
      const corners = [[-.5,-.5],[-.5,.5],[.5,.5],[.5,-.5]].map(([dx,dz])=>
        new Vector3(x+dx,elevation(deck)+this.top(deck,x+dx),z+dz));
      const normal = corners[1].clone().sub(corners[0]).cross(corners[3].clone().sub(corners[0])).normalize();
      // Over the ridge it runs along the gangway.
      this.add(deck,x,z,normal,corners,!pitched ? -.11 : x ? .06 : elevation(roofDeck)-corners[0].y);
    }
    this.join();
    this.doors = this.panels.filter(p=>p.door);
  }
  private enclosed(deck: number, x: number, z: number) { return this.inside.has([deck,x,z].join()); }
  private top(deck: number, x: number) {
    return this.ridged && deck===2 ? 3.04-Math.max(.5,Math.abs(x))*slope : rise;
  }
  // Cells joined to the open air. A stairwell between decks is not.
  private air() {
    const found = new Set([[3,8,9].join()]);
    for (const key of found) {
      const [deck,x,z] = key.split(",").map(Number);
      for (const [dd,dx,dz] of [[1,0,0],[-1,0,0],...sides.map(s=>[0,...s])]) {
        const d = deck+dd, u = x+dx, v = z+dz;
        if (d>=-1 && d<=3 && Math.abs(u)<=9 && v>=-13 && v<=10 && !this.enclosed(d,u,v)) found.add([d,u,v].join());
      }
    }
    return found;
  }
  private add(deck: number, x: number, z: number, normal: Vector3, corners: Vector3[], offset: number) {
    const at = corners.reduce((sum,c)=>sum.addScaledVector(c,.25),new Vector3()).addScaledVector(normal,offset);
    const panel: Panel = { id:this.panels.length, deck, x, z, normal, at, corners, offset, links:[] };
    this.panels.push(panel);
    return panel;
  }
  // A platform or solar wing at deck level leaves no room to climb past it.
  private barred(a: Panel, b: Panel) {
    if (a.deck===b.deck || a.normal.y || b.normal.y) return false;
    const upper = a.deck>b.deck ? a : b, {deck,normal:n} = upper;
    const x = upper.x+n.x, z = upper.z+n.z;
    if (tile(deck,x,z,this.plan)!=="void") return true;
    return this.ridged && deck===2 && !!n.x && Math.abs(z-solarRail.z)<solarWidth/2+.5;
  }
  private join() {
    const edges = new Map<string, Panel[]>();
    const name = (v: Vector3) => v.toArray().map(n=>Math.round(n*1000)).join();
    for (const p of this.panels) p.corners.forEach((c,i)=>{
      const key = [name(c),name(p.corners[(i+1)%4])].sort().join("|");
      const old = edges.get(key);
      if (!old) edges.set(key,[p]);
      else {
        for (const q of old) if (!this.barred(p,q)) {
          const middle = c.clone().add(p.corners[(i+1)%4]).multiplyScalar(.5);
          this.connect(p,q,middle);
        }
        old.push(p);
      }
    });
    // Cut across the corner of four flush panels.
    const flush = (p: Panel) => p.links.map(l=>l.to).filter(q=>q.normal.dot(p.normal)>.999);
    const cuts: [Panel, Panel][] = [];
    for (const p of this.panels) {
      const shared = new Map<Panel, number>();
      for (const q of flush(p)) for (const r of flush(q)) if (r!==p) shared.set(r,(shared.get(r) ?? 0)+1);
      for (const [r,n] of shared) if (n===2 && r.id>p.id) cuts.push([p,r]);
    }
    for (const [p,q] of cuts) this.connect(p,q);
  }
  private connect(p: Panel, q: Panel, edge?: Vector3) {
    let via: Vector3 | undefined;
    const dot = p.normal.dot(q.normal);
    if (edge && dot<.999) {
      via = edge.clone();
      if (dot>.9) via.addScaledVector(p.normal,p.offset/2).addScaledVector(q.normal,q.offset/2);
      else {
        // Turn where both resting planes meet.
        const k = 1-dot*dot;
        via.addScaledVector(p.normal,(p.offset-dot*q.offset)/k).addScaledVector(q.normal,(q.offset-dot*p.offset)/k);
      }
    }
    const length = via ? p.at.distanceTo(via)+via.distanceTo(q.at) : p.at.distanceTo(q.at);
    p.links.push({to:q,via,length});
    q.links.push({to:p,via,length});
  }
  nearest(p: Point3) {
    let best = this.panels[0], gap = Infinity;
    for (const panel of this.panels) {
      const d = panel.at.distanceToSquared(p as Vector3);
      if (d<gap) {
        gap = d;
        best = panel;
      }
    }
    return best;
  }
  // Crawling distance from every panel to this one, shared by the whole swarm.
  distances(goal: Panel) {
    const known = this.fields.get(goal);
    if (known) return known;
    const field = new Float64Array(this.panels.length).fill(Infinity);
    field[goal.id] = 0;
    const queue = new Set([goal]);
    for (const p of queue) {
      queue.delete(p);
      for (const {to,length} of p.links) if (field[p.id]+length<field[to.id]-1e-9) {
        field[to.id] = field[p.id]+length;
        queue.add(to);
      }
    }
    this.fields.set(goal,field);
    return field;
  }
  private solid({x,y,z}: Point3) {
    const column = [Math.round(x),Math.round(z)] as const;
    if (this.ridged && y>=elevation(2)) return y<elevation(2)+this.top(2,x) && this.enclosed(2,...column);
    return this.enclosed(Math.floor(y/rise),...column);
  }
  // A leap through the open air, clear of the hull and of any platform above
  // or below. It can arc over the edge of one, but not come up through it.
  clear(from: Point3, to: Point3) {
    const steps = Math.ceil(Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z)/.1);
    const along = (t: number) => ({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t,z:from.z+(to.z-from.z)*t});
    for (let i=0;i<=steps;i++) if (this.solid(along(i/steps))) return false;
    for (let deck=0;deck<=roofDeck;deck++) {
      const t = (elevation(deck)-from.y)/(to.y-from.y);
      if (!(t>0 && t<1)) continue;
      const p = to.y>from.y ? from : along(t);
      if (tile(deck,Math.round(p.x),Math.round(p.z),this.plan)!=="void") return false;
    }
    return true;
  }
}

const hulls = new WeakMap<Layout, Hull>();
// Editor drafts change in place, but nothing crawls over those.
export function hullOf(plan: Layout) {
  let hull = hulls.get(plan);
  if (!hull) hulls.set(plan,hull = new Hull(plan));
  return hull;
}
