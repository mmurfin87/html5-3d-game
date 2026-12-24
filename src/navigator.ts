import type { Stop } from "./planner.ts";
import type { Journey } from "./power.ts";
import { clearRoute, onRoad, requestDestination, roads } from "./route.ts";

// Plans one vehicle's route. Everyone at the map sees how the search went.
export class Navigator {
  // A new object each time, so a reader can tell a repeated notice from an old one.
  notice: { readonly text: string } = { text: "" };
  #search = 0;
  readonly #journey: Journey;
  readonly #mapped: boolean;
  constructor(journey: Journey, mapped: boolean) {
    this.#journey = journey;
    this.#mapped = mapped;
  }
  #say(text: string) { this.notice = { text }; }
  async go(goal: Stop) {
    if (!roads[goal.road] || !Number.isFinite(goal.at) || goal.at < 0) return;
    if (!onRoad(this.#journey, this.#mapped)) return this.#say("Drive onto a road before planning a route.");
    const search = ++this.#search;
    this.#say("Finding route…");
    let result = "Route unavailable. Try again when stopped.";
    try {
      const plan = await requestDestination(this.#journey, this.#mapped, goal);
      result = plan ? "" : "No connected route. Previous selection unchanged.";
    } catch { /* The search says why. */ }
    if (search === this.#search) this.#say(result);
  }
  clear() {
    this.#search++;
    if (this.#journey.autopilot) this.#journey.command("stop");
    clearRoute(this.#journey);
    this.#say("");
  }
}
