import { isIP } from "node:net";

// Who may connect, and how often. This holds off strangers, and knows nothing
// about the world. Times are in seconds.

// So many of something at once, and then one now and then.
export class Allowance {
  readonly #most: number;
  readonly #every: number;
  readonly #used = new Map<string, { left: number; at: number }>();
  constructor(most: number, every: number) {
    this.#most = most;
    this.#every = every;
  }
  left(who: string, now: number) {
    const used = this.#used.get(who);
    return Math.floor(used ? Math.min(this.#most, used.left + (now - used.at) / this.#every) : this.#most);
  }
  take(who: string, now: number) {
    const used = this.#used.get(who), left = used ? Math.min(this.#most, used.left + (now - used.at) / this.#every) : this.#most;
    if (left < 1) return false;
    // Keep those seen lately, and never more than this many.
    this.#used.delete(who);
    if (this.#used.size >= 10_000) this.#used.delete(this.#used.keys().next().value!);
    this.#used.set(who, { left: left - 1, at: now });
    return true;
  }
}

// Those who have connected but not said hello properly. When there are too many,
// the one who has waited longest goes, because a real browser takes a moment.
export class Porch<T> {
  readonly #waiting = new Map<T, string>();
  readonly #most: number;
  readonly #each: number;
  constructor(most = 200, each = 8) {
    this.#most = most;
    this.#each = each;
  }
  get size() { return this.#waiting.size; }
  // Returns whoever has to make room.
  enter(guest: T, address: string): T | undefined {
    const waiting = [...this.#waiting], same = waiting.filter(([, from]) => from === address);
    const [out] = (same.length >= this.#each ? same : waiting.length >= this.#most ? waiting : [])[0] ?? [];
    if (out !== undefined) this.#waiting.delete(out);
    this.#waiting.set(guest, address);
    return out;
  }
  leave(guest: T) { this.#waiting.delete(guest); }
}

// Whose address this is. A proxy adds the one it saw to the end of the list, and
// anything before that could be made up. One home has many IPv6 addresses, which
// all start the same.
export function addressOf(socket: string | undefined, forwarded: string | undefined, proxied: boolean) {
  const last = proxied ? forwarded?.split(",").at(-1)?.trim() : undefined;
  const address = (last && isIP(last) ? last : socket ?? "").replace(/^::ffff:(?=\d+\.)/i, "");
  if (isIP(address) !== 6) return address;
  const [head, tail] = address.toLowerCase().split("::").map((half) => half.split(":").filter(Boolean));
  return [...head, ...Array(tail ? Math.max(0, 8 - head.length - tail.length) : 0).fill("0"), ...tail ?? []].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":") + "::";
}

// Whether a web page may connect. Programs that are not browsers do not say.
export function welcomes(pages: readonly string[], origin: string | undefined) {
  if (origin === undefined || pages.includes(origin)) return true;
  try { return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname); } catch { return false; }
}
