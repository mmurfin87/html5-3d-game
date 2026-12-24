import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { dirname } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { reasons, type Reason } from "../src/protocol.ts";
import { load, store } from "./files.ts";
import { addressOf, Allowance, Porch, welcomes } from "./gate.ts";
import { Host, type Stored } from "./host.ts";

const { env } = process;
const key = env.HOMESHIP_KEY ?? "", port = Number(env.PORT ?? 8080), path = env.HOMESHIP_WORLD ?? "data/world.json";
if (key.length < 12) {
  console.error("Set HOMESHIP_KEY to a password of at least 12 characters. Everyone who plays needs it.");
  process.exit(1);
}
// The web pages that may connect, besides any on this computer.
const pages = (env.HOMESHIP_PAGES ?? "https://mmurfin87.github.io").split(",").map((page) => page.trim().replace(/\/$/, ""));
const proxied = env.HOMESHIP_PROXY === "1";
const log = (text: string) => console.log(new Date().toISOString(), text);
const stored = await load(path) as Stored | undefined;
const host = new Host({ key, log }, stored);
// By default the world stops when nobody is there.
host.world.keepsRunning = env.HOMESHIP_ALWAYS === "1";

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
      await store(path, host.store());
    } while (again);
  })().finally(() => { saving = undefined; });
}
const trySave = () => save().catch((error) => log("Could not save the world: " + error));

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
const from = (request: IncomingMessage) => addressOf(request.socket.remoteAddress, request.headers["x-forwarded-for"]?.toString(), proxied);
function warn(text: string) {
  if (warned.size >= 20 || warned.has(text)) return;
  warned.add(text);
  log(text);
}
const sockets = new WebSocketServer({
  server: http, maxPayload: 64 * 1024,
  verifyClient({ req }, answer) {
    if (!proxied && req.headers["x-forwarded-for"]) warn("Connections are coming through a proxy, so everyone seems to have one address. Set HOMESHIP_PROXY=1.");
    const { origin } = req.headers;
    if (!welcomes(pages, origin)) {
      warn(`Turned away the page ${JSON.stringify(origin?.slice(0, 100))}. Add it to HOMESHIP_PAGES if it is yours.`);
      answer(false, 403);
    } else if (!visits.take(from(req), now())) answer(false, 429);
    else answer(true);
  },
});
const alive = new WeakSet<WebSocket>();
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
  const address = from(request);
  strangers.enter(socket, address)?.terminate();
  alive.add(socket);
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
  });
  socket.on("message", (data, binary) => {
    if (binary || !guest.admitted && !guesses.left(address, now())) {
      guest.gone();
      return turnAway(socket, binary ? "protocol" : "busy");
    }
    guest.receive(data.toString());
    if (guest.admitted) strangers.leave(socket);
  });
  socket.on("pong", () => alive.add(socket));
  socket.on("close", () => {
    clearTimeout(patience);
    strangers.leave(socket);
    guest.gone();
  });
});
// Notice a connection that died without saying so.
setInterval(() => {
  for (const socket of sockets.clients) {
    if (!alive.delete(socket)) socket.terminate();
    else socket.ping();
  }
}, 10_000);

const tick = 1 / 60;
let last = performance.now(), carry = 0, ticks = 0, stopped = host.world.stopped;
setInterval(() => {
  const now = performance.now();
  // After a stall, carry on from here instead of racing to catch up.
  carry = Math.min(.25, carry + (now - last) / 1000);
  last = now;
  for (; carry >= tick; carry -= tick) {
    host.tick(tick);
    if (++ticks % 3 === 0) host.broadcast();
  }
  if (host.world.stopped !== stopped) {
    stopped = host.world.stopped;
    log(stopped ? "The world has stopped" : "The world is running");
    if (stopped) void trySave();
  }
}, 8);
setInterval(() => { if (!host.world.stopped) void trySave(); }, 60_000);

let leaving = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => {
  if (leaving) return;
  leaving = true;
  save().then(() => {
    log("Saved the world");
    process.exit(0);
  }, (error) => {
    log("Could not save the world: " + error);
    process.exit(1);
  });
});
http.on("error", (error) => {
  log("Could not start: " + error.message);
  process.exit(1);
});
http.listen(port, () => {
  const at = http.address();
  // For `npm run players`, which must not change the file while this runs.
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path + ".pid", String(process.pid));
  process.on("exit", () => rmSync(path + ".pid", { force: true }));
  log(`${stored ? "Loaded the world. " : "Started a new world. "}Listening on port ${at && typeof at === "object" ? at.port : port}`);
});
