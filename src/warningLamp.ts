// Acknowledgement belongs to one uninterrupted alert, not each radar return.
export class WarningLamp {
  private start?:number;
  private active=false;
  private acknowledged=false;

  clear(){
    if(this.active) this.acknowledged=true;
  }
  // Whether there is a warning right now. An all-clear forgets the acknowledgement.
  watch(active:boolean){
    this.active=active;
    if(!active) this.acknowledged=false;
  }

  glow(seconds:number, reducedMotion:boolean){
    if(!this.active){
      this.start=undefined;
      return 0;
    }
    this.start??=seconds;
    if(this.acknowledged) return 0;
    if(reducedMotion) return 1;
    // One smooth red pulse per second, independent of simulation speed.
    return .08+.92*Math.max(0,Math.cos((seconds-this.start)*Math.PI*2));
  }
}
