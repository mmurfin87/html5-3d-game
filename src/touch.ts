// One query decides both the touch layout in index.html and its behavior here.
const query = typeof matchMedia === "undefined" ? undefined
  : matchMedia("(pointer: coarse), (max-width:760px)");
export const touchLayout = () => !!query?.matches;
// Keyboard hints prefix their labels, as in "E · Sit".
export const withoutKey = (label: string) => label.replace(/^[A-Z] · /, "");

const deadzone = .16, snap = Math.tan(13*Math.PI/180);

export type Push = {
  // Unit direction, with y toward the bottom of the screen.
  x: number; y: number;
  // Deflection past the deadzone, 0 at its edge and 1 at the ring.
  amount: number;
  // Walking speed. Even the slightest push takes a useful step.
  effort: number;
  // Past the ring.
  run: boolean;
};
export const rest: Readonly<Push> = {x:0,y:0,amount:0,effort:1,run:false};

// Thumbs rarely push perfectly straight, but gangways and stairs are. Nearby
// angles snap to the axis.
export function push(dx: number, dy: number, radius: number): Push {
  const length = Math.hypot(dx,dy), r = length/radius;
  if (r < deadzone) return {...rest};
  let x = dx/length, y = dy/length;
  if (Math.abs(x) < Math.abs(y)*snap) { x = 0; y = Math.sign(y); }
  else if (Math.abs(y) < Math.abs(x)*snap) { y = 0; x = Math.sign(x); }
  const amount = Math.min(1,(r-deadzone)/(1-deadzone));
  return {x,y,amount,effort:Math.min(1,.4+.75*amount),run:r>1.1};
}

// Throttle and steering are independent axes, so a diagonal reaches both ends.
export function drive(p: Readonly<Push>) {
  const scale = p.amount/(Math.max(Math.abs(p.x),Math.abs(p.y)) || 1);
  return {throttle: p.y ? -p.y*scale : 0, steering: p.x*scale};
}

// The ring rests in the corner and moves under the thumb wherever it lands in
// the surrounding zone. It follows a thumb that slides well past its edge.
export function thumbstick(zone: HTMLElement, changed: (push: Readonly<Push>) => void) {
  const ring = zone.querySelector<HTMLElement>(".ring")!;
  const knob = zone.querySelector<HTMLElement>(".knob")!;
  let id: number | undefined, value: Readonly<Push> = rest, x = 0, y = 0;
  function set(next: Readonly<Push>) {
    value = next;
    zone.classList.toggle("running",next.run);
    changed(next);
  }
  function cancel() {
    if (id === undefined) return;
    const held = id;
    id = undefined;
    if (zone.hasPointerCapture(held)) zone.releasePointerCapture(held);
    zone.classList.remove("held");
    ring.style.translate = knob.style.translate = "";
    set(rest);
  }
  function move(e: PointerEvent) {
    // Tiny viewports scale the whole control layer.
    const bounds = zone.getBoundingClientRect(), scale = bounds.width/zone.offsetWidth || 1;
    const radius = ring.offsetWidth/2;
    const px = (e.clientX-bounds.left)/scale, py = (e.clientY-bounds.top)/scale;
    let dx = px-x, dy = py-y;
    const length = Math.hypot(dx,dy), limit = radius*1.35;
    if (length > limit) {
      x += dx*(1-limit/length);
      y += dy*(1-limit/length);
      dx = px-x;
      dy = py-y;
    }
    ring.style.translate = (x-ring.offsetLeft-radius)+"px "+(y-ring.offsetTop-radius)+"px";
    const reach = Math.min(1,radius/(Math.hypot(dx,dy) || 1));
    knob.style.translate = dx*reach+"px "+dy*reach+"px";
    set(push(dx,dy,radius));
  }
  zone.onpointerdown = e => {
    if (id !== undefined || e.button !== 0) return;
    const bounds = zone.getBoundingClientRect(), scale = bounds.width/zone.offsetWidth || 1;
    id = e.pointerId;
    zone.setPointerCapture(id);
    zone.classList.add("held");
    x = (e.clientX-bounds.left)/scale;
    y = (e.clientY-bounds.top)/scale;
    move(e);
  };
  zone.onpointermove = e => { if (e.pointerId === id) move(e); };
  zone.onpointerup = zone.onpointercancel = zone.onlostpointercapture = e => {
    if (e.pointerId === id) cancel();
  };
  zone.oncontextmenu = e => e.preventDefault();
  addEventListener("blur",cancel);
  return {cancel, get value() { return value; }};
}

// The right thumb rests on the buttons, so they double as a surface for looking
// around: tap to press, drag to aim. Return false from aim when there is no view
// to turn, and the press stands. A trigger acts on contact and aims immediately.
export function dragFrom(button: HTMLElement, aim: (dx: number, dy: number) => boolean | void, trigger = false) {
  let last: {id: number; x: number; y: number} | undefined, dragged = false;
  button.addEventListener("pointerdown", e => {
    if (last || e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    last = {id:e.pointerId,x:e.clientX,y:e.clientY};
    dragged = false;
  });
  button.addEventListener("pointermove", e => {
    if (last?.id !== e.pointerId) return;
    const dx = e.clientX-last.x, dy = e.clientY-last.y;
    if (!trigger && !dragged && Math.hypot(dx,dy) < 10) return;
    if (aim(dx,dy) === false) return;
    dragged = true;
    last.x = e.clientX;
    last.y = e.clientY;
  });
  button.addEventListener("lostpointercapture", e => {
    if (last?.id === e.pointerId) last = undefined;
  });
  button.addEventListener("click", e => {
    // Keyboard and scripted clicks have no pointer press behind them.
    if (!trigger && dragged && e.detail) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    dragged = false;
  },true);
}
