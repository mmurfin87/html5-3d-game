import {drape,type Land} from "./relief.ts";
import type {Obstacles} from "./obstacles.ts";
import {interstateClearance,mapMetres} from "./worldScale.ts";
import * as T from "three";
import type {roads} from "./route.ts";
type Road=typeof roads[number];
export const metre=1/mapMetres, slab=1.5*metre, level=interstateClearance*metre+slab;
type Section={a:number;b:number;lanes:number;layer:number};
type Profile={sections:Section[];lift:(at:number)=>number};

// Approach distances propagate through shared nodes, never through a
// geometric crossing. A cubic transition peaks at a 6% approach grade.
export function profiles(network:Road[]){
  const result=new Map<number,Profile>();
  const edges:{a:string;b:string;length:number}[]=[];
  const sources=[new Map<string,number>(),new Map<string,number>()];
  for(const road of network){
    const encoded=road.way.tags.sections;
    if(!encoded) continue;
    const lengths=road.curve.getLengths(), points=road.way.points;
    const at=(i:number)=>lengths[Math.round(i*(lengths.length-1)/(points.length-1))];
    const sections:Section[]=JSON.parse(encoded).map(([i,j,lanes,layer]:number[])=>{
      if(layer) for(let k=i;k<=j;k++) sources[layer-1].set(points[k][0],0);
      return {a:at(i),b:at(j),lanes,layer};
    });
    const first=sections[0].a,last=sections.at(-1)!.b;
    const nodes=points.map(([id],i)=>({id,d:at(i)})).filter(n=>n.d>=first && n.d<=last);
    for(let i=1;i<nodes.length;i++) edges.push({a:nodes[i-1].id,b:nodes[i].id,length:nodes[i].d-nodes[i-1].d});
    result.set(road.index,{sections,lift(d){
      if(d<first || d>last) return 0;
      let lo=0,hi=nodes.length-1;
      while(hi-lo>1){
        const mid=(lo+hi)>>1;
        if(nodes[mid].d<d) lo=mid; else hi=mid;
      }
      let y=0;
      for(const [i,dist] of sources.entries()){
        const h=level*(i+1);
        const left=dist.get(nodes[lo].id)??Infinity,right=dist.get(nodes[hi].id)??Infinity;
        const gap=left===0 && right===0 ? 0 : Math.min(left+d-nodes[lo].d,right+nodes[hi].d-d);
        y=Math.max(y,h*(1-T.MathUtils.smoothstep(gap,0,h*25)));
      }
      return y;
    }});
  }
  for(const dist of sources){
    let changed=true;
    while(changed){
      changed=false;
      for(const {a,b,length} of edges){
        const x=dist.get(a)??Infinity,y=dist.get(b)??Infinity;
        if(x+length<y){dist.set(b,x+length);changed=true;}
        if(y+length<x){dist.set(a,y+length);changed=true;}
      }
    }
  }
  return result;
}

export function halfWidth(lanes:number){
  return (lanes*3.65+2.4)*metre/2;
}

// Build the local road cross sections in map coordinates. Like the streets,
// all faces are split and draped against the same USGS grid afterwards.
export function interchange(world:T.Group,network:Road[],grades:Map<number,Profile>,height:Land["height"],obstacles:Obstacles,mode:"all"|"fixtures"|import("./streamRoads.ts").Ranges="all"){
  const ranges=typeof mode==="string"?undefined:mode;
  const batches=new Map<number,number[]>();
  const concrete=0xb5aca0,edge=0xe4dfcf,asphalt=0x47484b;
  function quad(color:number,a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3){
    if(mode==="fixtures") return;
    if(!batches.has(color)) batches.set(color,[]);
    const out=batches.get(color)!;
    for(const p of [a,b,c,a,c,d]) out.push(p.x,p.y,p.z);
  }
  const decks:{p:T.Vector3;half:number;lift:number}[]=[];
  const supports:{p:T.Vector3;lift:number;angle:number;half:number}[]=[];
  for(const [index,g] of grades){
    const selected=ranges?.get(index);
    if(ranges && !selected) continue;
    const road=network[index],curve=road.curve,length=curve.getLength();
    function slice(at:number){
      const p=curve.getPointAt(at/length),t=curve.getTangentAt(at/length);
      const lift=g.lift(at);
      return {p,lift,angle:Math.atan2(-t.x,-t.z),point:(x:number,y:number)=>
        new T.Vector3(p.x-t.z*x,lift+.04+y,p.z+t.x*x)};
    }
    for(const [k,{a,b,lanes,layer}] of g.sections.entries()){
      if(selected && !selected.some(([lo,hi])=>lo<b && hi>a)) continue;
      const half=halfWidth(lanes),n=Math.ceil((b-a)/1.6);
      function widthAt(d:number) {
        const before=g.sections[k-1],after=g.sections[k+1];
        const taper=Math.min(15,(b-a)/2);
        if(before && d-a<taper) return T.MathUtils.lerp((halfWidth(before.lanes)+half)/2,half,(d-a)/taper);
        if(after && b-d<taper) return T.MathUtils.lerp((halfWidth(after.lanes)+half)/2,half,(b-d)/taper);
        return half;
      }
      let prev=slice(a),previousWidth=widthAt(a);
      for(let i=1;i<=n;i++){
        const at=T.MathUtils.lerp(a,b,i/n),cur=slice(at);
        const width=widthAt(at);
        // Keep the original continuous sampling phase across tile changes.
        const mid=a+(b-a)*(i-.5)/n;
        if(selected && !selected.some(([lo,hi])=>mid>=lo && mid<hi)){
          prev=cur;previousWidth=width;continue;
        }
        const ribbon=(color:number,x:number,y:number,u:number,v:number)=>
          mode!=="fixtures" &&
          quad(color,prev.point(x*previousWidth/half,y),prev.point(u*previousWidth/half,v),
            cur.point(u*width/half,v),cur.point(x*width/half,y));
        ribbon(asphalt,-half,0,half,0);
        for(const side of [-1,1]){
          const x=side*half,line=x-side*.53;
          ribbon(side<0?0xeeb646:edge,line-.05,.015,line+.05,.015);
          if(cur.lift>.12 || prev.lift>.12){
            const inside=x-side*.18;
            ribbon(concrete,x,0,x,-slab);
            ribbon(0x8e867c,x,-slab,inside,-slab-.22);
            ribbon(edge,x,.53,inside,.53);
            ribbon(concrete,inside,.53,inside,0);
            ribbon(concrete,x,0,x,.53);
          }
        }
        if(at%(12*metre)<3.5*metre) for(let lane=1;lane<lanes;lane++){
          const x=(lane-lanes/2)*3.65*metre;
          ribbon(edge,x-.045,.02,x+.045,.02);
        }
        if(!ranges) decks.push({p:cur.p,half:width,lift:cur.lift});
        if(cur.lift>.12 || prev.lift>.12){
          ribbon(0x645f5b,half,-slab,-half,-slab);
          for(let j=1;j<=lanes;j++){
            const x=half*((2*j-1)/lanes-1);
            ribbon(0x796f64,x,-slab,x,0);
          }
          if(cur.lift>slab){
            if(!ranges) obstacles.span(cur.p.x,cur.p.z,cur.angle,width,cur.lift-slab,cur.lift);
            // Soft contact shade where the sun shadow map is out of range.
            const ground=(s:typeof cur,x:number)=>s.point(x,.035-s.lift);
            quad(0,ground(prev,-previousWidth),ground(prev,previousWidth),ground(cur,width),ground(cur,-width));
            if(!ranges && cur.lift>1.6) supports.push({p:cur.p,lift:cur.lift,angle:cur.angle,half:width});
          } else if(!layer){
            for(const x of [-half,half]) ribbon(concrete,x,-slab,x,-cur.lift-.1);
          }
        }
        prev=cur;previousWidth=width;
      }
    }
    const tags=road.way.tags;
    if(!ranges && tags.destination && road.kind==="motorway_link" && typeof document!=="undefined"){
      const sign=document.createElement("canvas");
      if(!sign.getContext) continue;
      sign.width=512;sign.height=144;
      const c=sign.getContext("2d")!;
      c.fillStyle="#0d654e";c.fillRect(0,0,512,144);
      c.strokeStyle="white";c.lineWidth=6;c.strokeRect(5,5,502,134);
      c.textAlign="center";c.fillStyle="white";c.font="bold 45px sans-serif";
      c.fillText(tags.destination.split(";")[0],256,62,480);
      c.fillText(tags["destination:ref"] || "↑",256,118,480);
      const tex=new T.CanvasTexture(sign);tex.colorSpace=T.SRGBColorSpace;
      const board=new T.Mesh(new T.PlaneGeometry(4,1.125),new T.MeshBasicMaterial({map:tex}));
      const s=slice(Math.min(length*.3,10)),p=s.point(halfWidth(g.sections[0].lanes)+2.5,0);
      const y=height(p.x,p.z)+p.y;
      board.position.set(p.x,y+2,p.z);board.rotation.y=s.angle;
      const post=new T.Mesh(new T.BoxGeometry(.08,2,.08),new T.MeshLambertMaterial({color:concrete}));
      post.position.set(p.x,y+1,p.z);world.add(board,post);
    }
  }
  // Never plant a pier in a lower carriageway.
  const pierMaterial=new T.MeshLambertMaterial({color:concrete});
  let last:T.Vector3|undefined;
  for(const {p,lift,angle,half} of supports){
    if(last && last.distanceToSquared(p)<17**2) continue;
    if(decks.some(d=>d.lift<lift-.8 && p.distanceToSquared(d.p)<(d.half+.9)**2)) continue;
    last=p;
    const h=lift-slab,base=height(p.x,p.z);
    for(const [w,y,t] of [[1.1,h/2,h],[half*1.6,h-.23,.46]]){
      const pier=new T.Mesh(new T.BoxGeometry(w,t,.94),pierMaterial);
      pier.position.set(p.x,base+y,p.z);pier.rotation.y=angle;
      pier.castShadow= pier.receiveShadow=true;
      world.add(pier);
    }
    obstacles.span(p.x,p.z,angle,.6,0,lift);
  }
  for(const [color,positions] of batches){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    const mesh=new T.Mesh(drape(geometry,new T.Matrix4(),height),
      color===0 ? new T.MeshBasicMaterial({color:0x161321,transparent:true,opacity:.34,depthWrite:false,side:T.DoubleSide}) :
      new T.MeshLambertMaterial({color,side:T.DoubleSide,polygonOffset:true,polygonOffsetUnits:color===asphalt?-4:-7}));
    mesh.castShadow=mesh.receiveShadow=color!==0;
    world.add(mesh);
  }
}
