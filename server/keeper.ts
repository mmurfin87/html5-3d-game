import { database } from "./database.ts";
import { file } from "./files.ts";

// Where a world is kept between runs, and who may change it.
export type Keeper = {
  // The world, or nothing if there is none yet. Throws if there is one that cannot be read.
  read(): Promise<unknown>;
  // Returns false while someone else has the world. A server that keeps its
  // world in a file is trusted to be the only one.
  claim(as: "server" | "tool"): Promise<boolean>;
  // Only after claiming it.
  write(value: unknown): Promise<void>;
  release(): Promise<void>;
};

// `lost` is called if the world can no longer be kept, so that nobody plays on
// for nothing.
export async function keeper(env: NodeJS.ProcessEnv, lost: (why: string) => void): Promise<Keeper> {
  if (env.DATABASE_URL === undefined) return file(env.HOMESHIP_WORLD ?? "data/world.json");
  // A blank one is a mistake, and a file might not last.
  if (!env.DATABASE_URL) throw Error("DATABASE_URL is empty.");
  return database(env.DATABASE_URL, env.DATABASE_CA_CERT, lost);
}
