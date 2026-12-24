import { pillows, tile, type Layout, type Position } from "./ship.ts";
import type { Seat } from "./seats.ts";
import type { Parts } from "./model.ts";

export { pillows };
export function pillowAt(p: Position, plan: Layout) {
  const { deck } = p, x = Math.round(p.x), z = Math.round(p.z);
  if (deck < 0 || deck > 2 || Math.abs(p.x - x) >= 0.47 ||
      Math.abs(p.z - z) >= 0.47 || tile(deck, x, z, plan) !== "pillow") return;
  const pad = pillows[deck];
  return pad?.x === x && pad.z === z ? pad : { deck, x, z };
}
export function nearbySofa(p: Position, plan: Layout) {
  if (!Number.isInteger(p.deck) || p.deck < 0 || p.deck > 2) return;
  const x = Math.round(p.x),
    z = Math.round(p.z);
  for (const side of [-1, 1]) {
    const back = z + side;
    if ((back < 0 ? -1 : 1) !== side || tile(p.deck, x, back, plan) !== "sofa")
      continue;
    const neighbor =
      [-1, 1].find((dx) => tile(p.deck, x + dx, back, plan) === "sofa") ?? 0;
    return recline({ x: x + neighbor * 0.5, z: back, deck: p.deck });
  }
}
// Which way someone lying on the sofa here looks.
function recline({ deck, x, z }: Position) {
  return { x, z, deck, yaw: z < 0 ? Math.PI : 0, pitch: deck === 2 ? 0.92 : 0.13 };
}
// The sofa this seat is on, if it is one.
export function sofaOf(seat?: Seat) {
  if (!seat?.startsWith("sofa:")) return;
  const [deck, x, z] = seat.slice(5).split(",").map(Number);
  return recline({ deck, x, z });
}

const colors = [
  [0x9b483c, 0xe78d63, 0x85dcca],
  [0x205762, 0x439698, 0xffc35d],
  [0x5b496f, 0x9074a6, 0xffae78],
];
export function upholstery(parts: Parts, p: Position, sofa: boolean, plan: Layout) {
  const { x, z, deck } = p,
    b = parts.box.bind(parts);
  const [base, fabric, accent] = colors[deck],
    cream = 0xffe4ba;
  if (!sofa) {
    b(x, 0.052, z, 0.86, 0.09, 0.78, base);
    b(x, 0.095, z, 0.9, 0.035, 0.8, cream);
    b(x, 0.128, z, 0.87, 0.065, 0.77, fabric);
    for (const s of [-1, 1]) {
      b(x + s * 0.4, 0.165, z, 0.09, 0.1, 0.75, base);
      b(x, 0.165, z + s * 0.34, 0.72, 0.1, 0.09, base);
    }
    // A stitched paw on the center of each cushion.
    b(x, 0.164, z + 0.055, 0.18, 0.012, 0.12, cream);
    for (const i of [-1, 0, 1])
      b(
        x + 0.105 * i,
        0.164,
        z - 0.105 + 0.04 * Math.abs(i),
        0.062,
        0.012,
        0.07,
        cream,
      );
    return;
  }
  const side = z < 0 ? -1 : 1;
  b(x, 0.19, z, 1, 0.23, 0.86, base);
  b(x, 0.36, z - 0.075 * side, 0.985, 0.18, 0.69, fabric);
  b(x, 0.308, z - 0.422 * side, 0.975, 0.023, 0.015, cream);
  b(x, 0.54, z + 0.335 * side, 0.99, 0.79, 0.22, base);
  b(x, 0.68, z + 0.208 * side, 0.96, 0.5, 0.18, fabric);
  for (const s of [-1, 1]) {
    b(x + s * 0.22, 0.69, z + 0.113 * side, 0.05, 0.05, 0.02, base);
    if (tile(deck, x + s, z, plan) === "sofa") continue;
    for (const end of [-1, 1])
      b(x + s * 0.38, 0.08, z + end * 0.32, 0.12, 0.15, 0.11, 0x503428);
    b(x + s * 0.41, 0.465, z, 0.16, 0.36, 0.91, base);
    b(x + s * 0.41, 0.65, z, 0.17, 0.07, 0.925, fabric);
    b(
      x + s * 0.225,
      0.603,
      z + 0.01 * side,
      0.31,
      0.31,
      0.175,
      accent,
      -s * 0.18,
    );
    b(
      x + s * 0.225,
      0.603,
      z - 0.08 * side,
      0.13,
      0.13,
      0.018,
      cream,
      Math.PI / 4,
    );
  }
}
