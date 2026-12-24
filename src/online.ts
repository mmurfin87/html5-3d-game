import { Connection, knock, serverUrl, type Invitation, type Tokens } from "./connection.ts";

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
    history.replaceState(history.state, "", alone);
    return;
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

const banner = () => el("contact");
function trouble(text?: string) {
  banner().hidden = !text;
  if (text) el("contactText").textContent = text;
}
// Wait to be let in. The page has nothing to show before that.
export function join(to: Invitation, on: Pick<ConstructorParameters<typeof Connection>[2], "tick"> & { again(state: unknown, you: string): void }) {
  el("contactAlone").onclick = () => playAlone();
  trouble("Joining…");
  return new Promise<{ you: string; state: unknown; connection: Connection }>((resolve) => {
    let first = true;
    const connection: Connection = new Connection(to, tokens, {
      welcome({ you, state }) {
        trouble();
        if (!first) return on.again(state, you);
        first = false;
        resolve({ you, state, connection });
      },
      tick: on.tick,
      lost: () => trouble(first ? "Could not reach the server · Trying again…" : "Connection lost · Reconnecting…"),
      over: playAlone,
    });
  });
}

// The part of the menu for playing with friends.
export function friendsMenu(to?: Invitation) {
  const form = el("joinForm") as HTMLFormElement, note = el("joinNote");
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  document.body.classList.toggle("online", !!to);
  el("leave").onclick = () => playAlone();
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
      await knock({ server, name, key }, tokens);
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
