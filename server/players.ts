import { readFile } from "node:fs/promises";
import { decode } from "../src/saves.ts";
import { load, store } from "./files.ts";
import { without, type Stored } from "./host.ts";

// Lists who has a place in the world, and gives up the places of those named.
// Usage: npm run players [remove p3 p4 ...]

const path = process.env.HOMESHIP_WORLD ?? "data/world.json", [action, ...ids] = process.argv.slice(2);
function stop(why: string): never {
  console.error(why);
  process.exit(1);
}
const running = (pid: number) => {
  try { return process.kill(pid, 0); } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
};
if (action && (action !== "remove" || !ids.length)) stop("Usage: npm run players [remove p3 p4 ...]");
const stored = await load(path) as Stored | undefined;
if (!stored) stop(`There is no world at ${path}.`);
const { players } = stored.save;
if (action) {
  // The server would write its own copy over this.
  const pid = Number(await readFile(path + ".pid", "utf8").catch(() => ""));
  if (pid && running(pid)) stop(`Stop the server first. If it is not running, delete ${path}.pid.`);
  const strangers = ids.filter((id) => !players.some((p) => p.id === id));
  if (strangers.length) stop(`Nobody here is ${strangers.join(" or ")}.`);
  const next = without(stored, ids);
  decode(JSON.stringify(next.save));
  await store(path, next);
  for (const { id, name } of players) if (ids.includes(id)) console.log(`Removed ${id} ${name}`);
} else for (const { id, name } of players) console.log(id, name);
