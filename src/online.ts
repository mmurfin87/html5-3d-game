import { ContactLog } from "./contact.ts";
import { Connection, knock, lull, serverUrl, type Invitation, type Tokens } from "./connection.ts";
import { atlas, region } from "./region.ts";

// Which server this page plays on, if any, and the parts of the page for joining
// and leaving one.

const el = (id: string) => document.getElementById(id)!;
const read = (store: () => Storage, key: string) => { try { return store().getItem(key) ?? undefined; } catch { return undefined; } };
const write = (store: () => Storage, key: string, value?: string) => {
  try {
    if (value === undefined) store().removeItem(key);
    else store().setItem(key, value);
  } catch {}
};
const kept = () => localStorage, tab = () => sessionStorage;
const tokens: Tokens = {
  get: (server) => read(kept, "homeship-player:" + server),
  set: (server, token) => write(kept, "homeship-player:" + server, token),
};
const contact = new ContactLog({ read: () => read(kept, "homeship-contact"), write: (text) => write(kept, "homeship-contact", text) });
const seconds = (ms: number) => (ms / 1000).toFixed(1) + " s";
const drops = () => contact.drops + (contact.drops === 1 ? " drop" : " drops");
// Show how the connection is, all the time, and how many times it has dropped.
function watch(connection: Connection) {
  const signal = el("signal"), text = el("signalText");
  signal.hidden = false;
  signal.onclick = () => {
    el("menu").click();
    el("contactLog").scrollIntoView({ block: "nearest" });
  };
  const show = () => {
    const { last } = contact, back = last && Date.now() - last.at - last.away < 6000;
    const state = !connection.online ? "lost" : connection.quiet > lull ? "slow" : "good";
    const words = state === "lost" ? "Reconnecting" : state === "slow" ? "Slow" : back ? "Back after " + seconds(last.away) : contact.drops ? drops() : "Online";
    if (signal.dataset.state !== state) signal.dataset.state = state;
    if (text.textContent !== words) text.textContent = words;
  };
  setInterval(show, 200);
  show();
  // What else was going on when it dropped.
  const hidden = () => contact.note(document.hidden ? "page hidden" : "page shown");
  document.addEventListener("visibilitychange", hidden);
  addEventListener("offline", () => contact.note("device offline"));
  addEventListener("online", () => contact.note("device online"));
  addEventListener("pagehide", () => contact.note("page closed"));
  let beat = performance.now();
  setInterval(() => {
    const now = performance.now(), late = now - beat - 250;
    beat = now;
    if (late > lull && !document.hidden) contact.note("page stuck", { ms: Math.round(late) });
  }, 250);
}
export function describeContact() {
  const { last } = contact;
  el("contactLog").hidden = contact.empty;
  el("contactSummary").textContent = !contact.drops ? "No drops since this page opened."
    : drops() + " since this page opened." + (last ? ` The latest was at ${new Date(last.at).toLocaleTimeString()}, for ${seconds(last.away)}.` : "");
}
function exportLog() {
  const link = (navigator as { connection?: { type?: string; effectiveType?: string; rtt?: number } }).connection, now = new Date().toISOString();
  const text = contact.text({ page: location.origin + location.pathname, build: document.querySelector<HTMLScriptElement>("script[type=module]")?.src.split("/").at(-1),
    browser: navigator.userAgent, network: link?.type ?? link?.effectiveType, rtt: link?.rtt, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = `homeship-connection-${now.slice(0, 19).replace(/:/g, "-")}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// The server this page came with, which asks nobody for a password.
const path = import.meta.env.VITE_SERVER_PATH, home = path && new URL(path, location.href.replace(/^http/, "ws")).href;

// Ask who is playing, the first time. Nothing if they would rather play alone.
function askName() {
  const dialog = el("welcome") as HTMLDialogElement, form = dialog.querySelector("form")!;
  dialog.showModal();
  return new Promise<string | undefined>((resolve) => {
    const done = (name?: string) => {
      dialog.close();
      resolve(name);
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = (form.elements.namedItem("name") as HTMLInputElement).value.trim();
      if (!name) return;
      write(kept, "homeship-name", name);
      done(name);
    };
    el("welcomeAlone").onclick = () => done();
    dialog.oncancel = (e) => e.preventDefault();
  });
}
// The password is only kept until this tab closes.
export async function invitation(): Promise<Invitation | undefined> {
  if (!new URLSearchParams(location.search).has("online")) return;
  if (home) {
    const name = read(kept, "homeship-name") ?? await askName();
    if (name) return { server: home, name, key: "" };
    // Start again alone, on the map a game alone has.
    location.replace(alone);
    return new Promise(() => {});
  }
  const server = read(kept, "homeship-server"), name = read(kept, "homeship-name"), key = read(tab, "homeship-key");
  if (server && name && key) return { server, name, key };
}
const alone = location.pathname + (home ? "?alone=1" : "");
export function playAlone(why?: string) {
  write(tab, "homeship-key");
  write(tab, "homeship-news", why);
  location.replace(alone);
}

// Whether the server lets this page use the weather and enemies consoles. The
// password for that is kept until this tab closes, and given again after each drop.
let trusted = false, asked: string | undefined;
export const developer = () => trusted;
function developing(ok: boolean, why?: string) {
  const key = asked;
  asked = undefined;
  trusted = ok;
  document.body.classList.toggle("developer", ok);
  if (ok && key) write(tab, "homeship-developer", key);
  // One that stopped working is not worth trying again.
  if (!ok) write(tab, "homeship-developer");
  el("developerNote").textContent = ok ? "" : why ?? "The server said no.";
}

const banner = () => el("contact");
function trouble(text?: string) {
  banner().hidden = !text;
  if (text) el("contactText").textContent = text;
}
// Wait to be let in. The page has nothing to show before that.
export function join(to: Invitation, on: Pick<ConstructorParameters<typeof Connection>[2], "tick"> & { again(state: unknown, you: string): void }) {
  el("contactAlone").onclick = () => playAlone();
  trouble("Joining…");
  contact.note("page opened", { to: to.server });
  return new Promise<{ you: string; state: unknown; connection: Connection }>((resolve) => {
    let first = true;
    const connection: Connection = new Connection(to, tokens, {
      welcome({ you, state, map }) {
        // The server's world is on another map, or on newer files for this one.
        if (map.name !== region) {
          connection.close();
          const url = new URL(location.href);
          if (url.searchParams.get("route") === map.name) return playAlone("This page does not have the map that server is on.");
          url.searchParams.set("route", map.name);
          return location.replace(url);
        }
        if (map.version !== (atlas?.version ?? "")) {
          connection.close();
          return playAlone("This page and the server have different versions of the map. Reload the page. If that does not help, the server needs updating.");
        }
        trouble();
        asked = read(tab, "homeship-developer");
        if (asked) connection.develop(asked);
        if (!first) return on.again(state, you);
        first = false;
        resolve({ you, state, connection });
      },
      tick: on.tick,
      developer: developing,
      lost: () => trouble(first ? "Could not reach the server · Trying again…" : "Connection lost · Reconnecting…"),
      over: playAlone,
      note: contact.note,
    });
    watch(connection);
    const form = el("developerForm") as HTMLFormElement, field = form.elements.namedItem("password") as HTMLInputElement;
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!field.value || !connection.online) return;
      asked = field.value;
      field.value = "";
      el("developerNote").textContent = "Asking…";
      connection.develop(asked);
    };
  });
}

// The part of the menu for playing with friends.
export function friendsMenu(to?: Invitation) {
  const form = el("joinForm") as HTMLFormElement, note = el("joinNote");
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  document.body.classList.toggle("online", !!to);
  el("leave").onclick = () => playAlone();
  el("exportContact").onclick = exportLog;
  describeContact();
  // This page already knows its server, and needs no password.
  for (const name of home ? ["server", "password"] : []) {
    field(name).required = false;
    field(name).closest("label")!.hidden = true;
  }
  field("server").value = read(kept, "homeship-server") ?? "";
  field("name").value = read(kept, "homeship-name") ?? "";
  const say = (text: string) => {
    note.textContent = text;
    note.scrollIntoView({ block: "nearest" });
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!confirm("Join this world? Unsaved changes to your own journey will be lost.")) return;
    const button = form.querySelector("button")!;
    button.disabled = true;
    say("Joining…");
    try {
      const server = home || serverUrl(field("server").value, location.protocol === "https:"), name = field("name").value.trim(), key = field("password").value;
      await knock({ server, name, key }, tokens, contact.note);
      if (!home) write(kept, "homeship-server", server);
      write(kept, "homeship-name", name);
      if (!home) write(tab, "homeship-key", key);
      location.assign(location.pathname + "?online=1");
    } catch (error) {
      say(error instanceof Error ? error.message : "Could not join.");
    } finally {
      button.disabled = false;
    }
  };
  const news = read(tab, "homeship-news");
  write(tab, "homeship-news");
  
  return { tell: () => { if (news) say(news); }, news };
}
