import { Clock } from "./clock.ts";
import { Controls } from "./commands.ts";
import type { Player } from "./player.ts";
import { Struggle } from "./struggle.ts";
import { Loadout } from "./weapons.ts";

// What every vehicle and player shares.
export class World {
  readonly clock = new Clock();
  readonly players: Player[] = [];
  // The first player in a world is always p1, which is who older saves belong to.
  join(name: string) {
    const last = Math.max(0, ...this.players.map(p => Number(p.id.slice(1))));
    const player: Player = { id: `p${last + 1}`, name, loadout: new Loadout(), struggle: new Struggle(), controls: new Controls() };
    this.players.push(player);
    return player;
  }
  // The simulation writes IDs into its messages and memories. Put them into
  // words for whoever is reading.
  describe(text: string, reader: Player) {
    return text.replace(/\bp[1-9]\d*\b/g, (id, at: number) => id === reader.id ? at ? "you" : "You"
      : this.players.find(p => p.id === id)?.name ?? "someone");
  }
}
