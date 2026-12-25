import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { chmodSync, chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import WebSocket from "ws";
import { protocolVersion } from "../src/protocol.ts";

// A world kept in Postgres, with a real one. GitHub's machines have it installed.
const at = "/usr/lib/postgresql", version = existsSync(at) ? readdirSync(at).find((v) => existsSync(join(at, v, "bin/initdb"))) : undefined;
const key = "correct horse", hello = (name, token) => JSON.stringify({ t: "hello", version: protocolVersion, key, name, token });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test("servers hand a world in Postgres over to one another", { skip: !version && !process.env.CI && "Postgres is not installed", timeout: 90_000 }, async () => {
  const bin = (name) => join(at, version, "bin", name), dir = mkdtempSync(join(tmpdir(), "homeship-pg-")), data = join(dir, "data"), running = [];
  // Postgres will not run as root.
  const root = process.getuid() === 0, [uid, gid] = root ? ["-u", "-g"].map((o) => Number(spawnSync("id", [o, "postgres"]).stdout)) : [];
  const as = root ? { uid, gid } : {}, quiet = { ...as, cwd: dir, stdio: "ignore" };
  chmodSync(dir, 0o755);
  if (root) chownSync(dir, uid, gid);
  const free = createServer().listen(0, "127.0.0.1");
  await once(free, "listening");
  const { port } = free.address();
  free.close();
  let admin;
  async function serve(env = {}) {
    const url = `postgres://homeship:secret-word@localhost:${port}/homeship`;
    const server = spawn(process.execPath, ["server/main.ts"], { env: { ...process.env, HOMESHIP_MAP: "highway", HOMESHIP_KEY: key, DATABASE_URL: url, PORT: "0", ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    running.push(server);
    const exit = once(server, "exit").then(([code]) => code);
    for (const s of [server.stdout, server.stderr]) s.on("data", (d) => { out += d; });
    const says = async (what) => { while (!what.test(out)) { if (server.exitCode !== null) return; await pause(20); } return what.exec(out); };
    const me = { exit, says, said: () => out, stop() { server.kill("SIGTERM"); return exit; } };
    me.port = Number((await says(/Listening on port (\d+)/))?.[1]);
    return me;
  }
  async function visit(server, name, token) {
    const socket = new WebSocket(`ws://localhost:${server.port}`);
    socket.on("error", () => {});
    socket.on("open", () => socket.send(hello(name, token)));
    const m = await Promise.race([once(socket, "message").then(([m]) => JSON.parse(m), () => undefined), once(socket, "close").then(() => undefined)]);
    return m && { ...m, socket, far: m.state.vehicles[0].journey.distance };
  }
  const players = (...args) => spawnSync(process.execPath, ["server/players.ts", ...args], { encoding: "utf8", env: { ...process.env, HOMESHIP_MAP: "highway", DATABASE_URL: `postgres://homeship:secret-word@localhost:${port}/homeship` } });
  try {
    execFileSync(bin("initdb"), ["-D", data, "-U", "admin", "-A", "trust", "--no-sync"], quiet);
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", join(data, "server.key"), "-out", join(data, "server.crt")], quiet);
    chmodSync(join(data, "server.key"), 0o600);
    const postgres = spawn(bin("postgres"), ["-D", data, "-p", String(port), "-k", dir, "-c", "fsync=off", "-c", "ssl=on"], quiet);
    running.push(postgres);
    for (let i = 0; ; i++) {
      admin = new pg.Client({ host: "localhost", port, user: "admin", database: "postgres" });
      try { await admin.connect(); break; } catch (error) { if (i > 100) throw error; await pause(100); }
    }
    admin.on("error", () => {});
    await admin.query("create role homeship login password 'secret-word'");
    await admin.query("create database homeship");
    await admin.query("grant create on database homeship to homeship");
    // Someone plays, and leaves the server to save.
    const first = await serve();
    const ann = await visit(first, "Ann"), bo = await visit(first, "Bo");
    assert.deepEqual([ann.you, bo.you], ["p1", "p2"]);
    // The next server is up, but lets nobody in while the first has the world.
    const second = await serve();
    assert.match(second.said(), /Waiting for it to finish/);
    assert.equal(await (await fetch(`http://localhost:${second.port}/health`)).text(), "ok\n");
    assert.equal(await visit(second, "Ann", ann.token), undefined);
    assert.match(players("remove", "p2").stderr, /Stop the server first/);
    await pause(1000);
    assert.equal(await first.stop(), 0);
    await second.says(/Loaded the world/);
    const again = await visit(second, "Ann", ann.token);
    assert.equal(again.you, "p1");
    assert.ok(again.far > ann.far + 5, `${again.far} from ${ann.far}`);
    assert.equal(players().stdout, "p1 Ann\np2 Bo\n");
    // One that loses its connection stops, because it could not save.
    const ended = second.exit;
    await admin.query("select pg_terminate_backend(pid) from pg_stat_activity where application_name = 'homeship'");
    assert.equal(await ended, 1);
    // The next one starts from the last save, without someone the owner has removed.
    const third = await serve({ HOMESHIP_REMOVE: "p2, p9", DATABASE_CA_CERT: readFileSync(join(data, "server.crt"), "utf8").replaceAll("\n", "\\n") });
    assert.match(third.said(), /Removed p2\n/);
    assert.equal((await admin.query("select ssl from pg_stat_ssl join pg_stat_activity using (pid) where application_name = 'homeship'")).rows[0].ssl, true);
    assert.deepEqual([(await visit(third, "Bo", bo.token)).you, (await visit(third, "Ann", ann.token)).you], ["p3", "p1"]);
    assert.equal(await third.stop(), 0);
    assert.equal(players().stdout, "p1 Ann\np3 Bo\n");
    assert.equal(players("remove", "p3").stdout, "Removed p3 Bo\n");
    // The owner can start over, once for each value.
    for (const [env, name, you] of [[{ HOMESHIP_START_OVER: "a" }, "Cy", "p1"], [{ HOMESHIP_START_OVER: "a" }, "Dee", "p2"], [{}, "Eve", "p3"], [{ HOMESHIP_START_OVER: "b" }, "Flo", "p1"]]) {
      const over = await serve(env);
      assert.equal((await visit(over, name)).you, you);
      assert.equal(/Starting over/.test(over.said()), you === "p1");
      assert.equal(await over.stop(), 0);
    }
    // Mistakes stop it before it can take over, and do not show the password.
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=localhost", "-keyout", join(dir, "other.key"), "-out", join(dir, "other.crt")], quiet);
    for (const env of [{ DATABASE_URL: "" }, { DATABASE_URL: "secret-word" }, { DATABASE_URL: `postgres://homeship:secret-word@localhost:1/homeship` }, { DATABASE_CA_CERT: readFileSync(join(dir, "other.crt"), "utf8") }]) {
      const bad = await serve(env);
      assert.deepEqual([bad.port, await bad.exit], [NaN, 1]);
      assert.doesNotMatch(bad.said(), /secret-word/);
    }
    const own = new pg.Client({ host: "localhost", port, user: "homeship", database: "homeship" });
    await own.connect();
    await own.query("update homeship.world set value = '{\"version\":1,\"tokens\":{},\"save\":{}}'");
    await own.end();
    const damaged = await serve();
    assert.deepEqual([damaged.port, await damaged.exit], [NaN, 1]);
  } finally {
    await admin?.end().catch(() => {});
    for (const p of running.reverse()) if (p.exitCode === null) { const gone = once(p, "exit"); p.kill("SIGKILL"); await gone; }
    rmSync(dir, { recursive: true, force: true });
  }
});
