import { shelter, type Wind } from "./exposure.ts";
import type { Tire } from "./tires.ts";
import { Vector3 } from "three";
import type { CarSurface } from "./highway.ts";
import { highwayTileLength, roadHeight } from "./exterior.ts";
import { tornadoRadiusMetres, type vortex } from "./severe.ts";

export type Storm = {
  funnel?: ReturnType<typeof vortex>;
  distance: number;
  gust?: Wind;
  cars: CarSurface[];
  impact: (x: number) => void;
};

const radius = tornadoRadiusMetres / 1.8;
const inflow = radius + 29;

export function touchdown(storm?: Pick<Storm,"distance"|"funnel">) {
  const f = storm?.funnel;
  if (storm && f?.depth === 1 && f.power > 0)
    return { x: f.x / 1.8, z: storm.distance - f.y / 1.8, power: f.power };
}
type Core = ReturnType<typeof touchdown>;
// Whether the funnel would pick up anything standing there, or within `slack` of there.
export const seized = (core: Core, x: number, z: number, slack = 0) => !!core && Math.hypot(x - core.x, z - core.z) < radius + slack;
export type Flight = { lightning?: "fatal" | "survive"; age: number; angle: number; radius: number; velocity: Vector3 };
type Body = {
  x: number; y: number; z: number; yaw: number; flight?: Flight;
};

// Ground gusts compete with walking. Once captured, track the moving
// centre in polar coordinates until release, then conserve launch velocity.
export function wind(a: Body, core: Core, dt: number, attached=false) {
  if (!a.flight) {
    if (!core) return;
    const x = a.x - core.x, z = a.z - core.z, r = Math.hypot(x,z);
    if (r >= inflow) return;
    if (r > radius) {
      if (attached) return;
      const gust = dt * core.power * (inflow - r) / r;
      a.x -= gust * (.62*x + .93*z);
      a.z += gust * (.93*x - .62*z);
      return;
    }
    a.flight = { age: 0, angle: Math.atan2(z,x), radius: r, velocity: new Vector3() };
  }
  const f = a.flight;
  f.age += dt;
  a.yaw += dt * 5;
  if (!f.lightning && core && f.age < 2.6 && Math.hypot(a.x-core.x,a.z-core.z) < radius + 6) {
    // Limit linear speeds so outer victims sweep along the wedge without
    // jumping hundreds of metres toward the centre on their first frame.
    f.angle += dt * Math.min(3.2, 45/Math.max(1,f.radius)) * core.power;
    f.radius += Math.max(-18*dt,(8 - f.radius) * (1 - Math.exp(-3*dt)));
    const c = Math.cos(f.angle), s = Math.sin(f.angle);
    a.x = core.x + c*f.radius;
    a.z = core.z + s*f.radius;
    a.y += dt * 5 * core.power;
    f.velocity.set(19*c-14*s, 3, 19*s+14*c);
    return "orbit";
  }
  if (!f.lightning) f.age = Math.max(2.6,f.age);
  f.velocity.y -= 15*dt;
  a.x += f.velocity.x*dt;
  a.z += f.velocity.z*dt;
  a.y += f.velocity.y*dt;
  if (a.y <= roadHeight) {
    a.y = roadHeight;
    return "landed";
  }
  return "thrown";
}

export function projectile(core: NonNullable<Core>, angle: number, seed: number) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    p: new Vector3(core.x+7*c, roadHeight+1+seed*6, core.z+7*s),
    v: new Vector3(16*c-18*s, seed*6, 16*s+18*c).multiplyScalar(core.power),
    angle, color: seed < .5 ? 0xb08050 : 0x84939b,
  };
}

// Test in the vehicle frame, folding roadside geometry onto its repeating tile.
export function obstacle(p: Vector3, storm: Storm, tires: readonly Tire[]) {
  const h = p.y-roadHeight;
  if (h <= .12) return "ground";
  if (Math.abs(p.x)<5.6 && p.z>-10 && p.z<8) {
    if (shelter.some(b => p.x>=b.left-.15 && p.x<=b.right+.15 &&
        p.y>=b.bottom-.15 && p.y<=b.top+.15 && p.z>=b.front-.15 && p.z<=b.rear+.15) ||
        tires.some(t => p.x>=t.minX && p.x<=t.maxX && p.y<=t.maxY &&
          p.z>=t.minZ && p.z<=t.maxZ)) return "vehicle";
  }
  if (h < .78 && (Math.abs(p.x+11)<.38 || Math.abs(p.x-10.7)<.23)) return "rail";
  if (Math.abs(p.x)<11 || Math.abs(p.x)>17 || h>3.9) return;
  const z = p.z-storm.distance;
  const offset = (d:number) => Math.abs(d-highwayTileLength*Math.round(d/highwayTileLength));
  if (offset(z+42)<.24 && (h>1.5 ? Math.abs(p.x-14.5)<2.65 :
    Math.min(Math.abs(p.x-13),Math.abs(p.x-16))<.2)) return "sign";
  if (h<1.5) for (const car of storm.cars)
    if (h<car.y+.15 && Math.abs(p.x-car.x)<car.width/2+.15 &&
        offset(z-car.z)<car.length/2+.15) return "wreck";
}
