import { atmosphere, reading, seasons, spacing, year } from "./atmosphere.ts";
import type { Weather } from "./weather.ts";
import type { Journey } from "./power.ts";

export function weatherLab(w: Weather, j: Journey) {
  const panel = document.createElement("dialog");
  panel.id = "weather-lab";
  panel.innerHTML = `<h2>Atmosphere · F8</h2>
    <p class="summary"></p>
    <input aria-label="Year position in seconds" type="range" min="0" max="4799" style="width:100%">
    <div>${seasons.map(s => `<button>${s}</button>`).join("")}</div>
    <label>Climate rate <select><option>0</option><option selected>1</option><option>10</option><option>60</option></select> × game</label>
    <p class="layers"></p>
    <label>Pressure <select><option>Surface</option><option>Upper</option></select></label>
    <div style="display:grid;grid-template-columns:repeat(17,1fr);margin:10px auto;width:min(100%,26vh);aspect-ratio:1" class="grid"></div>
    Low (blue) → high (amber) · 500 m spacing<br>
    Vehicle centered · forward up · hover for hPa
    <p>Clock edits persist in saves. Rate resets on close. Daylight and legacy storms run separately.</p>
    <button class="close">Close</button>`;
  panel.style.maxHeight = "90vh";
  panel.style.overflow = "auto";
  document.body.append(panel);
  const slider = panel.querySelector("input")!;
  const [rate, layer] = panel.querySelectorAll("select");
  const grid = panel.querySelector(".grid")!;
  const cells = Array.from({length:289}, (_,i) => {
    const cell = document.createElement("span");
    if (i === 144) cell.style.outline = "2px solid white";
    grid.append(cell);
    return cell;
  });
  function update() {
    const sample = (x=0,y=0) => atmosphere(w.seed,w.climateTime,j.hour,x,j.distance*1.8+y);
    const {climate:c,surface,upper} = sample();
    slider.value = String(Math.floor(w.climateTime % year));
    panel.querySelector(".summary")!.textContent =
      `${c.season} · ${(w.climateTime%year/60).toFixed(2)} / 80 min · seed ${w.seed}` +
      (c.blend ? `\n${c.from} → ${c.to} ${Math.round(c.blend*100)}%` : "");
    panel.querySelector(".layers")!.textContent =
      `Surface\n${reading(surface)}\nUpper (~5 km)\n${reading(upper)}`;
    cells.forEach((cell,i) => {
      const air = sample((i%17-8)*spacing,(8-Math.floor(i/17))*spacing);
      const p = layer.selectedIndex ? air.upper.pressure : air.surface.pressure;
      const f = layer.selectedIndex ? (p-540)/16 : (p-1013)/20;
      cell.style.background = `rgb(${135+115*f},${145+35*f},${145-100*f})`;
      cell.title = p.toFixed(1)+" hPa";
    });
  }
  function seek(t: number) {
    w.climateTime = Math.floor(w.climateTime/year)*year+t;
    update();
  }
  slider.oninput = () => seek(slider.valueAsNumber);
  panel.querySelectorAll("div button").forEach((b,i) =>
    b.addEventListener("click",()=>seek(i*1200+600)));
  panel.querySelector(".close")!.addEventListener("click",()=>panel.close());
  let timer = 0;
  panel.onclose = () => { clearInterval(timer); rate.value = "1"; };
  return {
    panel,
    open() { update(); panel.showModal(); timer = window.setInterval(update,200); },
    rate: () => panel.open ? Number(rate.value) : 1
  };
}
