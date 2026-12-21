import * as T from "three";

// Share the two molded lens finishes across the weather and radio switches.
function lens(lit:boolean){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=256;
  const c=canvas.getContext("2d")!;
  c.fillStyle=lit?"#007542":"#061c15";
  c.fillRect(0,0,256,256);
  for(let r=126;r>0;r-=2){
    c.fillStyle=lit?"rgba(0,255,117,.05)":"rgba(37,88,65,.024)";
    c.beginPath();
    c.arc(128,128,r,0,Math.PI*2);
    c.fill();
  }
  for(let y=0;y<256;y+=10)for(let x=0;x<256;x+=10){
    c.fillStyle="rgba(0,15,8,.19)";
    c.fillRect(x,y,9,9);
    c.fillStyle=lit?"rgba(217,255,226,.34)":"rgba(217,255,226,.1)";
    c.fillRect(x+1,y+1,7,2);
    c.fillRect(x+1,y+3,2,5);
  }
  c.lineWidth=5;
  c.strokeStyle="rgba(222,255,240,.36)";
  c.beginPath();
  c.arc(128,128,119,3.6,5.28);
  c.stroke();
  c.lineWidth=16;
  c.strokeStyle=lit?"#f2fff9":"#b0c0b9";
  c.beginPath();
  c.arc(68,128,32,0,Math.PI*2);
  c.moveTo(147,128);
  c.lineTo(229,128);
  c.stroke();
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map});
}

export function rockerFactory(){
  const bright=lens(true),dark=lens(false);
  const black=new T.MeshBasicMaterial({color:0x090b0d});
  const rim=new T.MeshStandardMaterial({color:0x27292b,roughness:.42});
  const wall=new T.MeshBasicMaterial({color:0x06432d});
  const disc=new T.CircleGeometry(.0156,48);
  const bezel=new T.TorusGeometry(.019,.003,12,48);
  const cylinder=new T.CylinderGeometry(.0157,.0157,.012,48).rotateX(Math.PI/2);
  return (parent:T.Group,y:number)=>{
    const ring=new T.Mesh(bezel,rim);
    ring.position.set(0,y,.003);
    const socket=new T.Mesh(new T.CircleGeometry(.021,48),black);
    socket.position.set(0,y,.001);
    const rocker=new T.Group();
    rocker.name="rocker";
    rocker.position.set(0,y,.004);
    const cap=new T.Mesh(disc,dark);
    cap.name="lens";
    cap.position.z=.0061;
    rocker.add(new T.Mesh(cylinder,wall),cap);
    parent.add(socket,ring,rocker);
    return (on:boolean,live:boolean)=>{
      rocker.rotation.y=on ? .28 : -.28;
      cap.material=live?bright:dark;
    };
  };
}
