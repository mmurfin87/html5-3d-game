import { test } from "node:test";
import assert from "node:assert/strict";
import { definitions, definitionOf } from "../src/definitions.ts";
import { camperVan, homeship } from "../src/ship.ts";
import { Seats, sofaSeat } from "../src/seats.ts";

test("each seat holds one person, and nobody is in two", () => {
  const seats = new Seats();
  assert.ok(seats.take("driver", "p1"));
  assert.ok(seats.take("driver", "p1"), "already there");
  assert.ok(!seats.take("driver", "p2"));
  assert.ok(seats.taken("driver", "p2") && !seats.taken("driver", "p1"));
  assert.ok(seats.take("gun:0", "p1"));
  assert.equal(seats.occupant("driver"), undefined);
  assert.ok(seats.take("driver", "p2"));
  // Leaving a seat you already left changes nothing.
  seats.leave("driver", "p1");
  assert.equal(seats.occupant("driver"), "p2");
  assert.equal(seats.occupant("gun:0"), "p1");
});
test("players relieve crew, but nobody turns a player out", () => {
  const seats = new Seats();
  assert.ok(seats.take("gun:3", "Mara"));
  assert.ok(!seats.taken("gun:3", "p1"));
  assert.ok(seats.take("gun:3", "p1"));
  assert.ok(!seats.take("gun:3", "Mara"));
  assert.equal(seats.occupant("gun:3"), "p1");
});
test("sofas are told apart by where they are", () => {
  const seats = new Seats(), one = sofaSeat({ deck: 0, x: -1.5, z: 7 }), two = sofaSeat({ deck: 2, x: -1.5, z: 7 });
  assert.ok(seats.take(one, "p1") && seats.take(two, "p2"));
  assert.ok(seats.taken(one, "p2"));
});
test("only the homeship has guns", () => {
  assert.equal(definitionOf(homeship()).guns.length, 10);
  assert.equal(definitionOf(camperVan()).guns.length, 0);
  assert.ok([definitions.scratch, definitions.semi].every((d) => !d.guns.length));
});
