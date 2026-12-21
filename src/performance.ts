const targets = {
  simulationHz: 60, idealFps: 60, frameMs: 16.67,
  mobile: {minimumSustainedFps:30, snowPhysicsMs:1, snowRenderingMs:2, snowMemoryMB:10},
  desktop: {minimumSustainedFps:60, snowPhysicsMs:2, snowRenderingMs:2, snowMemoryMB:30},
};

export const tickSeconds=1/targets.simulationHz;

// Animation timestamps rounded to 0.1 ms can alternate between 16.6 and
// 16.7 ms. Allow a slightly early tick and carry its debt into the next frame.
export function ticksDue(carry:number) {
  return Math.floor((carry+.0001)/tickSeconds);
}

// Record only rendered frames. Allocate and sort summaries on demand.
export class FrameStats {
  private previous?: number;
  private cursor=0;
  private count=0;
  private rows=Array.from({length:180},()=>({
    frameMs:0, simulationMs:0, weatherMs:0, snowPhysicsMs:0, groundTrackMs:0, groundPrepMs:0,
    renderCpuMs:0, snowPrepMs:0, snowTicks:0, calls:0, triangles:0
  }));
  weatherMs=0;
  snowPhysicsMs=0;
  groundTrackMs=0;
  groundPrepMs=0;
  snowPrepMs=0;
  snowTicks=0;

  pause() { this.previous=undefined; }
  reset() {
    this.pause();
    this.cursor=this.count=0;
  }
  begin() {
    this.groundTrackMs=this.groundPrepMs=0;
    this.weatherMs=this.snowPhysicsMs=this.snowPrepMs=this.snowTicks=0;
  }
  record(now:number, simulationMs:number, renderCpuMs:number, calls:number, triangles:number) {
    const last=this.previous;
    this.previous=now;
    if(last===undefined || now<=last) return;
    const row=this.rows[this.cursor];
    row.frameMs=now-last;
    row.simulationMs=simulationMs;
    row.renderCpuMs=renderCpuMs;
    row.calls=calls;
    row.triangles=triangles;
    row.weatherMs=this.weatherMs;
    row.snowPhysicsMs=this.snowPhysicsMs;
    row.groundTrackMs=this.groundTrackMs;
    row.groundPrepMs=this.groundPrepMs;
    row.snowPrepMs=this.snowPrepMs;
    row.snowTicks=this.snowTicks;
    this.cursor=(this.cursor+1)%this.rows.length;
    this.count=Math.min(this.count+1,this.rows.length);
  }
  snapshot() {
    const rows=this.rows.slice(0,this.count);
    const sum=(key:keyof typeof rows[number])=>rows.reduce((total,r)=>total+r[key],0);
    const elapsed=sum("frameMs");
    const round=(x:number)=>Number(x.toFixed(3));
    const stats=(key:keyof typeof rows[number])=>{
      const values=rows.map(r=>r[key]).sort((a,b)=>a-b);
      return {mean:round(sum(key)/rows.length), p95:round(values[Math.ceil(values.length*.95)-1]),
        peak:round(values[values.length-1])};
    };
    return {
      targets:structuredClone(targets), frames:rows.length, elapsedMs:round(elapsed),
      fps:elapsed ? round(1000*rows.length/elapsed) : null,
      perFrame:rows.length ? {
        frameMs:stats("frameMs"), simulationMs:stats("simulationMs"), weatherMs:stats("weatherMs"),
        snowPhysicsMs:stats("snowPhysicsMs"), renderCpuMs:stats("renderCpuMs"),
        groundTrackMs:stats("groundTrackMs"), groundPrepMs:stats("groundPrepMs"),
        snowPrepMs:stats("snowPrepMs"), drawCalls:stats("calls"), triangles:stats("triangles")
      } : null,
      snowTicks:sum("snowTicks"), snowGpuMs:null, snowMemoryMB:null
    };
  }
}
