import { rmSync } from "node:fs";
import { copyFile, mkdir, open, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Keeper } from "./keeper.ts";

const exists = (path: string) => stat(path).then(() => true, () => false);

// Read a world, or nothing if there is none yet. Anything else wrong stops the
// server, so that it never starts a new world over an old one.
async function load(path: string): Promise<unknown> {
  if (await exists(path)) return JSON.parse(await readFile(path, "utf8"));
  if (await exists(path + ".bak")) throw Error(`${path} is missing, but ${path}.bak is there. Rename it to carry on from it.`);
}
// Replace the file in one move, so that a crash leaves either the old one or the
// new one. The one before is kept too.
async function store(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  const next = path + ".new", file = await open(next, "w", 0o600);
  try {
    await file.writeFile(JSON.stringify(value));
    await file.sync();
  } finally { await file.close(); }
  if (await exists(path)) await copyFile(path, path + ".bak");
  await rename(next, path);
}

const running = (pid: number) => {
  try { return process.kill(pid, 0); } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
};
export function file(path: string): Keeper {
  const mark = path + ".pid", release = () => { rmSync(mark, { force: true }); };
  return {
    read: () => load(path),
    async claim(as) {
      const pid = as === "tool" && Number(await readFile(mark, "utf8").catch(() => ""));
      if (pid && running(pid)) return false;
      await mkdir(dirname(path), { recursive: true });
      await writeFile(mark, String(process.pid));
      process.on("exit", release);
      return true;
    },
    write: (value) => store(path, value),
    async release() { release(); },
  };
}
