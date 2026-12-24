import pg from "pg";
import type { Keeper } from "./keeper.ts";

// Keeps a world in Postgres, for places whose disk does not last. Everything
// goes through one connection, which also holds the lock. So a server that loses
// the lock has lost the means to write as well, and cannot undo what the next
// one does.

const lock = 7_406_853_112; // Any number, as long as it stays the same.

export async function database(url: string, ca: string | undefined, lost: (why: string) => void): Promise<Keeper> {
  let at: URL;
  // The error would show the password.
  try { at = new URL(url); } catch { throw Error("DATABASE_URL is not an address."); }
  // Anywhere but this computer, the connection is private and the server proves who it is.
  const open = ["localhost", "127.0.0.1", "[::1]"].includes(at.hostname) && !ca;
  at.searchParams.delete("sslmode");
  const client = new pg.Client({ connectionString: at.href, ssl: open ? false : ca ? { ca: ca.replaceAll("\\n", "\n") } : true,
    keepAlive: true, keepAliveInitialDelayMillis: 10_000, connectionTimeoutMillis: 10_000, query_timeout: 30_000, application_name: "homeship" });
  let over = false;
  const stop = (why: string) => {
    if (over) return;
    over = true;
    lost(why);
  };
  client.on("error", (error) => stop(error.message));
  client.on("end", () => stop("the connection closed"));
  await client.connect();
  // If this computer vanishes, let go of the lock within half a minute.
  await client.query("set tcp_keepalives_idle = 10; set tcp_keepalives_interval = 5; set tcp_keepalives_count = 3");
  if (!(await client.query("select to_regclass('homeship.world') as there")).rows[0].there)
    await client.query(`create schema if not exists homeship;
      create table if not exists homeship.world (id int primary key check (id = 1), value json not null, before json, saved_at timestamptz not null default now())`);
  return {
    async read() { return (await client.query("select value from homeship.world")).rows[0]?.value; },
    async claim() { return (await client.query("select pg_try_advisory_lock($1) as mine", [lock])).rows[0].mine; },
    async write(value) {
      try {
        await client.query(`insert into homeship.world (id, value) values (1, $1)
          on conflict (id) do update set before = homeship.world.value, value = excluded.value, saved_at = now()`, [JSON.stringify(value)]);
      } catch (error) {
        // No answer at all, rather than a refusal.
        if (!(error instanceof pg.DatabaseError)) stop((error as Error).message);
        throw error;
      }
    },
    async release() {
      over = true;
      await client.end();
    },
  };
}
