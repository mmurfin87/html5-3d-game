import type { Send } from "./commands.ts";
import type { CabDoors, Leaf } from "./doors.ts";
import { decks, tile, type Layout } from "./ship.ts";

const ink = "#263c48";
const colors = { open:"#8d4a12", closed:"#086450" };
const X = (x:number) => 300 + 22*x;
const Y = (z:number) => 306 + 22*z;

// Offset callouts keep the five tightly spaced bow switches independent.
const bow: Record<string,number[]> = {
  Port:[100,39], Patio:[300,39], "Main patio":[500,39],
  "Port bow":[94,125], Cockpit:[506,125],
  Engineering:[300,39], Greenhouse:[485,457],
};
export function placement(d:Leaf) {
  const [left,top] = bow[d.name] ?? [d.x<0 ? 94 : 506, Y(d.z)];
  return {left,top,x:X(d.x),y:Y(d.z)};
}

export function positionText(d:Leaf) {
  if (d.open === 0) return "Closed";
  if (d.open === 1) return "Open";
  return d.hold || d.manualOpen ? "Opening" : "Closing";
}

function sketch(canvas:HTMLCanvasElement, deck:number, doors:Leaf[], plan:Layout) {
  const c = canvas.getContext("2d")!;
  c.setTransform(2,0,0,2,0,0);
  c.clearRect(0,0,600,540);
  c.lineCap = "round";
  // Two uneven pen passes on the outer edges, lighter pencil for the furniture.
  function line(x:number,y:number,u:number,v:number,width=1,color=ink) {
    const bend = Math.sin(x*17+y*11+u+v)*1.6;
    c.beginPath();
    c.moveTo(x-.4,y+.4);
    c.quadraticCurveTo((x+u)/2+bend,(y+v)/2-bend,u+.5,v-.5);
    if(width>2) c.lineTo(x+.8,y-.5);
    c.lineWidth=width;
    c.strokeStyle=color;
    c.stroke();
  }
  function note(text:string,x:number,y:number) {
    c.save();
    c.translate(x,y);
    c.rotate(-.04);
    c.fillStyle=ink;
    c.textAlign="center";
    c.font="italic bold 17px Georgia, serif";
    c.fillText(text,0,0);
    c.restore();
  }
  const outside = ["walk","patio","platform"];
  for(let z=-11;z<=9;z++) for(let x=-7;x<=7;x++) {
    const kind=tile(deck,x,z,plan);
    if(kind==="void") continue;
    const a=X(x), b=Y(z);
    const exposed=outside.includes(kind);
    c.fillStyle=exposed ? "#73888036" : kind==="cab" ? "#dca84c66" : "#fff9e47a";
    c.fillRect(a-11,b-11,22,22);
    for(const s of [-1,1]) {
      const edge=(k:string)=>k==="void" || (!exposed && outside.includes(k));
      if(edge(tile(deck,x+s,z,plan))) line(a+s*11,b-11,a+s*11,b+11,exposed?1:2.4);
      if(edge(tile(deck,x,z+s,plan))) line(a-11,b+s*11,a+11,b+s*11,exposed?1:2.4);
    }
    if(kind==="wall") line(a-11,b,a+11,b,4);
    else if(kind==="stairs" || kind==="landing") {
      for(let i=-8;i<=8;i+=4) line(a-8,b+i,a+8,b+i,1.6);
    } else if(kind==="crop" || kind==="plant") {
      for(const s of [-1,1]) {
        line(a,b+7,a+6*s,b-5,3,"#63845b");
        line(a,b+6,a+7*s,b+2,2,"#63845b");
      }
    } else if(!exposed && !["floor","door","cab"].includes(kind)) {
      c.fillStyle="#79654935";
      c.fillRect(a-8,b-8,16,16);
      for(let i=-6;i<=6;i+=4) line(a+i,b+7,a+i+3,b-7,1,"#806f54");
    }
  }
  if(deck===0) {
    line(223,141,311,141,2.5);
    note("Cab",265,124);
    note("Patio",371,119);
  }
  note("BOW ↑",deck===0 ? 262 : deck===-1 ? 202 : 300,deck===0 || deck===-1 ? 87 : 58);
  note("PORT",101,518);
  note("STARBOARD",500,518);
  note("↓ AFT",300,518);
  for(const door of doors) {
    const {x,y,left,top}=placement(door);
    line(left,top,x,y,1.8,"#795b3f");
  }
}

export function doorPlan(root:HTMLElement, system:CabDoors, send:Send) {
  const get=(id:string)=>root.querySelector<HTMLElement>("#"+id)!;
  const paper=get("paper");
  const canvas=paper.querySelector("canvas")!;
  let deck=0;
  function button(parent:HTMLElement,label:string,click:()=>void) {
    const b=document.createElement("button");
    b.type="button";
    b.textContent=label;
    b.onclick=click;
    parent.append(b);
    return b;
  }
  const tabs=["Engineering",...decks].map((name,i)=>
    button(get("doorDecks"),name,()=>draw(i-1)));
  const auto=button(get("allDoors"),"Auto doors",()=>{send({do:"doors",auto:true});update();});
  const lockdown=button(get("allDoors"),"Lockdown",()=>{send({do:"doors",auto:false});update();});
  let pins:{door:Leaf; label:HTMLButtonElement; dot:HTMLButtonElement}[]=[];
  function draw(level:number) {
    deck=level;
    tabs.forEach((b,i)=>b.setAttribute("aria-pressed",String(i-1===deck)));
    const doors=system.leaves.filter(d=>d.deck===deck);
    paper.replaceChildren(canvas);
    sketch(canvas,deck,doors,system.structure.plan);
    pins=doors.map(door=>{
      const {x,y,left,top}=placement(door);
      function pin(a:number,b:number,kind:string) {
        const node=button(paper,"",()=>{send({do:"door",name:door.name}); update();});
        node.className=kind;
        node.style.left=a/6+"%";
        node.style.top=b/5.4+"%";
        return node;
      }
      const label=pin(left,top,"callout");
      const dot=pin(x,y,"pin");
      dot.tabIndex=-1;
      dot.style.rotate=door.axis==="x" ? "90deg" : "0deg";
      return {door,label,dot};
    });
    update();
  }
  function update() {
    for(const {door,label,dot} of pins) {
      const text=door.name+"\n"+positionText(door);
      if(label.textContent!==text) {
        label.textContent=text;
        dot.setAttribute("aria-label",text);
        label.style.color=dot.style.color=colors[door.open ? "open" : "closed"];
        dot.classList.toggle("open",door.open===1);
      }
    }
    auto.setAttribute("aria-pressed",String(!system.locked));
    lockdown.setAttribute("aria-pressed",String(system.locked));
  }
  return {open:()=>draw(deck),update};
}
