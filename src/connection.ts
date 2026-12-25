import type { Detail, Note } from "./contact.ts";
import type { PlayerId } from "./player.ts";
import { protocolVersion, reasons, type Reason, type ToBrowser, type ToServer } from "./protocol.ts";

// Getting into a world on a server, and back in after losing touch.

export type Invitation = { server: string; key: string; name: string };
// Remembers what lets this browser have the same player again.
export type Tokens = { get(server: string): string | undefined; set(server: string, token: string): void };
type Welcome = Extract<ToBrowser, { t: "welcome" }>;
type Tick = Extract<ToBrowser, { t: "tick" }>;

const words: Record<Reason, string> = {
  key: "That password is not right.",
  version: "This page and the server are different versions. Reload the page. If that does not help, the server needs updating.",
  full: "That world is full.",
  replaced: "You joined this world from somewhere else.",
  protocol: "The server did not understand this page.",
  slow: "Your connection could not keep up.",
  busy: "There have been too many tries. Wait a few minutes, then try again.",
};
const reasonFor = (code: number) => (Object.keys(reasons) as Reason[]).find((r) => reasons[r] === code);

// The address of a server as someone would type it: wss, or ws on this computer.
export function serverUrl(text: string, secure = false) {
  const trimmed = text.trim(), named = /^[a-z]+:\/\//i.test(trimmed);
  const here = /^([a-z]+:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(trimmed);
  let url: URL;
  try { url = new URL(named ? trimmed.replace(/^http/i, "ws") : (here ? "ws://" : "wss://") + trimmed); } catch { throw Error("Enter the server’s address, such as play.example.com."); }
  if (!/^wss?:$/.test(url.protocol) || !url.hostname) throw Error("Enter the server’s address, such as play.example.com.");
  if (secure && url.protocol === "ws:" && !here) throw Error("This page can only join servers with a secure address, starting with wss://.");
  url.hash = "";
  return url.href;
}

type Handlers = {
  welcome(m: Welcome): void;
  tick(m: Tick): void;
  // Out of touch, and trying again.
  lost(): void;
  // Turned away for good.
  over(why: string): void;
  // The server's answer to `develop`.
  developer?(ok: boolean, why?: string): void;
  // Everything that happens to the connection, for the record.
  note?: Note;
};
const silence = 6000; // The server is never quiet for this long.
export const lull = 750; // Or usually for this long. Messages come 20 times a second.
export const restarting = 1012; // The code it closes connections with when it stops.

export class Connection {
  readonly #to: Invitation;
  readonly #tokens: Tokens;
  readonly #on: Handlers;
  #socket?: WebSocket;
  #admitted = false;
  #known = false; // It has let this page in before.
  #tries = 0;
  #timer?: ReturnType<typeof setTimeout>;
  #done = false;
  #opened = 0;
  #joined = 0;
  #heard = 0;
  constructor(to: Invitation, tokens: Tokens, on: Handlers) {
    this.#to = to;
    this.#tokens = tokens;
    this.#on = on;
    this.#open();
  }
  get online() { return this.#admitted; }
  // How long since the last message, in milliseconds.
  get quiet() { return performance.now() - this.#heard; }
  send(text: string) { if (this.#admitted) this.#socket?.send(text); }
  // Ask to use the weather and enemies consoles.
  develop(key: string) { this.send(JSON.stringify({ t: "developer", key } satisfies ToServer)); }
  close() {
    this.#done = true;
    this.#admitted = false;
    clearTimeout(this.#timer);
    this.#socket?.close();
  }
  #open() {
    const { server, key, name } = this.#to;
    let socket: WebSocket;
    try { socket = new WebSocket(server); } catch { return this.#end("That is not an address this page can connect to."); }
    this.#socket = socket;
    this.#opened = this.#heard = performance.now();
    this.#joined = 0;
    const current = () => socket === this.#socket && !this.#done;
    const listen = () => {
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => {
        // This page may be what was stuck, with messages still waiting to be read.
        this.#timer = setTimeout(() => {
          if (!current()) return;
          socket.close();
          this.#lost({ why: "silent" });
        }, 1000);
      }, silence);
    };
    listen();
    socket.onopen = () => {
      if (current()) socket.send(JSON.stringify({ t: "hello", version: protocolVersion, key, name, token: this.#tokens.get(server) }));
    };
    socket.onmessage = ({ data }) => {
      if (!current()) return;
      listen();
      const { quiet } = this;
      this.#heard = performance.now();
      if (this.#admitted && quiet > lull) this.#on.note?.("stalled", { ms: Math.round(quiet) });
      const m = JSON.parse(data) as ToBrowser;
      if (m.t === "tick") return this.#on.tick(m);
      if (m.t === "developer") return this.#on.developer?.(m.ok, m.why);
      this.#tokens.set(server, m.token);
      this.#admitted = this.#known = true;
      this.#tries = 0;
      this.#joined = this.#heard;
      this.#on.note?.("joined", { as: m.you, tookMs: Math.round(this.#heard - this.#opened), server: m.run });
      this.#on.welcome(m);
    };
    socket.onclose = ({ code, reason: said, wasClean }) => {
      if (!current()) return;
      const reason = reasonFor(code);
      if (reason && reason !== "slow" && !(reason === "busy" && this.#known)) this.#end(words[reason]);
      else this.#lost({ why: code === restarting ? "server restarting" : reason ?? "closed", code, said: said || undefined, clean: wasClean });
    };
  }
  #lost(how: Detail) {
    const now = performance.now();
    if (this.#admitted) this.#on.note?.("lost", { ...how, afterMs: Math.round(now - this.#joined), quietMs: Math.round(this.quiet) });
    else this.#on.note?.("could not join", { ...how, tookMs: Math.round(now - this.#opened), tries: Math.max(1, this.#tries) });
    this.#admitted = false;
    this.#socket = undefined;
    clearTimeout(this.#timer);
    this.#on.lost();
    if (this.#done) return;
    this.#timer = setTimeout(() => this.#open(), Math.min(8000, 500 * 2 ** this.#tries++));
  }
  #end(why: string) {
    this.#on.note?.("turned away", { why });
    this.close();
    this.#on.over(why);
  }
}

// See whether a server lets them in, without staying.
export function knock(to: Invitation, tokens: Tokens, note?: Note) {
  return new Promise<PlayerId>((resolve, reject) => {
    const connection: Connection = new Connection(to, tokens, {
      welcome(m) {
        connection.close();
        resolve(m.you);
      },
      tick() {},
      lost() {
        connection.close();
        reject(Error("Could not reach that server."));
      },
      over: (why) => reject(Error(why)),
      note: (what, detail) => { if (what !== "joined") note?.(what, detail); },
    });
  });
}
