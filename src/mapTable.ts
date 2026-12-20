import * as T from "three";
import { branch, mainRoad, viewAt } from "./route.ts";
import type { Journey } from "./power.ts";

// North points right on the landscape paper. East points down.
const scale = 432 / -mainRoad.getPointAt(1).z;
function paper(p: T.Vector3) {
  return { x: 40 - p.z * scale, y: 152 + p.x * scale };
}

export function marker(distance: number, beatty: boolean) {
  if (!beatty) {
    const metres = T.MathUtils.euclideanModulo(distance * 1.8, 5000);
    return { x: 40 + 432 * metres / 5000, y: 152, heading: 0 };
  }
  const pose = viewAt(distance).invert();
  return {
    ...paper(new T.Vector3().setFromMatrixPosition(pose)),
    heading: Math.atan2(-pose.elements[8], pose.elements[10]),
  };
}

function chart(beatty: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 600;
  const c = canvas.getContext("2d")!;
  c.scale(2,2);
  c.fillStyle = "#efd8a6";
  c.fillRect(0,0,512,300);
  c.strokeStyle = "#c7b586";
  c.lineWidth = .6;
  for(let i=0;i<512;i+=24) {
    c.strokeRect(i,0,24,300);
    if(i<300) c.strokeRect(0,i,512,24);
  }
  c.strokeStyle = "#735534";
  c.lineWidth = 2;
  c.strokeRect(7,7,498,286);
  const ink = "#193e40";
  function label(text:string,x:number,y:number,size=14) {
    c.fillStyle = ink;
    c.font = "bold "+size+"px monospace";
    c.fillText(text,x,y);
  }
  function road(points: {x:number;y:number}[],color:string,width:number) {
    c.beginPath();
    for(const p of points) c.lineTo(p.x,p.y);
    c.strokeStyle = "#fff1cc";
    c.lineWidth = width+4;
    c.stroke();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  label(beatty?"US 95  /  BEATTY, NV":"HIGHWAY  /  5 KM",22,36,19);
  label("N →",440,37,21);
  if (beatty) {
    road(branch.getSpacedPoints(60).map(paper),ink,4);
    const junction = paper(branch.getPointAt(0));
    label("Airport Rd",junction.x+10,junction.y-62);
    road(mainRoad.getSpacedPoints(400).map(paper),"#a43721",8);
  } else {
    road([marker(0,false),{x:472,y:152}],"#a43721",8);
  }
  const km = beatty ? scale*1000/1.8 : 432/5;
  c.fillStyle=ink;
  c.fillRect(24,268,km,4);
  label("1 km",24,260);
  label(beatty?"© OpenStreetMap contributors":"REPEATING SECTION",250,273,13);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Cab faces +X. Build the miniature in paper pixels with height along +Z.
function dumpTruck() {
  const truck = new T.Group();
  const gold=0xffa514, dark=0x272931;
  const cube = new T.BoxGeometry();
  const tire = new T.CylinderGeometry(4,4,4,16);
  const materials = new Map<number,T.MeshStandardMaterial>();
  function part(x:number,y:number,z:number,w:number,d:number,h:number,color:number,geo:T.BufferGeometry=cube) {
    if(!materials.has(color)) materials.set(color,new T.MeshStandardMaterial({color,roughness:.7}));
    const mesh=new T.Mesh(geo,materials.get(color));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,d,h);
    truck.add(mesh);
  }
  part(0,0,5,38,17,4,dark);
  part(13,0,10,12,19,8,gold);
  part(14,0,14,10,18,6,0x164052);
  part(13,0,18,13,20,2,gold);
  part(20,0,6,2,20,3,0x848981);
  part(-7,0,9,26,21,4,0xb65a12);
  part(-7,0,11,22,17,1,0x613c29);
  for(const side of [-1,1]) {
    for(const x of [-15,-5,13]) part(x,side*10,4,1,1,1,dark,tire);
    part(-7,side*10,14,27,2,8,gold);
    part(-7+side*12,0,14,2,19,8,gold);
    part(19.5,side*6,10,1,4,2,0xfff6cc);
  }
  return truck;
}

export function mapTable(width:number,depth:number,beatty:boolean) {
  const face = new T.Mesh(new T.PlaneGeometry(width,depth),new T.MeshBasicMaterial({map:chart(beatty)}));
  face.rotation.x = -Math.PI/2;
  const truck = dumpTruck();
  truck.scale.setScalar(width/512);
  truck.userData.target = "map";
  face.add(truck);

  const canvas = document.querySelector<HTMLCanvasElement>("#chart")!;
  const scene = new T.Scene();
  const replica = face.clone();
  replica.rotation.x = 0;
  const sun = new T.DirectionalLight(0xfff6db,2.4);
  sun.position.set(-2,3,4);
  scene.add(replica,sun,new T.HemisphereLight(0xffffff,0xffe6bf,1.7));
  const camera = new T.OrthographicCamera(-width/2,width/2,depth*.46,-depth*.46,.1,4);
  camera.position.set(0,-.55,1);
  camera.lookAt(0,0,0);
  let renderer:T.WebGLRenderer|undefined;
  let last = NaN;
  function update(j:Journey) {
    const changed = last !== j.distance;
    if(changed) {
      last = j.distance;
      const p = marker(last,beatty);
      truck.position.set((p.x/512-.5)*width,(.5-p.y/300)*depth,.021);
      truck.rotation.z = -p.heading;
      const token = replica.children[0];
      token.position.set(truck.position.x,truck.position.y,0);
      token.rotation.copy(truck.rotation);
    }
    if(canvas.hidden || !canvas.closest("dialog")?.open) return;
    if(!renderer) {
      renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:true});
      renderer.setSize(1024,540,false);
    }
    renderer.render(scene,camera);
  }
  return {face,update};
}
