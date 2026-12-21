import * as T from "three";
import { deck, rise } from "./model.ts";
import { vanOffset, type camper } from "./camper.ts";
import { isSemi, isVan, factoryBody, getLayout, setLayout, type Layout } from "./ship.ts";

export function disposeDeck(group: T.Group) {
  group.traverse(obj => {
    if (obj instanceof T.InstancedMesh) {
      obj.dispose();
      if (obj.material instanceof T.MeshBasicMaterial) obj.material.dispose();
    }
  });
}

// The buttons and geometry share one orthographic projection. This keeps keyboard
// focus, touch targets and the stair planner aligned even during a level change.
export function buildView(renderer: T.WebGLRenderer, scene: T.Scene, vehicle: T.Group,
  base: T.Object3D[], shell: T.Group, lamps: T.Group, sideDoors: T.Group,
  van: ReturnType<typeof camper>, semi:ReturnType<typeof import("./semi.ts").semiTruck>, cab:T.Group, truckOnly:T.Group) {
  const camera = new T.OrthographicCamera(-1,1,1,-1,0.1,180);
  const light = new T.HemisphereLight(0xfffaff,0xc4defa,1.6);
  const grid = document.getElementById("plan")!;
  const stage = document.getElementById("stage")!;
  const initialAngle = 3 * Math.PI / 4; // Cab points toward the upper left.
  let angle = initialAngle, height = -rise, level = -1, frame = 0;
  let changed = 0, from = height;
  let previous: Layout | undefined;
  let preview: T.Group[] = [];

  function render() {
    cancelAnimationFrame(frame);
    if (!previous) return;
    const area = stage.getBoundingClientRect(), screen = renderer.domElement.getBoundingClientRect();
    const compact = isVan(previous);
    const scale = Math.max(1, Math.min(area.width/(compact ? 11 : 22), area.height/(compact ? 11 : 20)));
    const target = level * rise;
    const t = Math.min(1,(performance.now()-changed)/320);
    height = from + (target-from)*t*t*(3-2*t);
    if (Math.abs(target-height)<0.01) height = target;
    else frame = requestAnimationFrame(render);
    const focus = compact ? new T.Vector3(-1.5,height,-5.75) : new T.Vector3(0,height,-1);
    camera.position.set(-Math.sin(angle)*20,34,-Math.cos(angle)*20).add(focus);
    camera.lookAt(focus);
    camera.left = (screen.left-area.left-area.width/2)/scale;
    camera.top = (area.top+area.height/2-screen.top)/scale;
    camera.right = camera.left+screen.width/scale;
    camera.bottom = camera.top-screen.height/scale;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    function project(x:number,z:number) {
      const p = new T.Vector3(x,target,z).project(camera);
      return new T.Vector2(screen.left+(1+p.x)*screen.width/2-area.left,
        screen.top+(1-p.y)*screen.height/2-area.top);
    }
    const o = project(-5.5,-7.5);
    const x = project(-4.5,-7.5).sub(o).divideScalar(40);
    const z = project(-5.5,-6.5).sub(o).divideScalar(40);
    grid.style.transform = 'matrix('+[x.x,x.y,z.x,z.y,o.x,o.y].join()+')';
    const visibility = new Map([...vehicle.children,shell,lamps,sideDoors,truckOnly,van.roof,semi.roof,semi.walls].map(child => [child,child.visible]));
    for (const child of vehicle.children) child.visible = compact ? child === cab || child === (isSemi(previous) ? semi.root : van.root) : base.includes(child);
    truckOnly.visible = !compact;
    const wallScale = van.walls.scale.y;
    if (compact) {
      semi.roof.visible=semi.walls.visible=level<0;
      van.roof.visible = level < 0;
      van.walls.scale.y = level < 0 ? 1 : .18;
      for (const obj of [vehicle,camera,...preview]) obj.position.add(vanOffset);
    }
    shell.visible = true;
    lamps.visible = false;
    sideDoors.visible = level >= 0 && factoryBody(previous);
    scene.add(light,...preview);
    try {
      renderer.render(scene,camera);
    } finally {
      scene.remove(light,...preview);
      if (compact) {
        van.walls.scale.y = wallScale;
        for (const obj of [vehicle,camera,...preview]) obj.position.sub(vanOffset);
      }
      visibility.forEach((visible,child) => child.visible = visible);
    }
  }
  new ResizeObserver(render).observe(stage);
  function rotate(direction:number) {
    angle += direction*Math.PI/2;
    render();
  }
  document.getElementById("leftView")!.onclick = () => rotate(-1);
  document.getElementById("rightView")!.onclick = () => rotate(1);
  return (plan?: Layout, d = -1) => {
    if (plan && !previous) angle = initialAngle;
    if (plan !== previous || d !== level) {
      preview.forEach(disposeDeck);
      preview = [];
      previous = plan;
      if (level !== d) { from = height; changed = performance.now(); }
      level = d;
      if (plan) {
        const saved = getLayout();
        try {
          setLayout(plan);
          for (let i=0;i<=d;i++) preview.push(deck(i));
        } finally {
          setLayout(saved);
        }
      }
    }
    render();
  };
}
