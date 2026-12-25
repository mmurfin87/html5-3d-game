import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { source } from "../src/mapFiles.ts";

// Which map the world is on. A page learns that from its address, and loads the map
// as soon as it starts. A server has no address, so this says, and has to be imported
// before anything else.

const { env } = process;
const routes: Record<string, string> = { florida: "i4west", highway: "highway" };
export const map = (env.HOMESHIP_MAP || "florida").toLowerCase();
if (!Object.hasOwn(routes, map)) {
  console.error(`Set HOMESHIP_MAP to florida or highway, not ${JSON.stringify(map)}.`);
  process.exit(1);
}
// Where the map's files are: the same ones the game's page is built with.
const folder = resolve(env.HOMESHIP_MAPS || join(dirname(fileURLToPath(import.meta.url)), "..", "public"));
source.route = routes[map];
source.read = async (path) => {
  try { return new Response(await readFile(join(folder, path))); } catch { return new Response(null, { status: 404 }); }
};
if (map !== "highway" && !existsSync(join(folder, "maps", routes[map], "manifest.json"))) {
  console.error(`The map is not in ${folder}. Run "npm run map" to make it, or set HOMESHIP_MAP=highway to do without.`);
  process.exit(1);
}
