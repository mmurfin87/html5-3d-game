// First, because the rest loads whichever map this says.
import "./map.ts";
import { createServer, type IncomingMessage } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { multitude } from "../src/herd.ts";
import { openMap } from "../src/mapWindow.ts";
import { reasons, type Reason } from "../src/protocol.ts";
import { region } from "../src/region.ts";
import { addressOf, Allowance, Porch, welcomes } from "./gate.ts";
import { Host, without, type Stored } from "./host.ts";
import { keeper } from "./keeper.ts";

const { env } = process;
const key = env.HOMESHIP_KEY ?? "", port = Number(env.PORT ?? 8080);
if (key.length < 8) {
  console.error("Set HOMESHIP_KEY to a password of at least 8 characters. Everyone who plays needs it.");
  process.exit(1);
}
// The password for the weather and enemies consoles. Without one, nobody can use them here.
const developerKey = env.HOMESHIP_DEV_KEY || undefined;
if (developerKey && developerKey.length < 8) {
  console.error("Set HOMESHIP_DEV_KEY to a password of at least 8 characters, or leave it out.");
  process.exit(1);
}
const list = (text = "") => text.split(",").map((page) => page.trim().replace(/\/$/, "")).filter(Boolean);
// The web pages that need no password. This only spares friends from typing it:
// a program can say it is any page.
const open = list(env.HOMESHIP_OPEN_PAGES);
// Those that may connect, besides any on this computer.
const pages = [...list(env.HOMESHIP_PAGES ?? "https://mmurfin87.github.io"), ...open];
// The header a proxy in front puts each visitor's address in.
const proxy = env.HOMESHIP_PROXY === "1" ? "x-forwarded-for" : env.HOMESHIP_PROXY?.toLowerCase();
const log = (text: string) => console.log(new Date().toISOString(), text);
const kept = await keeper(env, (why) => {
  log("Lost the world, so stopping: " + why);
  process.exit(1);
});
// The roads, buildings and hills of the map the world is on, loaded as it goes.
const map = await openMap();
// Another server may still have the world, while this one takes over from it.
let host: Host | undefined, start: string | undefined;
async function begin() {
  if (!await kept.claim("server")) return false;
  let stored = await kept.read() as Stored | undefined;
  // Once for each new value, so it does no harm to leave this set either.
  start = env.HOMESHIP_START_OVER || stored?.start;
  if (stored && stored.start !== start) {
    log("Starting over");
    stored = undefined;
  }
  // Nobody gets these numbers again, so it does no harm to leave this set.
  const gone = (env.HOMESHIP_REMOVE ?? "").split(",").map((id) => id.trim()), leaving = stored?.save.players.filter((p) => gone.includes(p.id)) ?? [];
  if (stored && leaving.length) stored = without(stored, gone);
  const next = new Host({ key, developerKey, log, herds: multitude }, stored, map);
  // By default the world stops when nobody is there.
  next.world.keepsRunning = env.HOMESHIP_ALWAYS === "1";
  // A new world's first trip is planned before anyone is let in.
  await next.ready;
  host = next;
  for (const { id } of leaving) log(`Removed ${id}`);
  log(`${stored ? "Loaded the world" : "Started a new world"} on ${region}`);
  run(next);
  return true;
}

let leaving = false;
// Save one at a time, and once more if something asked for it meanwhile.
let saving: Promise<void> | undefined, again = false;
function save(): Promise<void> {
  if (saving) {
    again = true;
    return saving;
  }
  return saving = (async () => {
    do {
      again = false;
      if (host) await kept.write({ ...host.store(), start });
    } while (again);
  })().finally(() => { saving = undefined; });
}
const trySave = async () => leaving || save().catch((error) => log("Could not save the world: " + error));

const http = createServer((request, response) => {
  const ok = request.method === "GET" && request.url === "/health";
  response.writeHead(ok ? 200 : 404, { "content-type": "text/plain" }).end(ok ? "ok\n" : "Not found\n");
});
// Do not hold on to those who connect and then say nothing.
http.headersTimeout = http.requestTimeout = 10_000;
http.maxConnections = 2000;

// Each address gets plenty of connections for a household whose network comes and
// goes, but few wrong passwords.
const now = () => performance.now() / 1000;
const visits = new Allowance(30, 2), guesses = new Allowance(10, 60), warned = new Set<string>();
const from = (request: IncomingMessage) => addressOf(request.socket.remoteAddress, proxy && request.headers[proxy]?.toString());
function warn(text: string) {
  if (warned.size >= 20 || warned.has(text)) return;
  warned.add(text);
  log(text);
}
const sockets = new WebSocketServer({
  server: http, maxPayload: 64 * 1024,
  verifyClient({ req }, answer) {
    if (!proxy && req.headers["x-forwarded-for"]) warn("Connections are coming through a proxy, so everyone seems to have one address. Set HOMESHIP_PROXY.");
    if (proxy && !req.headers[proxy]) warn(`Connections are coming without ${proxy}, so everyone seems to have one address. Check HOMESHIP_PROXY.`);
    const { origin } = req.headers;
    if (!welcomes(pages, origin)) {
      warn(`Turned away the page ${JSON.stringify(origin?.slice(0, 100))}. Add it to HOMESHIP_PAGES if it is yours.`);
      answer(false, 403);
    } else if (!host || leaving) answer(false, 503); // They will try again.
    else if (!visits.take(from(req), now())) answer(false, 429);
    else answer(true);
  },
});
const alive = new WeakSet<WebSocket>();
const silent = new WeakSet<WebSocket>(); // Cut off for not answering.
const strangers = new Porch<WebSocket>(); // Not let in yet.
// Say why, but do not wait long for them to go.
function turnAway(socket: WebSocket, reason: Reason) {
  if (socket.readyState !== socket.OPEN) return;
  socket.close(reasons[reason], reason);
  setTimeout(() => socket.terminate(), 1000);
}
sockets.on("connection", (socket, request) => {
  // Before anything else, because an error that nobody handles stops the server.
  socket.on("error", () => socket.terminate());
  if (!host) return socket.terminate();
  const address = from(request);
  strangers.enter(socket, address)?.terminate();
  alive.add(socket);
  const arrived = now();
  let heard = arrived;
  const patience = setTimeout(() => { if (!guest.admitted) socket.terminate(); }, 5000);
  const guest = host.connect({
    send(text) {
      if (socket.readyState !== socket.OPEN) return;
      // They cannot keep up, and each message builds on the last.
      if (socket.bufferedAmount > 4e6) return turnAway(socket, "slow");
      socket.send(text);
    },
    // Wait before turning down a wrong password, to slow down guessing.
    close(_, reason) {
      if (reason === "key") guesses.take(address, now());
      setTimeout(() => turnAway(socket, reason), reason === "key" ? 1000 : 0);
    },
  }, !!request.headers.origin && open.includes(request.headers.origin), address);
  socket.on("message", (data, binary) => {
    heard = now();
    if (binary || !guest.admitted && !guesses.left(address, now())) {
      guest.gone();
      return turnAway(socket, binary ? "protocol" : "busy");
    }
    guest.receive(data.toString());
    if (guest.admitted) strangers.leave(socket);
  });
  socket.on("pong", () => {
    heard = now();
    alive.add(socket);
  });
  socket.on("close", (code) => {
    clearTimeout(patience);
    strangers.leave(socket);
    guest.gone(`${silent.has(socket) ? "did not answer" : "code " + code}, here for ${(now() - arrived).toFixed(1)} s, last heard from ${(now() - heard).toFixed(1)} s ago`);
  });
});
// Notice a connection that died without saying so.
setInterval(() => {
  for (const socket of sockets.clients) {
    if (alive.delete(socket)) socket.ping();
    else {
      silent.add(socket);
      socket.terminate();
    }
  }
}, 10_000);

const tick = 1 / 60;
function run(host: Host) {
  let last = performance.now(), carry = 0, ticks = 0, stopped = host.world.stopped;
  let load = 0; // The share of its time that the world takes, lately.
  setInterval(() => {
    const now = performance.now();
    // After a stall, carry on from here instead of racing to catch up.
    const passed = now - last;
    carry = Math.min(.25, carry + passed / 1000);
    last = now;
    for (; carry >= tick; carry -= tick) {
      host.tick(tick);
      if (++ticks % 3 === 0) host.broadcast();
    }
    // Averaged over about five seconds.
    load += ((performance.now() - now) / Math.max(1, passed) - load) * Math.min(1, passed / 5000);
    if (host.strained ? load < .5 : load > .7) {
      host.strained = !host.strained;
      log(host.strained ? "Short of time, so no more zombies for now" : "Keeping up again");
    }
    if (host.world.stopped !== stopped) {
      stopped = host.world.stopped;
      log(stopped ? "The world has stopped" : "The world is running");
      if (stopped) void trySave();
    }
  }, 8);
  setInterval(() => { if (!host.world.stopped) void trySave(); }, 60_000);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => {
  if (leaving) return;
  leaving = true;
  save().then(() => kept.release()).then(() => {
    if (host) log("Saved the world");
    // Say why, so that nobody takes it for a fault.
    for (const socket of sockets.clients) socket.close(1012, "restarting");
    setTimeout(() => process.exit(0), sockets.clients.size ? 250 : 0);
  }, (error) => {
    log("Could not save the world: " + error);
    process.exit(1);
  });
});
http.on("error", (error) => {
  log("Could not start: " + error.message);
  process.exit(1);
});
// If the world cannot be read, find out before taking over from a server that can.
const before = await kept.read() as Stored | undefined;
if (before) await new Host({ key, herds: multitude }, before, map).ready;
const ready = await begin();
http.listen(port, () => {
  const at = http.address();
  log(`Listening on port ${at && typeof at === "object" ? at.port : port}`);
});
if (!ready) {
  log("Another server has the world. Waiting for it to finish");
  while (!await begin()) await new Promise((resolve) => setTimeout(resolve, 500));
}
