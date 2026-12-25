import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import WebSocket from "ws";
import { addressOf, Allowance, Porch, welcomes } from "../server/gate.ts";
import { Host, without } from "../server/host.ts";
import { protocolVersion, reasons } from "../src/protocol.ts";
import { bareChassis, camperVan, homeship } from "../src/ship.ts";

// Things that strangers, broken pages and unkind friends might do to a server.

const key = "correct horse", tick = 1 / 60, pause = (ms) => new Promise((r) => setTimeout(r, ms));
const hello = (name, token, more) => ({ t: "hello", version: protocolVersion, key, name, token, ...more });
function visitor(host, first) {
  const me = { n: 0 };
  const link = host.connect({ send: (text) => { const m = JSON.parse(text); if (m.t === "welcome") Object.assign(me, { id: m.you, token: m.token }); }, close: (_, reason) => { me.closed = reason; } });
  link.receive(JSON.stringify(first));
  return Object.assign(me, { gone: link.gone, say: link.receive, do: (command) => link.receive(JSON.stringify({ t: "do", n: ++me.n, command })) });
}

test("an allowance runs out and comes back", () => {
  const a = new Allowance(3, 10);
  assert.deepEqual([0, 0, 0, 0].map((t) => a.take("x", t)), [true, true, true, false]);
  assert.deepEqual([a.left("x", 9), a.left("y", 9), a.take("x", 10), a.take("x", 11), a.left("x", 1000)], [0, 3, true, false, 3]);
});

test("someone waiting at the door makes room for the next", () => {
  const porch = new Porch(4, 2);
  assert.deepEqual([["a1", "a"], ["a2", "a"], ["a3", "a"], ["b1", "b"], ["b2", "b"], ["c1", "c"]].map(([who, from]) => porch.enter(who, from)),
    [undefined, undefined, "a1", undefined, undefined, "a2"]);
  porch.leave("b1");
  assert.equal(porch.size, 3);
});

test("an address cannot be made up", () => {
  for (const [socket, forwarded, address] of [["::ffff:10.0.0.1", undefined, "10.0.0.1"], ["127.0.0.1", "9.9.9.9, 8.8.8.8", "8.8.8.8"],
    ["127.0.0.1", "nonsense", "127.0.0.1"], ["2001:db8:1:2:3:4:5:6", undefined, "2001:db8:1:2::"], ["2001:DB8:1:0002::9", undefined, "2001:db8:1:2::"], ["::1", undefined, "0:0:0:0::"]])
    assert.equal(addressOf(socket, forwarded), address);
});

test("only the game's own pages may connect", () => {
  const pages = ["https://play.example.com"];
  for (const origin of [undefined, "https://play.example.com", "http://localhost:5173", "http://127.0.0.1", "http://[::1]:4173"]) assert.ok(welcomes(pages, origin), origin);
  for (const origin of ["null", "", "https://example.com", "https://play.example.com.evil.example", "https://localhost.evil.example", "http://play.example.com"]) assert.ok(!welcomes(pages, origin), origin);
});

test("asking for many layouts holds nobody up, and the last one wins", () => {
  const host = new Host({ key }), ann = visitor(host, hello("Ann")), bo = visitor(host, hello("Bo")), [ship] = host.world.voyages;
  let built = 0;
  const { install } = ship;
  ship.install = function (plan) { built++; return install.call(this, plan); };
  for (let i = 0; i < 100; i++) ann.do({ do: "layout", plan: i % 2 ? homeship() : camperVan() });
  ann.do({ do: "layout", plan: bareChassis() });
  assert.equal(built, 1);
  for (let i = 0; i < 60 * 20 && built < 2; i++) host.tick(tick);
  assert.deepEqual([built, ann.closed, { ...ship.craft.structure.plan }], [2, undefined, bareChassis()]);
  // Someone who leaves takes their request with them.
  bo.do({ do: "layout", plan: camperVan() });
  bo.gone();
  for (let i = 0; i < 60 * 20; i++) host.tick(tick);
  assert.equal(built, 2);
});

test("long messages use up what someone may send", () => {
  const host = new Host({ key }), ann = visitor(host, hello("Ann")), long = JSON.stringify({ t: "do", n: 1, command: { do: "resist", extra: "x".repeat(60_000) } });
  let sent = 0;
  while (!ann.closed && sent < 100) { ann.say(long); sent++; }
  assert.ok(sent <= 3, `${sent} sent`);
});

test("new names cannot take every place, and friends still get back in", () => {
  const host = new Host({ key, patience: 1 }), first = visitor(host, hello("Ann"));
  first.gone();
  let last;
  for (let i = 0; i < 60; i++) (last = visitor(host, hello("Bot"))).gone();
  assert.deepEqual([last.closed, host.world.players.length], ["busy", 8]);
  const ann = visitor(host, hello("Ann", first.token));
  assert.deepEqual([ann.id, ann.closed], ["p1", undefined]);
  for (let i = 0; i < 601; i++) host.tick(1);
  assert.equal(visitor(host, hello("Cy")).id, "p9");
});

test("a place can be given up, and nobody else gets that number", () => {
  const host = new Host({ key }), [ann, bo, cy] = ["Ann", "Bo", "Cy"].map((name) => visitor(host, hello(name)));
  const stored = without(JSON.parse(JSON.stringify(host.store())), [bo.id, cy.id]), next = new Host({ key }, stored);
  assert.deepEqual(next.world.players.map((p) => p.id), ["p1"]);
  assert.deepEqual([visitor(next, hello("Ann", ann.token)).id, visitor(next, hello("Cy", cy.token)).id], ["p1", "p4"]);
  // It is remembered from then on, and by worlds from before it was kept.
  const again = JSON.parse(JSON.stringify(next.store()));
  assert.equal(again.last, 4);
  delete again.last;
  assert.equal(visitor(new Host({ key }, again), hello("Dee")).id, "p5");
});

// A frame as a browser would send it, or not quite.
function frame(data, { op = 1, rsv = 0, mask = true, length } = {}) {
  data = Buffer.from(data);
  const n = length ?? data.length, bit = mask ? 128 : 0;
  const head = n < 126 ? [bit | n] : [bit | 126, n >> 8 & 255, n & 255];
  return Buffer.concat([Buffer.from([128 | rsv << 4 | op, ...head]), Buffer.alloc(mask ? 4 : 0), data]);
}
const upgrade = () => `GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n`;

test("a real server stands up to strangers", { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "homeship-")), file = join(dir, "world.json"), run = promisify(execFile);
  const env = { ...process.env, HOMESHIP_MAP: "highway", HOMESHIP_KEY: key, HOMESHIP_WORLD: file, HOMESHIP_PROXY: "1", HOMESHIP_OPEN_PAGES: "https://play.example.com/, ", PORT: "0" };
  const server = spawn(process.execPath, ["server/main.ts"], { env, stdio: ["ignore", "pipe", "pipe"] }), held = [];
  let out = "";
  const exit = once(server, "exit").then(([code]) => code);
  const port = await new Promise((resolve) => {
    for (const s of [server.stdout, server.stderr]) s.on("data", (d) => { out += d; const m = /Listening on port (\d+)/.exec(out); if (m) resolve(Number(m[1])); });
    void exit.then(() => resolve(undefined));
  });
  // Through a proxy that says where each one comes from.
  function raw(from, bytes = "") {
    const socket = connect(port, "127.0.0.1");
    socket.on("error", () => {});
    socket.write(Buffer.concat([Buffer.from(upgrade() + `X-Forwarded-For: ${from}\r\n\r\n`), Buffer.from(bytes)]));
    held.push(socket);
    return socket;
  }
  async function visit(from, first, origin) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { "X-Forwarded-For": from, ...origin && { Origin: origin } } });
    held.push({ destroy: () => socket.terminate() });
    let status;
    socket.on("error", (error) => { status = Number(/\d+$/.exec(error.message)?.[0]); });
    socket.on("open", () => socket.send(JSON.stringify(first)));
    return Promise.race([once(socket, "message").then(([m]) => { const { t, you, token } = JSON.parse(m); return { t, you, token, socket }; }, () => status),
      once(socket, "close").then(([code]) => status ?? code)]);
  }
  const well = async () => {
    assert.equal(server.exitCode, null, out);
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/health`)).text(), "ok\n");
  };
  try {
    // Fill every place at the door from many addresses, then send broken frames.
    for (let i = 0; i < 220; i++) raw(`10.0.${i % 40}.1`);
    await pause(300);
    const broken = [["x", { rsv: 7 }], ["x", { op: 3 }], ["x", { op: 11 }], ["x", { mask: false }], [[5], { op: 8 }], [[0xff, 0xfe]], ["x", { op: 0 }], ["x", { op: 2 }], ["x".repeat(10), { length: 9000 }], ["x", { op: 9, length: 200 }]];
    for (const [i, [data, options]] of broken.entries()) raw(`10.1.${i}.1`, frame(data, options));
    raw("10.1.99.1", "\0".repeat(5000));
    await pause(300);
    await well();
    // A friend gets in all the same.
    const ann = await visit("10.2.0.1", hello("Ann"), "https://mmurfin87.github.io");
    assert.deepEqual([ann.t, ann.you], ["welcome", "p1"]);
    ann.socket.terminate();
    // Other websites do not.
    assert.equal(await visit("10.2.0.2", hello("Bo"), "https://evil.example"), 403);
    // The server's own page needs no password, and others still do.
    const bare = hello("Cy", ann.token, { key: "" });
    assert.equal((await visit("10.2.0.3", bare, "https://play.example.com")).you, "p1");
    for (const origin of [undefined, "https://mmurfin87.github.io"]) assert.equal(await visit("10.2.0.4", bare, origin), reasons.key);
    // Ten wrong passwords, and then not even the right one, but only from there.
    const guess = () => Promise.all(Array.from({ length: 6 }, () => visit("10.3.0.1", hello("Eve", undefined, { key: "password1234" }))));
    const guesses = [...await guess(), ...await guess()];
    assert.deepEqual([reasons.key, reasons.busy].map((code) => guesses.filter((g) => g === code).length), [10, 2]);
    assert.equal(await visit("10.3.0.1", hello("Eve")), reasons.busy);
    assert.equal((await visit("10.3.0.2", hello("Bo"))).you, "p2");
    // Nor can one address connect again and again.
    const many = await Promise.all(Array.from({ length: 40 }, () => visit("10.4.0.1", { t: "nonsense" })));
    assert.ok(many.filter((code) => code === 429).length >= 8, String(many));
    await well();
    // The owner can remove players, but only while the server is not running.
    const players = (...args) => run(process.execPath, ["server/players.ts", ...args], { env });
    assert.equal(Number(await readFile(file + ".pid", "utf8")), server.pid);
    server.kill("SIGTERM");
    assert.equal(await exit, 0);
    assert.equal((await players()).stdout, "p1 Cy\np2 Bo\n");
    await writeFile(file + ".pid", String(process.pid));
    await assert.rejects(players("remove", "p2"), /Stop the server first/);
    await rm(file + ".pid");
    await assert.rejects(players("remove", "p7"), /Nobody here is p7/);
    await assert.rejects(players("delete", "p2"), /Usage/);
    assert.equal((await players("remove", "p2")).stdout, "Removed p2 Bo\n");
    const { save, tokens, last } = JSON.parse(await readFile(file, "utf8"));
    assert.deepEqual([save.players.map((p) => p.id), Object.keys(tokens), last], [["p1"], ["p1"], 2]);
  } finally {
    for (const socket of held) socket.destroy();
    if (server.exitCode === null) server.kill("SIGKILL");
    await rm(dir, { recursive: true, force: true });
  }
});
