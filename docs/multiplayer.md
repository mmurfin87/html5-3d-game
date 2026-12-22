# Multiplayer foundation

## Target

A Node server owns a persistent world for 2–4 friends. A world holds any number of vehicles and players, far apart if they like. Players can leave a vehicle for extended excursions. By default a world saves and pauses when its last player leaves, and a per-world setting keeps it running. Single-player uses the same simulation in the browser.

This page maps where the code assumes one player or one vehicle, then lists the changes in order.

## What already works in our favor

- With dependencies installed, the simulation modules load in plain Node.
- `Pack`, `Crew`, `stepFlock`, `Weather`, `Journey` and `Walker` contain no DOM or drawing calls.
- `horde` builds Three.js meshes but uses no DOM. It runs in Node with an empty `Scene`. A full crowd of 420 took about 1.9 ms per tick in the development container, from a 16.7 ms budget. That test had no snow, doors, crew or storm.
- Weather and scenery already use seeds.
- Riders, crew, animals and doors already use vehicle-local coordinates. Keep that frame for anyone aboard.

## One-vehicle assumptions

| Where | Assumption | Consequence |
|---|---|---|
| `ship.ts` · `layout`, `activeLinks`, `activeTurns`, `activeInterior`, `setLayout` | One current layout for the whole process. Tile, stair and collision functions default to it. | Making a van current immediately makes the homeship's Habitat unwalkable. |
| `isVan()`, `isSemi()`, `levelCount()`, `interiorStairs()`, `getLayout()` without arguments | Callers ask what "the" vehicle is. Affects `power`, `doors` via `Walker`, `dogRoutes`, `pen`, `horde`, `zombieNavigation`, `skitter`, `mounts`, `thermal`, `autoAim` and the views. | A homeship's `Journey` changes behavior when another vehicle is current. |
| `buildView.ts` | Swaps the global layout temporarily while drawing the editor. | Unsafe once a simulation shares that state. |
| `power.ts` · `Journey` | Mixes vehicle state with the world clock (`hour`, `day`, sunrise). | Two vehicles would keep two clocks. |
| `weather.ts` · `Weather` | Mixes the sky with one vehicle's snow, wing load and lightning strikes. `local` is a single sample. | Snow must belong to each vehicle, while the storm is shared. |
| `weather.ts` · `sample`, `evolve`, `strikeAt` | Position is distance along the current road, not a map position. | Vehicles on different roads cannot be placed under the same storm. |
| `roaming.ts` · `truck`; `horde.ts` culling at 125 units | The vehicle is at the origin, and enemies far from it are removed. | Only one vehicle can attract or meet zombies. |
| `main.ts` · `roadMotion`, `cabTravel`; `horde`, `birds`, `strikeDust` | Everything outdoors is shifted past a stationary vehicle each tick. | Two moving vehicles need contradictory shifts. |
| `groundTracks.ts` | One snow window, 144 × 224 cells, scrolling with one vehicle. | Tracks and shoveled snow need world keys. |
| `route.ts` · `roads`, `grades`, `nearby`, `installed`, `loadedCenter`, `planRoute` | One loaded map window per process. | On streamed maps, `driveStep` holds any vehicle more than 2.5 tiles from the single center. |
| `obstacles.ts` · `configure` | Obstacles store the dimensions of the vehicle being tested. | Pass the vehicle shape to each query instead. |
| `region.ts`, `elevationTiles.ts` | The map comes from the page URL. Streamed maps use relative `fetch` paths. | Node always gets `highway`. The server needs explicit configuration and a file loader. |
| `snow.ts`, `walkSnow.ts`, `walls.ts`, `doors.ts`, `mounts.ts` | Surfaces, walls, doors and gun positions are fixed homeship tables. | Fine for several homeships. New vehicle types need their own tables. |

## One-player assumptions

| Where | Assumption | Consequence |
|---|---|---|
| `main.ts` · `player`, `walker` | One of each, referenced throughout input, simulation and drawing. | Replace with a player list plus the ID of the local player. |
| `ship.ts` · `Walker.doors` | Each walker creates the vehicle's doors. | Two walkers would see different doors. |
| `doors.ts` · `CabDoors.step` | Senses one player and advances the doors in the same call. | Two calls per tick opened a door in 6 ticks instead of 11. |
| `Walker.step` | Input is relative to a camera that turns on the side walkways. | The server should receive directions in the vehicle's frame. |
| `horde.ts` · `prey`, `player`, `deckPlayer` | No `prey` means "the player". Accepts one on the road and one aboard. | Needs a target ID and a list of people. |
| `struggle.ts` | One struggle, claimed by the first eligible skitter. | One per player, started by the skitter that caught them. |
| `birds.ts` · `step(feet)` | Eagles hunt one exposed person. | Needs a list. |
| `dogs.ts`, `crew.ts`, `conversation.ts`, `chickens.ts`, `voices.ts`, `companions.ts`, `shipmates.ts` | The name `"Player"` identifies you in bonds, memories, rescues and speech. | Use stable player IDs, and convert existing saves. |
| `dogs.ts` · `step(player)`, `crew.ts` · `World.player` | Following, visiting, blocking and hearing consider one person. | Needs a list and a nearest-person rule. |
| `mounts.ts` · `active`, `combat.ts` · `kit`, `armed` | One gun is manned by the local player, and one person carries weapons. Projectiles live in meshes. | Guns need an occupant ID. Weapons belong to players and shots to the world. |
| `cabControls.ts` · `seated`; `main.ts` · `reclining` | Seats are local interface state. | Seats need an occupant ID. |
| `saves.ts` | One player, one vehicle, and local view settings in one file. Player positions are bounded to the area around the vehicle. | Needs separate world, vehicle and player records. |

## Browser and world mixed together

- `step()` in `main.ts` reads keys and the thumbstick, advances the world, plays sounds and poses the actor.
- Opening the menu stops the world. Time ×8 is a local variable. An open dialog also prevents a skitter from grabbing you.
- Panels change state directly: `cabinet`, `cabControls`, `vanPanel`, `thermostats`, `switchboard`, `mapTable`, `menu` and `weatherLab`. Each change must become a command a server can receive.
- `companions`, `coop`, `shipmates`, `mounts` and `combat` hold both rules and views. Some rules, including crew job wiring and projectiles, exist only there.
- Horde spawning and wandering use `Math.random`. This is acceptable with one authoritative server.

## Leaving the vehicle

Road walking is part of the vehicle's tile map. On the homeship it covers 15 cells across and stops at Z = −18, just ahead of the front steps. The van and semi have similar small limits. Nothing lets a person walk over terrain or collide with scenery.

There are also two scales. Interiors use cells of about 0.5 m, while map coordinates use units of 1.8 m. Mapped regions stretch scenery 3.6× horizontally to match. The plain highway applies no stretch. World positions need one documented unit, and an explicit conversion when someone boards or steps off.

The highway and Beatty's main road repeat, so a road distance and a map position are not interchangeable there.

## Target shape

- **World:** ID, map, clock, weather, vehicles, players, outdoor creatures, pause setting.
- **Vehicle:** ID, world pose, layout, `Journey` without the clock, doors, snow, rooms, guns, seats, crew and animals.
- **Player:** ID, name, `Walker`, weapons, struggle, and a location that is either a vehicle ID with local coordinates or a world position.
- **Command:** player ID, action, target and values. Browser controls and network messages both produce these.

## Changes in order

Each change keeps single-player behavior and passes `npm test` and `npm run build`.

### A. Vehicles own their state

1. Put a layout and its derived stairs in an object. Pass it explicitly, then delete `setLayout` and the default arguments.
2. Move doors from `Walker` to a new `Vehicle`. Separate sensing people from advancing the doors.
3. Move the clock from `Journey` to `World`.
4. Move snow from `Weather` to `Vehicle`.
5. Pass vehicle dimensions into obstacle queries.

### B. Players become a list

6. Add player IDs. Replace `"Player"` in bonds and memories, with a save conversion.
7. Send `Walker` directions in the vehicle's frame and leave camera handling in the browser.
8. Give seats and guns an occupant ID. Give each player their own weapons and struggle.
9. Accept lists of people in dogs, crew, birds and the horde.

### C. One world step

10. Turn panel actions into commands.
11. Extract `World.step(dt, commands)` from `main.ts`. It returns events for sounds and notices. Make pausing and time speed world settings.
12. Introduce save version 2 with world, vehicle and player records. Include a vehicle ID and world pose. Load version 1 saves.

**Online milestone:** two friends aboard one moving homeship. Use the plain highway with enemies off, which avoids map streaming and outdoor creatures. Items 1–8 and 10–12 are required. Item 9 can wait for animals and crew.

### D. Leaving the vehicle

13. Define world units and vehicle poses. Keep outdoor creatures, tracks and shots in world coordinates, and center only the drawing on the local player.
14. Sample weather at a map position for each vehicle and walker.
15. Make map data belong to a world. Load tiles around every active vehicle and player, and release them when nobody needs them.
16. Add walking over terrain with scenery collision, plus boarding and leaving.
17. Run a second vehicle, driven independently.

## Main risks

- **Item 1 touches the most files.** It is mechanical, and passing the layout explicitly lets the type checker find missed callers.
- **Items 11 and 12 can change single-player subtly.** Before starting, record a fixed run of the current simulation and compare results after each change.
- **Item 13 changes the most behavior.** It follows the online milestone so that networking is proven first.
