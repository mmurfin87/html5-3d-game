import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { reasons } from "../src/protocol.ts";
import { load, store } from "./files.ts";
import { Host, type Stored } from "./host.ts";

const { env } = process;
const key = env.HOMESHIP_KEY ?? "", port = Number(env.PORT ?? 8080), path = env.HOMESHIP_WORLD ?? "data/world.json";
if (key.length < 8) {
  console.error("Set HOMESHIP_KEY to a password of at least 8 characters. Everyone who plays needs it.");
  process.exit(1);
}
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
const sockets = new WebSocketServer({ server: http, maxPayload: 64 * 1024 });
const alive = new WeakSet<WebSocket>();
const strangers = new Set<WebSocket>(); // Not let in yet.
sockets.on("connection", (socket) => {
  if (strangers.size >= 32) return socket.terminate();
  strangers.add(socket);
  alive.add(socket);
  const patience = setTimeout(() => { if (!guest.admitted) socket.terminate(); }, 10_000);
  const guest = host.connect({
    send(text) {
      if (socket.readyState !== socket.OPEN) return;
      // They cannot keep up, and each message builds on the last.
      if (socket.bufferedAmount > 4e6) return socket.close(reasons.slow, "slow");
      socket.send(text);
    },
    // Wait before turning down a wrong password, to slow down guessing.
    close(code, reason) { setTimeout(() => socket.close(code, reason), reason === "key" ? 1000 : 0); },
  });
  socket.on("message", (data, binary) => {
    if (binary) return socket.close(reasons.protocol, "protocol");
    guest.receive(data.toString());
    if (guest.admitted) strangers.delete(socket);
  });
  socket.on("pong", () => alive.add(socket));
  socket.on("error", () => socket.terminate());
  socket.on("close", () => {
    clearTimeout(patience);
    strangers.delete(socket);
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
  log(`${stored ? "Loaded the world. " : "Started a new world. "}Listening on port ${at && typeof at === "object" ? at.port : port}`);
});
