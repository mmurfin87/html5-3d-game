import * as T from "three";
import type {Deposit} from "./snow.ts";

// A rolling mask in landscape coordinates. Keep a margin beyond the horde's
// spawn/despawn limits so scrolling never copies a trail onto new terrain.
const resolution=8, width=144*resolution, height=224*resolution;
export class GroundTracks {
  private pixels=new Uint8Array(width*height);
  private words=new Uint32Array(this.pixels.buffer);
  texture=new T.DataTexture(this.pixels,width,height,T.RedFormat);
  mapping=new T.Vector4(1/144,1/224,.5,.5);
  private origin=0;
  private ground?:Deposit;
  private mass=0;
  private dirty=false;
  private fade=0;
  private cursor=0;

  // Spread small snowfall updates across eight ticks. Finish before moving
  // the buffer so no row is processed twice during a highway tile shift.
  private fadeRows(end:number){
    for(let w=this.cursor;w<end;w++){
      if(!this.words[w]) continue;
      for(let i=w*4;i<w*4+4;i++) this.pixels[i]=Math.max(0,this.pixels[i]-this.fade);
    }
    this.cursor=end;
    if(end===this.words.length){
      this.fade=this.cursor=0;
      this.dirty=true;
    }
  }
  private elapsed=0;
  private strides=new WeakMap<object,number>();

  constructor(){
    this.texture.magFilter=this.texture.minFilter=T.LinearFilter;
    this.texture.needsUpdate=true;
  }

  update(ground:Deposit,distance:number,dt:number){
    const shift=Math.trunc((distance-this.origin)/16)*16;
    const reset=ground!==this.ground || (!ground.mass && this.mass>0) || Math.abs(shift)>=224;
    if(!reset && !ground.mass) return;
    if(reset){
      this.fade=this.cursor=0;
      this.pixels.fill(0);
      this.strides=new WeakMap();
    } else if(shift){
      if(this.fade) this.fadeRows(this.words.length);
      const offset=shift*resolution*width;
      if(offset>0){
        this.pixels.copyWithin(offset,0);
        this.pixels.fill(0,0,offset);
      } else {
        this.pixels.copyWithin(0,-offset);
        this.pixels.fill(0,this.pixels.length+offset);
      }
    }
    this.origin+=shift;
    this.mapping.w=.5-(distance-this.origin)/224;
    // Roughly four centimetres of new powder bury a fresh print.
    const fade=Math.round((ground.mass-this.mass)*64);
    if(!reset && fade>0){
      if(this.fade) this.fadeRows(this.words.length);
      if(fade>=255) this.pixels.fill(0);
      else this.fade=fade;
    }
    if(this.fade) this.fadeRows(this.cursor+this.words.length/8);
    this.ground=ground;
    if(reset || fade!==0 || !this.mass) this.mass=ground.mass;
    this.elapsed+=dt;
    if(reset || shift || fade>=255 || (this.dirty && this.elapsed>=.08)){
      this.texture.needsUpdate=true;
      this.elapsed=0;
      this.dirty=false;
    }
  }

  step(actor:{x:number;z:number},dx:number,dz:number,crawling=false){
    if(!this.ground?.mass) return;
    const travel=Math.hypot(dx,dz);
    if(!travel || travel>.5) return;
    const stride=this.strides.get(actor) ?? .01;
    const side=Math.sign(stride);
    const left=Math.abs(stride)-travel;
    this.strides.set(actor,left>0 ? side*left : -side*Math.max(.001,left+(crawling ? .13 : .36)));
    if(left>0) return;
    const sin=dx/travel,cos=dz/travel;
    const offset=crawling ? 0 : side*.085;
    const x=(actor.x+offset*cos)*resolution+width/2;
    const z=(actor.z-offset*sin)*resolution+height*this.mapping.w;
    const radius=crawling ? 1.65 : .8;
    for(let j=Math.floor(z)-3;j<=z+3;j++) for(let i=Math.floor(x)-3;i<=x+3;i++){
      if(i<0 || i>=width || j<0 || j>=height) continue;
      const u=((i+.5-x)*cos-(j+.5-z)*sin)/radius;
      const v=((i+.5-x)*sin+(j+.5-z)*cos)/1.35;
      const strength=Math.min(1,1.45-u*u-v*v);
      if(strength<=0) continue;
      const k=j*width+i;
      this.pixels[k]=Math.max(this.pixels[k],255*strength);
    }
    this.dirty=true;
  }
}
