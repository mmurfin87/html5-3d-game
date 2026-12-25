// First, because a world can only be read on the map it is on.
import "./map.ts";
import { decode } from "../src/saves.ts";
import { without, type Stored } from "./host.ts";
import { keeper } from "./keeper.ts";

// Lists who has a place in the world, and gives up the places of those named.
// Usage: npm run players [remove p3 p4 ...]

const [action, ...ids] = process.argv.slice(2);
function stop(why: string): never {
  console.error(why);
  process.exit(1);
}
if (action && (action !== "remove" || !ids.length)) stop("Usage: npm run players [remove p3 p4 ...]");
const kept = await keeper(process.env, (why) => stop("Lost the world: " + why));
// The server would write its own copy over this one.
if (action && !await kept.claim("tool")) stop("Stop the server first, or start it again with HOMESHIP_REMOVE. If it is not running and the world is in a file, delete the .pid file beside it.");
const stored = await kept.read() as Stored | undefined;
if (!stored) stop("There is no world yet.");
const players = [...stored.save.players].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
if (action) {
  const strangers = ids.filter((id) => !players.some((p) => p.id === id));
  if (strangers.length) stop(`Nobody here is ${strangers.join(" or ")}.`);
  const next = without(stored, ids);
  decode(JSON.stringify(next.save));
  await kept.write(next);
  for (const { id, name } of players) if (ids.includes(id)) console.log(`Removed ${id} ${name}`);
} else for (const { id, name } of players) console.log(id, name);
await kept.release();
