// Session-only fault injection. These switches never change the atmosphere.
export const labels={
  scanner:"Radar scanner", speed:"Anemometer", vane:"Wind vane",
  probe:"Temperature", humidity:"Humidity", pressure:"Barometer",
  receiver:"Weather receiver", display:"Weather display", radio:"Radio mast",
  cameraLeft:"Left camera monitor", cameraRight:"Right camera monitor"
};
export type Device=keyof typeof labels;
export const devices=Object.keys(labels) as Device[];
export function instruments(){
  return Object.fromEntries(devices.map(key=>[key,true])) as Record<Device,boolean>;
}
