# Multiplayer foundation

## Target

A Node server owns a persistent world for 2–4 friends. A world holds any number of vehicles and players, far apart if they like. Players can leave a vehicle for extended excursions. By default a world saves and pauses when its last player leaves, and a per-world setting keeps it running. Single-player uses the same simulation in the browser.

This page maps where the code assumes one player or one vehicle, then lists the changes in order.

## What already works in our favor

- With dependencies installed, the simulation modules load in plain Node.
- `Pack`, `Crew`, `stepFlock`, `Weather`, `Journey` and `Walker` contain no DOM or drawing calls.
- `horde` uses no DOM or scene, only Three.js math. A full crowd of 420 took about 1.9 ms per tick in the development container, from a 16.7 ms budget. That test had no snow, doors, crew or storm.
- Weather and scenery already use seeds.
- Riders, crew, animals and doors already use vehicle-local coordinates. Keep that frame for anyone aboard.

## One-vehicle assumptions

| Where | Assumption | Consequence |
|---|---|---|
| `isVan()`, `isSemi()` | Systems ask what type of vehicle they are in: `ship`, `power`, `dogRoutes`, `layout`, `cabControls`, `menu`, `main` and the views. For example, the side cameras are off because the vehicle is a van, not because it has none. | Every new type means editing all of them. |
| `factoryBody()` | Separates the standard homeship from one built from scratch, which has no factory body or guns. | Those are two definitions, not a special case. |
| `weather.ts` · `Weather` | Lightning strikes and the storm's position follow one vehicle. `local` is a single sample. | The storm is shared, but each vehicle needs its own sample and strikes. |
| `weather.ts` · `sample`, `evolve`, `strikeAt` | Position is distance along the current road, not a map position. | Vehicles on different roads cannot be placed under the same storm. |
| `roaming.ts` · `truck`; `horde.ts` culling at 125 units | The vehicle is at the origin, and enemies far from it are removed. | Only one vehicle can attract or meet zombies. |
| `main.ts` · `roadMotion`, `cabTravel`; `horde`, `birds`, `strikeDust` | Everything outdoors is shifted past a stationary vehicle each tick. | Two moving vehicles need contradictory shifts. |
| `groundTracks.ts` | One snow window, 144 × 224 cells, scrolling with one vehicle. | Tracks and shoveled snow need world keys. |
| `route.ts` · `roads`, `grades`, `nearby`, `installed`, `loadedCenter`, `planRoute` | One loaded map window per process. | On streamed maps, `driveStep` holds any vehicle more than 2.5 tiles from the single center. |
| `region.ts`, `elevationTiles.ts` | The map comes from the page URL. Streamed maps use relative `fetch` paths. | Done: `mapFiles.ts` lets a server name the map and read its files from disk. It is still one map per process. |
| `snow.ts`, `walkSnow.ts`, `walls.ts`, `mounts.ts`, `exterior.ts`, the front and rear stairs in `ship.ts` | Surfaces, walls, guns, wheels and outside stairs are fixed homeship tables. `skitter.ts` boards at the homeship's wheels. | Fine for several homeships. New vehicle types need their own, in the vehicle definition. |

## One-player assumptions

| Where | Assumption | Consequence |
|---|---|---|
| `main.ts` · `player`, `walker` | One of each, referenced throughout input, simulation and drawing. | Replace with a player list plus the ID of the local player. |
| `Walker.step` | **Done.** Takes directions in the vehicle's frame. Camera handling is in `walkControls.ts`. The direction arrives in a `move` command. | |
| `horde.ts` | **Done.** Takes a list of players. Each enemy keeps the ID of the one it is after as `mark`. An attacker holding a player is hidden only on that player's own screen (`viewer`), so others can shoot it or pull it off. | Pose it on the victim once other players are drawn. |
| `struggle.ts` | **Done.** One struggle per player. | |
| `birds.ts` · `Flock.step(prey)` | **Done.** Takes a list of everyone in the open, and says whom it pecked. `outdoors.ts` adds every player aboard. | |
| `dogs.ts`, `crew.ts`, `conversation.ts`, `chickens.ts`, `voices.ts`, `companions.ts`, `shipmates.ts` | **Done.** Bonds, memories, rescues and speech name each player by ID. | |
| `dogs.ts` · `step(players)`, `crew.ts` · `World.players` | **Done.** Both take a list of players, and `household.ts` passes everyone aboard. The crew speak if any player is near enough to hear. Speech is an event. | |
| `battery.ts`, `arsenal.ts` | **Done.** Mounted guns, hand weapons, shells and grenades belong to the voyage and work for every player. Aim, trigger, grenades and reloads are commands. Shots start from the player's own eyes (`stance.ts`), not the camera. `mounts.ts` and `combat.ts` only draw them and read input. | |
| `cabControls.ts`; `main.ts` · `reclining` | **Done.** `Vehicle.seats` records who is in each seat. Sitting and standing are commands. Only camera state stays local, and it follows the seat. | |
| `records.ts`, `saves.ts` | **Done.** Version 2 has a record for the world, each vehicle and each player. A game alone also keeps its view settings. | Someone on foot is still placed relative to a vehicle (item 14). |

## Browser and world mixed together

- `step()` in `main.ts` reads keys and the thumbstick, advances the world, plays sounds and poses the actor.
- Opening the menu stops the world. Time ×8 is a local variable. An open dialog also prevents a skitter from grabbing you.
- Panels change state directly: `cabinet`, `cabControls`, `vanPanel`, `thermostats`, `switchboard`, `mapTable`, `menu` and `weatherLab`. Each change must become a command a server can receive. Doors are done.
- **Done.** `companions`, `coop`, `shipmates`, `mounts`, `combat`, `birdsView` and `hordeView` only draw and read input. The rules are in the world.
- Horde spawning and wandering use `Math.random`. This is acceptable with one authoritative server.

## Leaving the vehicle

A person can walk over terrain and into buildings (`ground.ts`), and saves keep their floor. Their position is in the frame of the vehicle they left. When it drives away, `Walker.slide` moves them back through that frame, so they stay on the same spot of ground. Boarding another vehicle comes with item 17.

There are also two scales. Interiors use cells of 1 m, while map coordinates use units of 1.8 m. Mapped regions stretch scenery 1.8× horizontally to match. The plain highway applies no stretch. World positions need one documented unit, and an explicit conversion when someone boards or steps off.

The highway and Beatty's main road repeat, so a road distance and a map position are not interchangeable there.

## Target shape

- **World:** ID, map, clock, weather, vehicles, players, outdoor creatures, pause setting.
- **Vehicle:** ID, world pose, layout, `Journey` without the clock, doors, snow, rooms, guns, seats, crew and animals.
- **Vehicle definition:** what a type of vehicle is, described below. Every vehicle refers to one.
- **Player:** ID, name, `Walker`, weapons, struggle, and a location that is either a vehicle ID with local coordinates or a world position.
- **Command:** player ID, action, target and values. Browser controls and network messages both produce these.

### Vehicle definitions

A definition is plain data that the server can load without a browser:

- dimensions, wheels and how it drives, including any trailer
- decks and which cells can be built on
- doors, outer walls, outside stairs and snow surfaces
- stations, gun mounts, cameras and power devices

There are four to start: the standard homeship, the homeship built from scratch, the camper van and the semi. `Structure` finds its definition from `layout.vehicle` and `layout.levels`, so saves keep their format. Systems then ask what the vehicle has instead of which type it is. The browser matches each definition to a 3D model separately. A custom vehicle is a new definition plus its model.

Interior tiles, stairs, collision, animal and zombie routes, pens and beds already come from the layout. A bed is two cells there: `bedN`, `bedE`, `bedS` or `bedW` under the pillow, for the way the pillow lies from the foot, and `foot`. It goes by the cell under the pillow, in seats and saves. So does the hull that skitters climb: `hull.ts` builds it from the cells that face open air. It still reads door positions, turrets, solar wings and the bounds in `exposure.ts` from the homeship tables, and should take them from the definition.

Do not add new `isVan()`, `isSemi()` or `factoryBody()` checks. Each change below removes the ones it touches.

## Changes in order

Each change keeps single-player behavior and passes `npm test` and `npm run build`.

`test/baseline.mjs` replays seeded runs of the homeship, camper van and semi, and compares the simulation with `test/fixtures/baseline.json` every two seconds. A mismatch names the subsystems that changed and when. Only when a gameplay change is intended, record it again with `RECORD=1 node --test test/baseline.mjs`. Run the whole file: a replay on its own can differ, because some state carries over from the ones before.

### A. Vehicles own their state

1. **Done.** `Structure` in `ship.ts` holds one vehicle's layout and derived stairs. Geometry functions require a plan, and `Walker`, `CabDoors`, `Journey` and the horde each refer to their vehicle's `Structure`. There is no default vehicle: leaving it out is a type error.
2. **Done.** `Vehicle` in `vehicle.ts` owns the structure and doors, and every `Walker` aboard refers to it. Each tick, everyone calls `approach`, the doors `advance` once, then everyone calls `step`. `definitions.ts` holds the four vehicle definitions, so far with their names and doors.
3. **Done.** `World` in `world.ts` owns the `Clock`: hour, day and the length of the day. It advances once per tick, before any vehicle steps. Each `Journey` reads it as `journey.clock` and keeps only the sunlight at its own position.
4. **Done.** `Vehicle` owns a `Snowpack` (`snowpack.ts`): the snow on its surfaces and the ground around it. `Weather.step` returns a reading for each climate second, and each vehicle's `snow.fall` settles it using that vehicle's own wing position.
5. **Done.** Each definition has a `body` (dimensions, any trailer and whether it keeps to one lane) and `tires`. `extent()` in `extent.ts` turns the body into road units, and every obstacle query takes it, so `Obstacles` no longer describes a vehicle. The horde, snow tracks and storm debris take the vehicle's tires. The van and semi still use the homeship's tires there, as they always have, although their models have smaller wheels in other places.
6. Move the rest into the definitions: cameras, power devices, stations, outer walls, outside stairs, snow surfaces, the hull's fittings, driving, wheel sounds and where skitters climb the wheels. Then delete `isVan()`, `isSemi()` and `factoryBody()`.

### B. Players become a list

7. **Done.** `World.join` gives each player a stable ID (`p1`, `p2`, …), and crew, pets and birds use it wherever they remember a player. `World.describe` turns IDs in stored or displayed text into "you" or a name, for whoever is reading. `namePlayer` in `player.ts` converts version 1 saves, whose only player is always `p1`.
8. **Done.** `Walker` takes directions in its vehicle's frame: +x is starboard and +z is aft. `WalkControls` in `walkControls.ts` stays in the browser and turns keys or the thumbstick into them, for the outside camera or first person. It also reports when a key has been held through a camera turn (`Walker.held`), because that must not start a flight of stairs.
9. **Done.** Give seats, guns, weapons and struggles to individual players.
   - `Seats` in `seats.ts` records who is in the driver's seat, at each gun and on each sofa, by player ID or crew name. Each vehicle has one. A player relieves crew, but nobody can turn a player out. Crew sitting on sofas do not claim them yet. Gun positions moved into the vehicle definitions as `guns`.
   - Each `Player` has a `loadout` (ammo, reloads and the weapon in hand) and a `struggle`. `stepStruggles` steps everyone's struggles, and a skitter takes whichever player it landed nearest. Turret grenades are still counted in each player's `Loadout`.
   - A player asleep holds a `bed:` seat, so two people cannot share one. `Player.bed` is the last bed they slept in, which is saved and sent to the mirror. A lost struggle is timed in the simulation, which then puts the player in that bed; only the camera work is in the browser. Everyone else sees it happen too.
10. **Done.** Accept lists of people in dogs, crew, birds and the horde.
   - An enemy goes for the closest player it can reach, passing over anyone driving, struggling or in a menu while someone else is available. It changes its mind only for someone clearly closer, and never in mid-leap.
   - Pets come to whoever called and follow that player. Otherwise they treat every player as they do the crew.
   - Crew talk to and rescue any player. A player can also pull an attacker off another (`Crew.aid`), and each press counts the same as one of the victim's own.
   - Chickens needed no change: they never followed a player, and do not tell players apart.
   - `main.ts` still supplies only the local player to all of these. `World.step` will supply everyone (item 12).

### C. One world step

11. **Done.** Turn player and panel actions into commands.
   - **Done: the player's own actions.** `commands.ts` defines them: moving and digging, aiming, firing, reloading, drawing a weapon, sitting, standing, doors, and breaking free. `perform` checks each one against the world and ignores what that player cannot do, such as using a gun out of reach. Interface code calls `send`, then shows whatever the world says happened.
   - `Player.controls` holds what lasts between commands: direction, view, trigger, and whether the player is watching the ship, the overview or a menu.
   - **Done: animals and crew.** Petting, calling, talking, ordering the crew to hold fire, and pulling attackers off others. `company.ts` checks and carries these out by name, and reports what came of each one so that only the right player sees or hears it.
   - **Done: driving and power.** `panels.ts` defines steering, stop, autopilot, steps, solar panels, cruise speed, lights, headlights, breakers, load shedding, climate and every power switch. It checks that the player is at the right station. Each command gives the setting it wants instead of flipping it, so two people pressing at once agree. A passenger cannot steer while someone else is driving. Headlights now belong to the vehicle.
   - **Done: the rest of the ship.** `Vehicle.consoles` holds the screens everyone shares: radio channel, radar mode and range, siren, both camera monitors and the roof camera. Volume, squelch, the full-screen feed and its refresh rate stay in each browser. `Navigator` plans routes and reports the search to everyone at the map. `refit.ts` checks a new layout against everyone aboard, then rebuilds. A layout can change at any time, even while driving.
   - **Done: the weather and enemy labs, and unlimited power.** `developer.ts` defines what they do as commands. A game alone carries them out for its player. A server does only for someone who has given its developer password ([running a server](server.md#developer-consoles)).
   - Not a command: the map's developer mode. Each browser remembers its last monitor settings for new journeys.
12. **Done.** `World.step(dt)` runs everything, and returns events for sounds and notices. Pausing and time speed are world settings.
   - **Done: the vehicle and weather.** `World.step(dt)` advances the clock, weather and radio, then each `Voyage` in `voyage.ts`: driving, power, temperature, snow, tire tracks, weather radar and siren. It returns lightning strikes as events. It runs in Node without a browser. `main.ts` still decides when a tick is due.
   - **Done: settings.** A world has `keepsRunning` (whether it carries on with nobody there; off by default), `fast` and `climateRate`. Anyone can change `fast` with the `pace` command. The main menu pauses the world only while every player there has it open.
   - **Done: radio conversations.** `World.band` holds what is on the air, so everyone hears the same call. It counts real seconds, so it ignores `fast`.
   - **Done: players, crew and animals.** Each `Voyage` has a `Household` (`household.ts`): pets, flock (`henhouse.ts`), crew, and what they say. It also has `riders`, the players aboard, who all walk, dig and open doors in `riders.ts`. Camera monitors tour, and turn to animals and tornado warnings, on world time. `companions.ts`, `shipmates.ts` and `coop.ts` only draw.
   - **Done: events.** `events.ts` lists what a step can report, such as speech, notices, cries, bites and paw prints. Text names players by ID. Each browser decides what its own player sees and hears.
   - Commands need no queue. The server handles one thing at a time, so a command that arrives between ticks takes effect at once.
   - **Done: birds, enemies and weapons.** Each `Voyage` has `outdoors.ts` (birds, eagles, the horde, struggles and blows), `battery.ts` (mounted guns) and `arsenal.ts` (hand weapons and grenades). A tick is one `World.step` call. Shots, blasts, hits and screams are events. Debris, dust and blood are drawn by each browser and may differ between them. A world given no enemies has none. A new game or server starts with them on: only zombies, in groups of 7.
   - Weather is still worked out around the first vehicle only (item 15).
13. **Done.** Save version 2 has world, vehicle and player records.
   - `records.ts` has `record(world)` and `restore(world, save, surroundings)`, which need no browser. Vehicles and players already in the world stay the same objects, and any others are added. A save that lacks someone who is there is refused before anything changes.
   - Vehicles have stable IDs (`v1`, `v2`, …). Each record holds the layout, journey, doors, snow, crew and animals, and now the mounted guns, radar, roof camera and both monitors. Each player record names a vehicle and a place in it.
   - Each vehicle's `pose` is its place on the map in 1.8 m units, plus its heading. `Journey` still decides where it is when loading, until item 14.
   - `saves.ts` checks a save. `legacySaves.ts` turns version 1 into version 2 first, as `v1` and `p1`. It also gives one-cell beds from older saves their second cell, using `oldBeds.ts`.
   - Not saved: enemies, struggles, shots in the air, and unlimited power. A game alone keeps that last one in its browser.

**Homes: done.** Each player has a home vehicle, `Player.home`, kept in saves. It is the first one they board, then whichever they last sat down to drive. A vehicle cannot move until everyone whose home it is is aboard (`Voyage.muster`), and trying to drive it shows a "Man overboard" warning to everyone there. Nobody waits for a player who is away.

**Online milestone:** two friends aboard one moving homeship. Use the plain highway with enemies off, which avoids map streaming and outdoor creatures. Items 1–5 and 7–13 are required. Item 6 can wait until after the milestone, but must come before item 18.

- **Done: the server.** `server/host.ts` runs one world and everyone connected to it, and `server/main.ts` gives it sockets, a file and a clock. [How to run it](server.md).
   - `protocol.ts` defines the messages. A browser says hello with the password, and gets its player ID, a token to come back with, and the whole state. After that it sends commands, and receives what changed 20 times a second along with sounds and notices.
   - The state is a save plus `live`: doors, seats, gun angles and what each player is doing.
   - `readCommand` checks everything a browser sends before `perform` sees it.
   - Someone whose connection drops stays where they are for 20 seconds. Then `World.leave` takes them out of play, and nobody waits for them. `World.return` puts them back aboard their home: where they were if that was in it, otherwise in the cab.
- **Done: the browser.** **Menu → Play with friends** joins a server.
   - `mirror.ts` keeps a copy of the server's world in the same objects that a game alone uses, so everything that draws or reads them works unchanged. It never runs the simulation. `live.ts` is what the server adds to the save for this, such as what the crew are doing and how far each door is open.
   - The copy is shown 0.1 seconds in the past, and moves smoothly between messages.
   - Your own player walks at once. Each message says which of your commands it includes and for how many ticks, so the browser repeats the steps after that and corrects any difference. Seats, doors, switches, dials, guns and hand weapons work the same way: `Mirror.send` does it here first, then passes it on. A change to the controls is put back after each message until the server's copy includes the command, so a dial never jumps back while it turns. Your gun and ammunition are worked out again from the server's count and what you have done since. Your own shots and blasts are shown once, when you fire. What shots hit, how the truck drives, and everything the crew and animals do still wait for the server.
   - `connection.ts` gets in, and back in after losing touch. `online.ts` is the form and the notices. `friends.ts` draws the other players.
   - A page out of sight counts as having the menu open.
   - **Done: Skitters and eagles.** `menace.ts` is what the server says about them and whoever they hold, and how a mirror shows that. Anyone can turn all enemies on or off with the `enemies` command. Which kinds come is the developer's to set, and Skitters and eagles start off. What moves is packed into one string for each creature, so 15 Skitters and 4 eagles bring a player's traffic from about 40 to 90 KB a second.
   - Each press to break free counts at once in your browser. The server still decides whether you got loose.
   - Each command says which moment the browser was showing. The server keeps the last 0.6 seconds of where creatures were (`trail.ts`), and tests a player's shots against what they saw, up to 0.4 seconds back.
   - Nothing attacks someone whose connection dropped.
   - **Done: zombies.** The horde is deterministic: what it leaves to chance comes from a seed (`chance.ts`), so the same seed and the same events give the same horde. Browsers do not run the whole simulation, because they see players late and compute sines slightly differently, and would drift apart. Instead both sides share the rules in `march.ts` for how a zombie carries on, and the server tells of one only when it does something else.
      - A movement says where it was, when, and how it goes on from there. The server works out where that puts it by now, and sends another only once the zombie is somewhere else. On the road it is measured along the road, so the truck's own speed does not matter. Browsers ease from one movement into the next.
      - A sense event says what it has noticed or suffered: attacking, sprinting, screaming, wounded, limbs lost, climbing, dead. Strides, swings, falls and clubs follow from these.
      - Each zombie takes about one movement a second. Thirty add about 2 KB a second for each player, and 420 add about 20 to 40. A server allows 420 zombies and Skitters at once, as a game alone does. When keeping up takes most of its time, it lets no more in until that eases.
      - Zombies far from everyone walk as herds (`herd.ts`), up to 6,000 besides the 420. A herd's movements are told as one zombie's would be, whatever its size. Its places are told once, about 16 bytes for each member in lines of 64, and after that only the line a straggler has joined. Which places are empty is told 32 to a number. A herd of 2,000 walking by adds nothing measurable each second, and one besieging a parked truck costs what its 420 zombies do. A browser shows a herd from this alone, and an older server that says nothing of herds is shown with none. Where each member stands as the herd goes round buildings and scenery is not told. Each side works it out from the map, the herd's place and the course its lanes are drawn for, which is the one more number a herd tells. A browser takes each course when it shows the herd as it was when the server took it.
      - On a server, those far from the truck and everyone on foot think five times a second and walk straight on in between. Where the parts of a body are is only worked out when a shot or a gunner asks.
   - **Done: snow.** `snowNews.ts` tells browsers the weather that fell each climate second, and they work out where it settles, slides and melts with the same `snow.ts`. That uses only arithmetic, so it comes out exactly the same everywhere. The server keeps the same copy they have, and corrects the cells that footprints, shovels, doors and wings have changed by more than 4 mm. Falling snow takes 1 to 3 KB a second for each player this way, instead of about 330.
   - **Done: the developer's consoles.** The state already carried the weather. `live.ts` adds the kinds of enemy, broken instruments, unlimited power and the climate's pace, so the consoles show a server's world as they show one's own. A control keeps what its user set until the world shown here includes that command (`Mirror.shows`).
   - **Done: the Florida map.** A server's world is where a game alone starts. `server/map.ts` says which map before anything else loads, and `mapFiles.ts` reads its files from disk in place of `fetch`. `MapWindow` keeps the roads, bridge spans, terrain and building sites loaded around the truck and around anyone far from it on foot, and fits a few buildings' walls to the grid each tick. What a building is to walk into (door, windows, stairs) waits until someone on foot is within its 48-unit square: `Obstacles.sitesNear` asks for it then. Roads that stay loaded when the window moves keep their curves.
      - The welcome names the map and the version of its files. A page on another map changes to it, and one with other files asks to be reloaded.
      - Only the server plans routes. `routeNews` sends each browser the thinned line, the turns and the progress, and `adoptRoute` shows them without a search.
      - Changing roads, a vehicle's distance and offsets start measuring something else. `slide` carries the browser's copy across by its place on the map.
      - A zombie on the road is told of by where it stands on the ground (`lie` in `menace.ts`), so it stays put while the road bends under the truck.
      - A building's front wall, and which of its walls are too near a road to block, go by the chart of the whole map and not by the roads loaded at the time. They come out the same on the server and in every browser.
   - Still to come online: other players' footprints on the road, and more than one loaded window, so that everyone has to stay within a few kilometres of the truck.

### D. Leaving the vehicle

14. Define world units and vehicle poses. Keep outdoor creatures, tracks and shots in world coordinates, and center only the drawing on the local player.
15. Sample weather at a map position for each vehicle and walker.
16. Make map data belong to a world. Load tiles around every active vehicle and player, and release them when nobody needs them.
17. Walking over terrain with scenery collision is done. People on foot stay behind when a vehicle leaves. Add boarding any vehicle.
18. Run a second vehicle, driven independently.

## Main risks

- **Items 12 and 13 can change single-player subtly.** The baseline replay covers the simulation modules but not `main.ts`, so also compare the running game before and after.
- **Item 14 changes the most behavior.** It follows the online milestone so that networking is proven first.
