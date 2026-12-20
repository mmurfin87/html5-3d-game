// Acknowledgement belongs to one uninterrupted alert, not each radar return.
export class WarningLamp {
  private start?:number;
  private acknowledged=false;

  clear(){
    if(this.start!==undefined) this.acknowledged=true;
  }

  update(active:boolean, seconds:number, reducedMotion:boolean){
    if(!active){
      this.start=undefined;
      this.acknowledged=false;
      return 0;
    }
    this.start??=seconds;
    if(this.acknowledged) return 0;
    if(reducedMotion) return 1;
    // One smooth red pulse per second, independent of simulation speed.
    return .08+.92*Math.max(0,Math.cos((seconds-this.start)*Math.PI*2));
  }
}
