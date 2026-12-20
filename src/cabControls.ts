import * as T from "three";
import { cabItems, select, targets, type Target } from "./furniture.ts";
import type { Journey } from "./power.ts";
import type { Walker } from "./ship.ts";

export function cabControls(
  walker: Walker,
  j: Journey,
  root: T.Group,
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
          Math.round(j.charge) +
          "%\nMotor (estimated)   " +
          Math.round(j.speed * 600) +
          " RPM   ·   " +
          Math.round(28 + j.speed * 9) +
          " °C\n" +
          j.state
        );
      case "nav":
        command.textContent = j.autopilot
          ? "Disengage autopilot"
          : "Engage autopilot";
        return (
          "Heading N   ·   " +
          j.state +
          "\nNight travel requires stowed arrays and battery power."
        );
      case "solar":
        command.textContent = j.requested ? "Retract arrays" : "Deploy arrays";
        return (
          "Generation   +" +
          j.solar.toFixed(2) +
          " %/s\nExtension   " +
          Math.round(j.extension * 100) +
          "%   ·   Battery " +
          Math.round(j.charge) +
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
          (j.distance * 0.0018).toFixed(2) +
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
      seated = !seated;
      return;
    }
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
      if (seated && !overview()) j.command(action);
    };
  }
  el("stand").onclick = () => {
    if (seated) use();
  };
  function updateDriver() {
    function show(id: string, text: string) {
      const node = el(id);
      if (node.textContent !== text) node.textContent = text;
    }
    show("conditions", el("clock").textContent + " · " + weather());
    show("rate", el("time").textContent!);
    show("driveSpeed", (j.speed * 6.48).toFixed(1) + " km/h");
    show(
      "gauges",
      "Battery " +
        Math.round(j.charge) +
        "%\n" +
        Math.round(j.speed * 600) +
        " RPM\nMotor " +
        Math.round(28 + j.speed * 9) +
        " °C",
    );
    show(
      "heading",
      "N · " + (j.distance * 0.0018).toFixed(2) + " km\n" + j.state,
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
