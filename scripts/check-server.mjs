// Checks that a running server answers and holds off strangers, without joining it.
// Usage: node scripts/check-server.mjs https://play.example.com/server
// It uses up this address's connections, so wait a minute before playing from here.
import { randomBytes } from "node:crypto";
import http from "node:http";
import https from "node:https";

const url = new URL(process.argv[2] ?? "http://localhost:8080");
const { protocolVersion, reasons } = await import("../src/protocol.ts");
let failed = false;
function check(what, ok, got) {
  console.log(ok ? "ok  " : "FAIL", what, ok ? "" : `(got ${got})`);
  if (!ok) failed = true;
}
// The answer to asking for a WebSocket: 101 is yes.
const knock = (headers) => new Promise((resolve) => {
  const request = (url.protocol === "https:" ? https : http).get(url, { agent: false, timeout: 15_000,
    headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": randomBytes(16).toString("base64"), ...headers } });
  request.on("upgrade", (_, socket) => { socket.destroy(); resolve(101); });
  request.on("response", (response) => { response.resume(); resolve(response.statusCode); });
  request.on("timeout", () => request.destroy(Error("no answer")));
  request.on("error", (error) => resolve(error.message));
});

const health = await fetch(url.href.replace(/\/?$/, "/health")).then(async (r) => `${r.status} ${(await r.text()).trim()}`, (error) => error.message);
check("it is up", health === "200 ok", health);
const page = "https://mmurfin87.github.io";
let got = await knock({ Origin: page });
check("the game's page may connect", got === 101, got);
got = await knock({ Origin: "https://example.com" });
check("other pages may not", got === 403, got);
got = await new Promise((resolve) => {
  const socket = new WebSocket(url.href.replace(/^http/, "ws")), end = setTimeout(() => resolve("no answer"), 15_000);
  socket.onopen = () => socket.send(JSON.stringify({ t: "hello", version: protocolVersion, key: "not the password", name: "Check" }));
  socket.onclose = ({ code }) => { clearTimeout(end); resolve(code); };
});
check("a wrong password is refused", got === reasons.key, got);
// If made-up addresses were believed, each of these would seem to be someone new.
const many = await Promise.all(Array.from({ length: 45 }, (_, i) => {
  const address = `203.0.113.${i + 1}`;
  return knock({ "do-connecting-ip": address, "X-Forwarded-For": address });
}));
check("one address cannot connect without end, or make up others", many.includes(429), [...new Set(many)].join(", "));
process.exit(failed ? 1 : 0);
