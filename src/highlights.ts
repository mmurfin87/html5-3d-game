import * as T from "three";
import { elevation } from "./model.ts";
import { fitsFloor, tile, type Position } from "./ship.ts";

// Something worth filming. Higher ranks interrupt lower ones.
export type Moment = {
  title: string;
  rank: 1 | 2 | 3;
  key: string; // Later moments about the same subject continue the shot.
  attacker?: Position;
  at?: () => Position; // Omitted for a view of the whole ship.
};
const longest = 14, tail = 5, rest = 6, keep = 10;

// Decide what to film, and for how long. Times are real seconds.
export class Director {
  shot?: Moment;
  best = 1;
  headline = "";
  private started = 0;
  private cut = 0;
  private end = 0;
  private last = -Infinity;
  offer(m: Moment, now: number): "start" | "cut" | undefined {
    if (!this.shot) {
      if (m.rank < 3 && now - this.last < rest) return;
      this.started = now;
      this.best = 0;
      this.begin(m, now, m.rank === 1 ? 7 : 9);
      return "start";
    }
    if (m.key === this.shot.key) {
      this.begin(m, now, tail);
      return;
    }
    // Let a shot breathe before cutting away to something bigger.
    if (m.rank <= this.shot.rank || now - this.cut < 2.5) return;
    this.cut = now;
    this.begin(m, now, 7);
    return "cut";
  }
  private begin(m: Moment, now: number, seconds: number) {
    if (!this.shot) this.cut = now;
    this.shot = m;
    if (m.rank >= this.best) {
      this.best = m.rank;
      this.headline = m.title;
    }
    this.end = Math.min(this.started + longest, Math.max(this.end, now + seconds));
  }
  over(now: number) { return !!this.shot && now >= this.end; }
  wrap(now: number) {
    this.shot = undefined;
    this.end = 0;
    this.last = now;
  }
}

// Make room by dropping the least important clip, oldest first.
export function shelve<C extends { rank: number }>(clips: C[], clip: C, limit = keep): C | undefined {
  clips.push(clip);
  if (clips.length <= limit) return;
  const rank = Math.min(...clips.map((c) => c.rank));
  return clips.splice(clips.findIndex((c) => c.rank === rank), 1)[0];
}

// How far a lens could back away from the subject in one direction.
function clearance(p: Position, angle: number) {
  const dx = Math.sin(angle), dz = Math.cos(angle);
  let reach = 0;
  for (let r = 0.3; r <= 3; r += 0.1) {
    const x = p.x + dx * r, z = p.z + dz * r;
    const type = tile(p.deck, Math.round(x), Math.round(z));
    if (type === "wall" || type === "void" || type === "landing" || type === "stairs") break;
    // Furniture may pass below the lens, but never contain it.
    if (r < 0.9 || fitsFloor({ x, z, deck: p.deck })) reach = r;
  }
  return reach;
}
// Stand somewhere open, a little below the ceiling, and side-on to the
// attack. Returns the offset from the subject, or nothing in a tight corner.
export function vantage(p: Position, attacker?: Position) {
  const count = 24, reaches = Array.from({ length: count }, (_, i) => clearance(p, i / count * 2 * Math.PI));
  let best: { x: number; z: number } | undefined, high = -Infinity;
  const line = attacker && Math.hypot(attacker.x - p.x, attacker.z - p.z) > 0.2
    ? Math.atan2(attacker.x - p.x, attacker.z - p.z) : undefined;
  reaches.forEach((reach, i) => {
    if (reach < 1.2) return;
    const angle = i / count * 2 * Math.PI, at = (k: number) => reaches[(i + k + count) % count];
    // A wall close by on either side would fill the picture.
    const score = reach + 0.5 * (Math.min(2, at(-1), at(1)) + Math.min(2, at(-2), at(2)))
      - (line === undefined ? 0 : 1.2 * Math.abs(Math.cos(angle - line)));
    if (score <= high) return;
    high = score;
    const r = Math.min(2.5, reach - 0.15);
    best = { x: Math.sin(angle) * r, z: Math.cos(angle) * r };
  });
  return best;
}
export function frame(lens: T.PerspectiveCamera, p?: Position, side?: { x: number; z: number }) {
  lens.near = 0.05;
  lens.far = 260;
  if (!p) {
    lens.fov = 48;
    lens.position.set(-24, 13, -25);
    lens.lookAt(0, 0, 0);
  } else {
    const y = elevation(p.deck);
    if (side) {
      lens.fov = 68;
      lens.position.set(p.x + side.x, y + 1.42, p.z + side.z);
      lens.lookAt(p.x, y + 0.72, p.z);
    } else {
      // Straight down, clipping away the deck above.
      lens.near = 3.24;
      lens.fov = 36;
      lens.position.set(p.x, y + 5, p.z);
      lens.rotation.set(-Math.PI / 2, 0, 0);
    }
  }
  lens.updateProjectionMatrix();
}

const width = 640, height = 360, rate = 24;
const types = ["video/mp4;codecs=avc1.42E01F", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
type Clip = { title: string; when: string; rank: number; url: string; name: string };

export function highlights(clock: () => string) {
  const panel = document.querySelector<HTMLDialogElement>("#highlights")!;
  const el = (id: string) => document.getElementById("clip" + id)!;
  const video = el("Video") as HTMLVideoElement, save = el("Save") as HTMLAnchorElement;
  const toggle = el("Toggle") as HTMLInputElement, light = el("Light"), button = el("Open");
  const type = typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream
    ? undefined : types.find((t) => MediaRecorder.isTypeSupported(t));
  const director = new Director(), clips: Clip[] = [];
  const lens = new T.PerspectiveCamera(60, width / height, 0.05, 260);
  const size = new T.Vector2(), box = new T.Vector4(), scissor = new T.Vector4();
  let ink: CanvasRenderingContext2D | undefined;
  let recorder: MediaRecorder | undefined, next = 0, side: ReturnType<typeof vantage>, picked: Clip | undefined;
  const now = () => performance.now() / 1000;

  button.hidden = !type;
  try { toggle.checked = localStorage.getItem("homeship-highlights") !== "off"; } catch { /* Session only */ }
  toggle.onchange = () => {
    if (!toggle.checked) finish();
    try { localStorage.setItem("homeship-highlights", toggle.checked ? "on" : "off"); } catch { /* Session only */ }
  };
  function show(clip?: Clip) {
    picked = clip;
    el("Empty").hidden = !!clip;
    video.hidden = save.hidden = !clip;
    if (clip) {
      video.src = clip.url;
      save.href = clip.url;
      save.download = clip.name;
      void video.play().catch(() => { /* Press play instead */ });
    } else video.removeAttribute("src");
    list();
  }
  function list() {
    button.textContent = "Highlights" + (clips.length ? " · " + clips.length : "");
    el("List").replaceChildren(...[...clips].reverse().map((clip) => {
      const item = document.createElement("button");
      item.textContent = clip.when + " · " + clip.title;
      item.setAttribute("aria-pressed", String(clip === picked));
      item.onclick = () => show(clip);
      return item;
    }));
  }
  button.onclick = () => {
    finish();
    panel.showModal();
    show(clips.at(-1));
  };
  panel.onkeydown = (e) => e.stopPropagation();
  panel.onclose = () => video.pause();
  list();

  function begin() {
    if (!ink) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      ink = canvas.getContext("2d", { alpha: false })!;
    }
    const stream = ink.canvas.captureStream(rate), parts: Blob[] = [], when = clock();
    try {
      const r = recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_500_000 });
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      const { best } = director;
      let rank = best, title = director.headline;
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!parts.length) return;
        const clip = {
          title, when, rank, url: URL.createObjectURL(new Blob(parts, { type: r.mimeType })),
          name: "homeship-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") +
            (r.mimeType.includes("mp4") ? ".mp4" : ".webm"),
        };
        const gone = shelve(clips, clip);
        if (gone) URL.revokeObjectURL(gone.url);
        // A clip can finish saving just after the list opens.
        if (panel.open && !picked) show(clip);
        else list();
      };
      stopping = () => { rank = director.best; title = director.headline; r.stop(); };
      r.start();
    } catch {
      // No encoder after all. The game carries on without clips.
      recorder = undefined;
      toggle.checked = false;
      director.wrap(now());
      return;
    }
    next = 0;
    light.hidden = false;
  }
  let stopping = () => {};
  function finish() {
    if (!recorder) return;
    stopping();
    recorder = undefined;
    light.hidden = true;
    director.wrap(now());
  }
  return {
    panel,
    finish,
    offer(m: Moment) {
      if (!type || !toggle.checked || panel.open || document.hidden) return;
      const before = director.shot;
      const change = director.offer(m, now());
      if (change || (director.shot !== before && !side)) side = m.at && vantage(m.at(), m.attacker);
      if (change === "start") begin();
    },
    // True when the clip needs a new frame before the main view is drawn.
    due() {
      if (!recorder) return false;
      const time = now();
      if (director.over(time)) {
        finish();
        return false;
      }
      if (time < next) return false;
      next = Math.max(next + 1 / rate, time);
      frame(lens, director.shot!.at?.(), side);
      return true;
    },
    lens,
    // Borrow a corner of the game's canvas, copy it, and let the main view
    // draw over it. Nothing is read back from the graphics card by hand.
    capture(renderer: T.WebGLRenderer, scene: T.Scene) {
      if (!ink || !director.shot) return;
      const ratio = renderer.getPixelRatio(), { domElement: canvas } = renderer;
      renderer.getSize(size);
      const w = Math.min(width / ratio, size.x, size.y * width / height), h = w * height / width;
      const shadows = renderer.shadowMap.autoUpdate, test = renderer.getScissorTest();
      renderer.getViewport(box);
      renderer.getScissor(scissor);
      try {
        renderer.shadowMap.autoUpdate = false;
        renderer.setViewport(0, 0, w, h);
        renderer.setScissor(0, 0, w, h);
        renderer.setScissorTest(true);
        renderer.render(scene, lens);
      } finally {
        renderer.shadowMap.autoUpdate = shadows;
        renderer.setViewport(box);
        renderer.setScissor(scissor);
        renderer.setScissorTest(test);
      }
      ink.drawImage(canvas, 0, canvas.height - h * ratio, w * ratio, h * ratio, 0, 0, width, height);
      ink.fillStyle = "#0c202acc";
      ink.fillRect(0, height - 42, width, 42);
      ink.font = "600 19px system-ui";
      ink.fillStyle = "#ffcb68";
      ink.textAlign = "left";
      ink.fillText(director.shot.title, 14, height - 15, width - 150);
      ink.fillStyle = "#c9dddd";
      ink.textAlign = "right";
      ink.font = "15px system-ui";
      ink.fillText(clock(), width - 14, height - 15);
    },
  };
}
