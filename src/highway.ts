import {inLot,roadside} from "./roadside.ts";
import {Obstacles,sceneryRandom} from "./obstacles.ts";
import * as T from "three";
import { Parts } from "./model.ts";
import {highwayTileLength as length} from "./exterior.ts";
const rock = new T.IcosahedronGeometry(1, 0);
const tire = new T.CylinderGeometry(1, 1, 1, 10);
export type CarFootprint = {x:number;z:number;width:number;length:number};
export type CarSurface = CarFootprint & {y:number};
export const tileOffset=(distance:number)=>T.MathUtils.euclideanModulo(distance+length/2,length)-length/2;
export const tileLength=length;
function landscape(cars:CarSurface[],footprints:CarFootprint[],obstacles:Obstacles) {
  const p = new Parts(),
    b = p.box.bind(p);
  const rand = sceneryRandom();
  b(0, -0.26, 0, 440, 0.45, length, 0xc0985f);
  // Separated carriageways. Keep the whole near roadway clear for the hauler.
  for (const road of [0, -28]) {
    b(road, -0.06, 0, 21, 0.16, length, 0x615f62);
    for (const s of [-1, 1]) {
      b(
        road + s * 8.8,
        0.032,
        0,
        0.12,
        0.016,
        length,
        s === -1 ? 0xe9b044 : 0xece9d9,
      );
      for (let j = -10; j < 10; j++) {
        b(road + s * 2.94, 0.033, j * 8 + 2, 0.13, 0.02, 3.3, 0xf0e6d4);
        b(road + s * 10, 0.03, j * 8 + 4, 0.42, 0.02, 7.9, 0x827773);
      }
    }
    for (let i = 0; i < 105; i++)
      b(
        road + rand() * 19 - 9.5,
        0.028,
        rand() * 158 - 79,
        rand() * 0.22,
        0.009,
        0.15 + rand() * 2,
        i % 3 ? 0x726b69 : 0x504e50,
      );
  }
  for (let j = -20; j < 20; j++) {
    // Leave a broad crossing through both rows of barriers and parked cars.
    const z=j*4+2;
    if(Math.abs(z)<32) continue;
    for(const x of [-12,12]) obstacles.add(x,z,1,x,z+4*Math.sign(z));
    b(-12, 0.26, j * 4 + 2, 0.42, 0.6, 3.95, 0xb4a791);
    b(-12, 0.08, j * 4 + 2, 0.76, 0.22, 3.95, 0x998d79);
    b(12, 0.24, j * 4 + 2, 0.1, 0.57, 0.13, 0x645244);
    b(12, 0.49, j * 4 + 2, 0.12, 0.19, 4, 0x9a9083);
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 9; j++) {
      const x = s * (s<0 ? 80+rand()*84 : 50+rand()*106);
      const z=rand()*160-80, w=rand()*14+7, h=rand()*7+2, d=rand()*14+7;
      if(inLot(x,z,Math.max(w,d))) continue;
      obstacles.add(x,z,Math.max(w,d));
      b(
        x,
        0,
        z,w,h,d,
        j % 2 ? 0x986954 : 0x93776d,
        0,
        rock,
      );
    }
    for (let j = 0; j < 420; j++) {
      let x = (11.3 + rand() * 43) * s;
      if (x < -17 && x > -39) x -= 23;
      const z = rand() * 160 - 80,
        h = rand() * 0.44 + 0.09;
      if(inLot(x,z,h)) continue;
      b(
        x,
        0.04,
        z,
        h * 2,
        h * 0.58,
        h * 1.6,
        [0x96813d, 0xa36f3d, 0xddaf57, 0x7d7c45][j % 4],
        0,
        rock,
      );
      if (j % 4 === 0)
        for (const a of [-1, 0, 1])
          b(x + 0.12 * a, h * 0.48, z, 0.05, h, 0.06, 0xf6ca70, -a * 0.4);
    }
    for (let j = 0; j < 24; j++) {
      if (rand() < 0.23) continue;
      const x = (12.6 + rand() * 3) * s,
        z = j * 6.5 - 75 + rand() * 2;
      if(Math.abs(z)<34) continue;
      const paint = [
        0x8c4029, 0xb66e3e, 0xb6a082, 0x6a7972, 0x684338, 0x985230,
      ][j % 6];
      const h = 0.47 + rand() * 0.24,
        l = 2.9 + rand() * 1.25;
      obstacles.add(x,z,l/2);
      footprints.push({x,z,width:1.72,length:l});
      cars.push({x,y:.85+h*.46,z:z+.13,width:1.63,length:2.04});
      for(const side of [-1,1]){
        const span=l/2-1.02-side*.13;
        cars.push({x,y:.7,z:z+side*(l/2-span/2),width:1.72,length:span});
      }
      b(x, 0.42, z, 1.72, 0.56, l, paint);
      b(x, 0.8, z + 0.13, 1.53, h, 1.9, 0x322c2a);
      b(x, 0.8 + h * 0.46, z + 0.13, 1.63, 0.1, 2.04, paint);
      for (const a of [-1, 1]) {
        b(x, 0.43, z + (a * l) / 2, 1.59, 0.16, 0.09, 0x554336);
        for (const e of [-1, 1]) {
          b(
            x + a * 0.84,
            0.24,
            z + e * l * 0.32,
            0.34,
            0.24,
            0.34,
            0x2e2b28,
            Math.PI / 2,
            tire,
          );
          b(x + a * 0.77, 0.82, z + 0.13 + e * 0.89, 0.09, h, 0.12, paint);
          b(x + a * 0.87, 0.46, z + e * 0.75, 0.045, 0.24, 0.5, 0x813e24);
          b(x + a * 0.61, 0.57, z + e * l * 0.5, 0.28, 0.14, 0.05, 0xc6ab86);
        }
      }
    }
  }
  return p.finish();
}
function sign() {
  const c = document.createElement("canvas");
  c.width = 768;
  c.height = 320;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#20584d";
  ctx.fillRect(0, 0, 768, 320);
  ctx.strokeStyle = ctx.fillStyle = "#f2e8cb";
  ctx.lineWidth = 9;
  ctx.strokeRect(9, 9, 750, 302);
  ctx.font = "bold 80px sans-serif";
  ctx.fillText("WEST     I-80", 64, 115);
  ctx.font = "bold 88px sans-serif";
  ctx.fillText("CHEYENNE  ↑", 64, 244);
  for (let i = 0; i < 950; i++) {
    ctx.fillStyle = i % 2 ? "#462f2488" : "#cd916555";
    ctx.fillRect(
      Math.random() * 768,
      Math.random() * 320,
      Math.random() * 8,
      Math.random() * 10,
    );
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  const panel = new T.Mesh(
    new T.BoxGeometry(5, 2, 0.13),
    new T.MeshStandardMaterial({ map }),
  );
  panel.position.set(14.5, 2.7, -42);
  return panel;
}
const posts = [13, 16];
// The scenery and everything solid in it. This needs no browser, so a server
// uses it to know what is in the way.
export function terrain(cars:CarSurface[],footprints:CarFootprint[],obstacles:Obstacles) {
  const land = landscape(cars,footprints,obstacles), buildings = roadside();
  for (const x of posts) obstacles.add(x,-42,.2);
  obstacles.roadside=buildings.near;
  return {land,buildings};
}
export function highway(scene: T.Scene,cars:CarSurface[],footprints:CarFootprint[],obstacles:Obstacles) {
  const {land,buildings} = terrain(cars,footprints,obstacles),
    marker = sign();
  land.traverse(
    (o) =>
      (o.receiveShadow =
        o instanceof T.InstancedMesh && o.geometry.type === "BoxGeometry"),
  );
  land.add(marker);
  for (const x of posts) {
    const pole = new T.Mesh(
      new T.BoxGeometry(0.12, 3, 0.1),
      new T.MeshStandardMaterial({ color: 0x665446 }),
    );
    pole.position.set(x, 1.5, -42);
    land.add(pole);
  }
  const tiles = [land, land.clone(), land.clone()];
  scene.add(...tiles);
  const shadows = new T.Group();
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!,
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#100914ef");
  g.addColorStop(0.65, "#160e16aa");
  g.addColorStop(1, "#17152300");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(18, 31),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -4.37;
  shadows.add(shadow);
  scene.add(shadows);
  const ground=new T.Mesh(new T.PlaneGeometry(800,800),new T.MeshLambertMaterial({color:0xc0985f}));
  ground.rotation.x=-Math.PI/2;
  ground.position.y=-4.52;
  scene.add(ground);
  const shown:T.Group[]=[];
  const roadway=new T.Group();
  roadway.add(...tiles);
  scene.add(roadway);
  const surfaces=[...cars,...footprints].map(item=>({item,x:item.x,z:item.z}));
  // The scenery follows whoever is looking, who may have walked a long way from the truck.
  return (distance:number,j:import("./power.ts").Journey,viewer?:{x:number;z:number}) => {
    roadway.rotation.y=j.yaw+(j.reversed ? Math.PI : 0);
    roadway.position.set(-j.lateral,0,0).applyAxisAngle(T.Object3D.DEFAULT_UP,roadway.rotation.y);
    for(const {item,x,z} of surfaces) {
      item.x=(x-j.lateral)*(j.reversed ? -1 : 1);
      item.z=j.reversed ? -z : z;
    }
    ground.position.x=viewer?.x??0;
    ground.position.z=viewer?.z??0;
    const along=viewer ? viewer.x*Math.sin(roadway.rotation.y)+viewer.z*Math.cos(roadway.rotation.y) : 0;
    // Stretches of map are numbered from the start of the journey, backward along the road.
    const near=Math.round((along-distance)/length);
    tiles.forEach((g,i)=>{
      const index=near+i-1;
      g.position.set(0,-4.47,index*length+distance);
      const {group}=buildings.stretch(index);
      if(shown[i]!==group) {
        shown[i]?.removeFromParent();
        roadway.add(shown[i]=group);
      }
      group.position.copy(g.position);
    });
    return roadway.quaternion;
  };
}
