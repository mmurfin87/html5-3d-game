// A record of how a page's connection to a server has been, to find out why it drops.

export type Detail = Record<string, string | number | boolean | undefined>;
export type Note = (what: string, detail?: Detail) => void;
type Entry = { at: number; what: string; detail: Detail };
type Store = { read(): string | undefined; write(text: string): void };

const most = 400; // Entries to keep, over any number of visits.

export class ContactLog {
  readonly #store: Store;
  readonly #now: () => number;
  #entries: Entry[] = [];
  #lostAt?: number;
  drops = 0; // Since this page opened.
  last?: { at: number; away: number }; // The latest drop that is over.
  constructor(store: Store, now = Date.now) {
    this.#store = store;
    this.#now = now;
    try {
      const old: unknown = JSON.parse(store.read() ?? "[]");
      if (Array.isArray(old)) this.#entries = old.filter((e) => Number.isFinite(e?.at) && typeof e.what === "string" && typeof e.detail === "object" && e.detail);
    } catch {}
  }
  get empty() { return !this.#entries.length; }
  readonly note: Note = (what, detail = {}) => {
    const at = this.#now();
    if (what === "lost" && this.#lostAt === undefined) {
      this.drops++;
      this.#lostAt = at;
    } else if (what === "joined" && this.#lostAt !== undefined) {
      this.last = { at: this.#lostAt, away: at - this.#lostAt };
      detail = { ...detail, awayMs: this.last.away };
      this.#lostAt = undefined;
    }
    this.#entries.push({ at, what, detail });
    this.#entries.splice(0, this.#entries.length - most);
    this.#store.write(JSON.stringify(this.#entries));
  };
  // To read, and to send to whoever is looking into it.
  text(about: Detail = {}) {
    const say = (detail: Detail) => Object.entries(detail).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${typeof v === "string" ? JSON.stringify(v) : v}`).join(" ");
    return ["Homeship connection log", "Exported " + new Date(this.#now()).toISOString(), say(about), "",
      ...this.#entries.map(({ at, what, detail }) => `${new Date(at).toISOString()} ${what} ${say(detail)}`.trim()), ""].join("\n");
  }
}
