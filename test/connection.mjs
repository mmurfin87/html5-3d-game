import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { WebSocketServer } from "ws";
import { Host } from "../server/host.ts";
import { Connection, knock, serverUrl } from "../src/connection.ts";

test("a server's address can be typed loosely", () => {
  for (const [typed, url] of [["play.example.com", "wss://play.example.com/"], [" localhost:8080 ", "ws://localhost:8080/"], ["https://play.example.com/ship", "wss://play.example.com/ship"],
    ["ws://192.168.0.4:8080", "ws://192.168.0.4:8080/"], ["127.0.0.1:9000", "ws://127.0.0.1:9000/"], ["localhost.example.com", "wss://localhost.example.com/"]])
    assert.equal(serverUrl(typed), url);
  for (const typed of ["", "   ", "ftp://play.example.com", "two words"]) assert.throws(() => serverUrl(typed), /address/, typed);
  // A page served securely cannot connect any other way, except to this computer.
  assert.throws(() => serverUrl("ws://192.168.0.4:8080", true), /wss/);
  assert.equal(serverUrl("localhost:8080", true), "ws://localhost:8080/");
});

test("a browser gets in, loses touch, and comes back as the same player", async () => {
  const key = "correct horse", host = new Host({ key });
  let sockets, port = 0;
  async function start() {
    sockets = new WebSocketServer({ port });
    await once(sockets, "listening");
    ({ port } = sockets.address());
    sockets.on("connection", (socket) => {
      const guest = host.connect({ send: (text) => socket.send(text), close: (code, reason) => socket.close(code, reason) });
      socket.on("message", (data) => guest.receive(data.toString()));
      socket.on("close", () => guest.gone());
    });
  }
  function stop() {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    return once(sockets, "close");
  }
  const saved = new Map(), tokens = { get: (s) => saved.get(s), set: (s, t) => { saved.set(s, t); } };
  await start();
  const beat = setInterval(() => { host.tick(1 / 60); host.broadcast(); }, 10), server = `ws://localhost:${port}/`;
  const who = { server, key, name: "Ann" }, seen = [];
  let more = () => {};
  const until = (done) => new Promise((resolve) => { (more = () => { if (done()) resolve(); })(); });
  const note = (what) => (m) => { seen.push([what, m]); more(); };
  const connections = [], connect = () => {
    const c = new Connection(who, tokens, { welcome: note("in"), tick: note("tick"), lost: note("lost"), over: note("over") });
    connections.push(c);
    return c;
  };
  const count = (what) => seen.filter(([w]) => w === what).length;
  try {
    await assert.rejects(knock({ ...who, key: "wrong" }, tokens), /password/);
    assert.equal(saved.size, 0);
    assert.equal(await knock(who, tokens), "p1");
    const first = connect();
    await until(() => count("tick") > 2);
    assert.equal(seen[0][1].you, "p1");
    first.send(JSON.stringify({ t: "do", n: 1, command: { do: "pace", fast: true } }));
    await until(() => seen.at(-1)[1]?.done === 1);
    assert.ok(host.world.fast);
    await stop();
    await until(() => count("lost") > 0);
    assert.ok(!first.online);
    await start();
    await until(() => count("in") === 2);
    assert.equal(seen.findLast(([w]) => w === "in")[1].you, "p1");
    // The same player joining again elsewhere ends this one for good.
    connect();
    await until(() => count("over") > 0);
    assert.match(seen.find(([w]) => w === "over")[1], /somewhere else/);
    assert.equal(host.world.players.length, 1);
    await stop();
    await assert.rejects(knock(who, tokens), /reach/);
  } finally {
    clearInterval(beat);
    for (const c of connections) c.close();
    if (sockets.address()) await stop();
  }
});
