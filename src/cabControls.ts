import * as T from "three";
import { cabItems, select, targets, type Target } from "./furniture.ts";
import type { Journey } from "./power.ts";
import type { Walker } from "./ship.ts";

export function cabControls(
  walker: Walker,
  j: Journey,
  root: T.Group,
  stick: T.Group,
  chartUrl: string,
  camera: T.Camera,
  canvas: HTMLCanvasElement,
  overview: () => boolean,
  keys: Set<string>,
  weather: () => string,
) {
  const panel = document.querySelector("dialog")!;
  const button = document.getElementById("station")!;
  const title = panel.querySelector("h2")!;
  const readout = panel.querySelector("p")!;
  const command = panel.querySelector("button")!;
  const stop = document.getElementById("stop")!;
  const chart = panel.querySelector("img")!;
  let active: Target | undefined,
    seated = false,
    channel = 1;
  const facing = { x: 0, z: -1 };
  function current(direct?: Target) {
    if (overview() || walker.route) return;
    if (seated) return "seat";
    return select(walker.p, facing, direct);
  }
  function refresh() {
    switch (active) {
      case "dash":
        return (
          (j.speed * 6.48).toFixed(1) +
          " km/h   ·   Battery " +
          j.batteryLabel +
          "%\nMotor (estimated)   " +
          Math.round(Math.abs(j.speed) * 600) +
          " RPM   ·   " +
          Math.round(28 + Math.abs(j.speed) * 9) +
          " °C\nDrive draw " +
          j.draw.toFixed(2) +
          " %/s\n" +
          j.state
        );
      case "nav":
        command.textContent = j.autopilot
          ? "Disengage autopilot"
          : "Engage autopilot";
        return (
          "Heading N   ·   " +
          j.state +
          "\nCruise speed applies while autopilot is on."
        );
      case "solar":
        command.textContent = j.requested ? "Retract arrays" : "Deploy arrays";
        return (
          "Generation   +" +
          j.solar.toFixed(2) +
          " %/s\nExtension   " +
          Math.round(j.extension * 100) +
          "%   ·   Battery " +
          j.batteryLabel +
          "%"
        );
      case "radio":
        command.textContent = "Next channel";
        return "Channel " + channel + "   ·   No signal";
      case "weather":
        return (
          (j.daylight ? "Daylight" : "Night") +
          "   ·   Sunrise 06:00   ·   Sunset 18:00\n" +
          weather()
        );
      case "map":
        return (
          "Highway chart   ·   " +
          (j.odometer * 0.0018).toFixed(2) +
          " km travelled"
        );
      default:
        return "";
    }
  }
  function use(direct?: Target) {
    if (panel.open) {
      panel.close();
      return;
    }
    const id = current(direct);
    if (!id) return;
    keys.clear();
    if (id === "seat") {
      release();
      seated = !seated;
      return;
    }
    el("navCruise").hidden = id !== "nav";
    active = id;
    title.textContent = targets[id].prompt;
    command.hidden = targets[id].action !== "configure";
    stop.hidden = id !== "nav";
    chart.hidden = id !== "map";
    readout.textContent = refresh();
    panel.showModal();
  }
  panel.onclose = () => {
    active = undefined;
    keys.clear();
  };
  command.onclick = () => {
    if (active === "radio") {
      channel = (channel % 12) + 1;
      return;
    }
    if (active && current(active)) j.operate(walker, overview(), active);
  };
  stop.onclick = () => {
    if (active === "nav" && current("nav")) {
      j.command("stop");
    }
  };
  const el = (id: string) => document.getElementById(id)!;
  for (const [id, action] of [
    ["auto", "nav"],
    ["brake", "stop"],
    ["arrays", "solar"],
  ] as const) {
    el(id).onclick = () => {
      if (seated && !overview()) {
        if (action !== "solar") {
          release();
          keys.clear();
        }
        j.command(action);
      }
    };
  }
  el("stand").onclick = () => {
    if (seated) use();
  };
  const ranges = document.querySelectorAll<HTMLInputElement>(".cruise");
  function syncCruise() {
    for (const input of ranges) {
      input.value = String(j.cruise);
      const value = (j.cruise * 6.48).toFixed(1) + " km/h";
      input.setAttribute("aria-valuetext", value);
      input.previousElementSibling!.textContent = "Cruise " + value;
    }
  }
  for (const input of ranges)
    input.oninput = () => {
      j.cruise = input.valueAsNumber;
      syncCruise();
    };
  syncCruise();

  // Project the physical handle so the hit area follows the camera and viewport.
  let drag: number | undefined,
    origin = 0;
  function release() {
    if (drag !== undefined && canvas.hasPointerCapture(drag))
      canvas.releasePointerCapture(drag);
    drag = undefined;
    j.manual(0);
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (!seated || drag !== undefined || e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    const point = stick.localToWorld(new T.Vector3(0, 0.22, 0)).project(camera);
    const dx = e.clientX - rect.left - ((1 + point.x) * rect.width) / 2;
    const dy = e.clientY - rect.top - ((1 - point.y) * rect.height) / 2;
    if (Math.hypot(dx, dy) > Math.max(34, rect.height * 0.09)) return;
    origin = e.clientY;
    drag = e.pointerId;
    canvas.setPointerCapture(drag);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerId !== drag) return;
    const delta = origin - e.clientY;
    j.manual(
      Math.abs(delta) < 4
        ? 0
        : delta / Math.min(90, canvas.clientHeight * 0.17),
    );
  });
  for (const event of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(event, (e) => {
      if (e.pointerId === drag) release();
    });
  window.addEventListener("blur", release);
  const driveKeys = new Set(["w", "s", "arrowup", "arrowdown"]);
  function keyboard(e: KeyboardEvent) {
    const key = e.key.toLowerCase();
    if (!seated || !driveKeys.has(key) || drag !== undefined) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.type === "keydown") keys.add(key);
    else keys.delete(key);
    j.manual(
      Number(keys.has("w") || keys.has("arrowup")) -
        Number(keys.has("s") || keys.has("arrowdown")),
    );
  }
  window.addEventListener("keydown", keyboard);
  window.addEventListener("keyup", keyboard);
  function updateDriver() {
    function show(id: string, text: string) {
      const node = el(id);
      if (node.textContent !== text) node.textContent = text;
    }
    show("conditions", el("clock").textContent + " · " + weather());
    show("rate", el("time").textContent!);
    show("driveSpeed", (j.speed * 6.48).toFixed(1) + " km/h");
    show("draw", "Draw " + j.draw.toFixed(2) + " %/s");
    show("economy", j.speed ? j.efficiency.toFixed(1) + " m / 1%" : "— m / 1%");
    (el("load") as HTMLMeterElement).value = j.draw;
    show(
      "gauges",
      "Battery " +
        j.batteryLabel +
        "%\n" +
        Math.round(Math.abs(j.speed) * 600) +
        " RPM\nMotor " +
        Math.round(28 + Math.abs(j.speed) * 9) +
        " °C",
    );
    show(
      "heading",
      "N · " + (j.odometer * 0.0018).toFixed(2) + " km\n" + j.state,
    );
    show("auto", "Autopilot " + (j.autopilot ? "on" : "off"));
    el("auto").setAttribute("aria-pressed", String(j.autopilot));
    show(
      "generation",
      "+" +
        j.solar.toFixed(2) +
        " %/s\n" +
        Math.round(j.extension * 100) +
        "% extended",
    );
    show("arrays", j.requested ? "Retract arrays" : "Deploy arrays");
  }
  chart.src = chartUrl;
  button.onclick = () => use();
  const ray = new T.Raycaster();
  canvas.addEventListener("click", (e) => {
    if (seated || overview() || panel.open) return;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - rect.left) * 2) / rect.width - 1,
        1 - ((e.clientY - rect.top) * 2) / rect.height,
      ),
      camera,
    );
    const hit = ray
      .intersectObject(root)
      .find((h) => h.object instanceof T.Mesh);
    let node: T.Object3D | null = hit?.object ?? null;
    while (node && !node.userData.target) node = node.parent;
    if (node) use(node.userData.target);
  });
  return {
    use,
    facing,
    get seated() {
      return seated;
    },
    seat: cabItems.seat,
    update(compact: boolean) {
      el("controls").classList.toggle("driving", seated);
      if (seated) {
        updateDriver();
        return;
      }
      const id = current();
      button.hidden = !id;
      if (id) {
        const label =
          (compact ? "" : "E · ") + (seated ? "Stand" : targets[id].prompt);
        if (button.textContent !== label) button.textContent = label;
      }
      if (panel.open) {
        const value = refresh();
        if (readout.textContent !== value) readout.textContent = value;
      }
      return id;
    },
  };
}
