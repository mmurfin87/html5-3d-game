# Sanctuary in Transit

[Play on GitHub Pages](https://mmurfin87.github.io/html5-3d-game/)

Pushes to main run the traversal tests and production build before GitHub Actions publishes the dist directory to Pages.

An HTML5 homeship traversal prototype. See [the design brief](GAME_DESIGN.md) for the broader game.

Use Node.js 24. Run `npm ci`, then `npm run dev`. Run `npm test` for traversal checks and `npm run build` for type checking and the static site in `dist/`. Serve that directory with `npm run preview`.

## Sound

Press a key or tap to start audio. Adjust **Menu → Sound volume** or set it to zero to mute. The setting persists in this browser. The engine, road, ventilation, footsteps, weather and mechanisms use synthesized Web Audio. Try stepping through the port door into the cab in a downpour.
When radar confirms rotation, a two-tone siren sounds throughout the vehicle every five seconds. Tap the red strip or use **Clear siren & light** (**G**) on the radar or seated dashboard. Radar tracking continues and the alarm rearms after the all-clear.

Stereo follows the camera orientation and your position on the truck. Listen for individual tyres along the wheel gangways, doorways admitting wind, hail on glass, runoff and lingering drips. Nearby zombies groan, shuffle and strike. Mounted guns have powered aiming, distinct reports, casing sounds, reload and heat cues. Use **Menu → Enemies console** to spawn a group, or F8 to seed a storm.

## Play with friends

If someone has [put the game online with its server](docs/deploy-server.md), open their link and enter a name. Otherwise:

One of you [runs a server](docs/server.md), which keeps one world for everyone. The rest open **Menu → Play with friends** and enter its address, a name and the password. You share one homeship, its crew and its animals, and see each other by name. The world pauses once everyone has the menu open or has left. **Leave this world** goes back to playing alone, and your own saves are untouched. Worlds on a server are on the Florida map too, and have enemies until anyone turns **Menu → Enemies** off. Up to 420 zombies and Skitters come at once there.

The weather and enemies consoles and **Infinite power** change the world for everyone, so on a server they are for its developer. Enter the server's developer password under **Menu → Developer password** and choose **Unlock consoles**. The menu then shows them, and **F8** opens the weather console, as in a game alone. The page keeps the password until its tab closes. A server whose owner has set no developer password has no consoles.

## Cruising and charging

Start cruising on autopilot at 32.4 km/h at 14:00 on a cleared stretch of interstate with the solar wings retracted and the battery at 52%. Check the upper corners for speed, distance, charge, time and operating state.

| Button | Key | Action |
| --- | --- | --- |
| Solar controls | E | Amber station or driver HUD. Stow or extend both solar panels. |
| Navigation controls | E | Cyan station or driver HUD. Set cruise speed and toggle autopilot. |
| First person / Top down | F | Switch walking cameras. Move the mouse to look around. Esc frees the cursor. Click the game to resume. On touchscreens, drag to look. I/J/K/L also work. Movement follows your view. |
| Walk / Truck view | V | Switch between the full truck and the character. Moving also enters walking mode. |
| Time ×1 / Time ×8 | T | Speed up the journey and charging cycle. Walking speed stays the same. |

A day lasts four minutes at normal speed. Engage autopilot to drive at the selected cruise speed at any hour. Both cruise and solar settings persist when you leave the cab. Panels generate power in daylight wherever the sun reaches them. Stowed wings keep their top section on each side exposed, so they still give a quarter of full output, even on autopilot. The other sections add their share as they slide out from under the stack. The homeship's autopilot needs them fully retracted. Engage it with the panels out and **PILOT** and **SOLAR** both flash while the truck holds still. Flip **PILOT** to cancel, or flip **SOLAR** to retract: it keeps flashing until the panels are in, then the truck sets off. Deploying the panels while cruising brings the truck to a stop the same way. The camper van and semi have no such restriction. At zero charge the truck stops and disengages drive. Recharge in sunlight and engage drive again. Reloading starts a fresh journey until you load a save.

On a phone, use portrait or landscape. Touch the lower-left corner for a thumbstick that appears under your thumb. Push gently to walk slowly, farther for full pace, and past the ring to run. The amber button in the lower right does whatever is in reach: sit, pet, open a door, shovel or take a gun. A smaller button beside it offers the next choice, such as a door beside you. In first person, drag anywhere else to look, including from the buttons: tap to press, drag to turn.

Tap **Draw** for the shotgun, and again for the **M16**. **Fire** sits above the action button with reload and, for the M16, grenades around it, in the same places on mounted guns. Hold it to keep the M16 firing. Keep a finger on Fire and drag to aim with the same thumb. In the driver’s seat the thumbstick drives and steers, **Autopilot** and **Stop** sit under your right thumb, and **Panels** opens the full dashboard. The camera button cycles first person, top down and truck view. Time speed, pets, crew and journey readings are in **Menu**.

## A first walk

On a new journey, the camera holds over your character’s shoulder on the level 01 port gangway for two seconds. Over the next eight seconds it pulls back and pans around the moving homeship into Truck view. Move or switch views to take over immediately. Opening the menu ends the sweep. Resume and Load never replay it. With reduced motion enabled, you start in Truck view. Use WASD, the arrow keys or the thumbstick. In the overhead view, up moves toward the bow. On Cockpit, walk sideways through an open doorway to reach the catwalk. After the camera turns, release the direction key. Left and right now follow the rail, and up walks through an open doorway into the ship. A held key keeps its direction through the turn.

Hold **Shift** while moving or tap **Run** to toggle running. The amber stamina meter lasts four seconds at 1.7× walking speed. Walk or rest to refill it automatically. When exhausted, you walk until the meter reaches 30%. Running does not speed up climbing.

On exposed walkways, the patio and road, gusts above 45 km/h push you downwind, even while standing still. At 100 km/h walking directly upwind slows to 6% of normal speed. Rails and walls still block movement. On exterior stairs wind affects climbing speed, and releasing the controls lets you hold on. Indoor routes stay sheltered.

Enter through the port side door beside the dashboard. Step forward into the gap between the seat and navigation to cross the cab. The amber solar station is one cell left of the door and the cyan navigation station is two cells left. Face the highlighted target and press E or tap the prompt. Click or tap a nearby component to choose it directly. Use E again to close the panel or stand up.


On the Cockpit deck, climb aft along the starboard wall from two cells behind the bow. On the port side, start just forward of the aft door and climb toward the bow. Both routes share a landing with their next flight on Habitat. Step inboard to exit or keep walking to reach the Greenhouse. For the express route, start one cell to port of the cockpit doorway and walk left along the cab wall. It skips Habitat. Release to pause or reverse to back out.

For roof access, walk down the Greenhouse center aisle through the rear door. Turn left on the gangway and walk two cells to the striped landing. Follow **↓ → ↑** to the ridge, turning anywhere on each platform. Return with **↓ ← ↑**, then walk right to the door.

Select **Raise front steps** at the cyan navigation console or in the driver’s seat before using manual drive. Autopilot waits for them if you engage it first. Once stopped with drive disengaged, select **Lower front steps** to reach the road. Wait for the road prompt before descending.

For wheel access, take either Cockpit catwalk and walk three cells toward the bow or stern from the center doorway. Hold down at a striped opening. Left and right follow the wheel gangway. Hold up at either striped landing to return to Cockpit.

## Exploring on foot

Park, walk down the front stairs and keep going. You can walk anywhere: across the desert, along the road or into town. The camera pulls back in the open, and an arrow above the buttons shows the way back to your vehicle and how far it is.

Buildings stand along the highway in small settlements. They stay where they are when you return. On the Florida map they come from real building outlines. Every building is open. Walk in through its front door to find its own rooms, partitions and furniture, laid out inside exactly the walls and windows you saw outside. Taller ones have stairs. Walk onto the first step and keep going, and turn around to come back down. From above, the roof lifts away while you are inside.

Walls stop bullets and grenades, though both pass through doors and windows. Zombies cannot walk through walls either. They look for the door. Upstairs, nothing on the ground can grab you. Wind and snow stay outside. Saving indoors brings you back to the same floor.

## Layout

Cockpit measures 11 by 15 cells. Habitat and Greenhouse each measure 9 by 15 cells. The four-cell-wide cab extends two rows forward of Cockpit. The wheel gangways run at X = ±7 on level −1. Negative Z points forward.

Interior, front and rear stairs use the same staircase, flight and landing model in `src/staircase.ts`. Each flight has flat landings at both ends. A full-level climb spans one sloped cell, an express climb spans two, and a switchback uses three one-cell climbs of a third of a level each. Wheel stairs run laterally. Only landings connect to a deck. The simulation runs at 60 Hz with a top speed of 32.4 km/h.

## Front patio and road access

Walk right out of the cab and follow the STEPS marker toward the bow. Hold **Left** to descend, **Right** to climb. Up and Down let you sidestep between the rails.

At the middle landing, walk **Down** through the automatic grille door into the five-cell-wide Engineering room. The gangway behind it runs aft to the motor catwalk, which is open to the weather with a rail all the way round. In first person face aft toward the motors. Aim at a handle on either side of the passage and press **E** or tap the highlighted action to isolate, connect or reset it. An upright handle is connected, a lowered handle is isolated and a centered handle has tripped. The lamps show whether power is available. Tap **Diagnostics** or look away from the handles and press **E** to open the cabinet. The port rack controls factory traction. Switching it off stops the truck and disengages autopilot. The starboard rack controls survivor solar charging, weather radar, instruments and radio. Expand **Solar sections** to disconnect individual panels without stopping deployment. Switch settings persist across saves.

Engineering shows stored energy, solar generation, live demand and estimated game hours at current net draw. When a load is blocked, its two readings show delivered and requested kW. Choose radar, weather or radio to shed first below 5 kWh. It reconnects at 7 kWh. The 500 kWh bank reserves its last 0.5 kWh for propulsion and solar movement. Other auxiliary feeds reconnect at 2 kWh. A tripped or manually isolated circuit stays open. At zero charge with no sun on the top sections, deploying the wings takes 15 seconds at normal speed using the manual backup. The manual backup also winds them in while the wing motor breaker is tripped.

**Room temperatures**

Read the temperature beside your location or check all five rooms in Engineering. Storage is the main Cockpit deck behind the cab. Sun warms the glass, driving warms Engineering and open doors let heat escape. The insulated Habitat cools slowly. The greenhouse can get hot in sunlight and cool rapidly after sunset.

Each room has a wall thermostat. Turn **TEMP** to set 5–30°C and **MODE** to select Auto, Heat, Cool or Off. Drag with a mouse or touch, or tap or press **E** to step through settings. Flip **VENT** to open or close the room vent. Select the display for full controls and diagnostics. With a weapon equipped, aim at a control and press **E**.

Watch the window edges frost over in freezing weather and thaw in sunlight. Below 7°C you can see your breath unless reduced motion is enabled. Temperatures and frost persist across saves.

**Troubleshooting in Engineering**

- **F01** records the peak load that opened the 55 kW main breaker. **F02** on traction indicates loss of upstream power. Reset the main and restart driving after the wings finish moving. Normal acceleration alone stays below the limit.
- **Surge** follows a direct hit on the radar, weather sensors, radio mast, PTZ camera or an exposed solar section. The struck equipment stops until you reset its breaker: the radar stops turning, the radio beacon goes dark, and all cameras and monitors shut off with the **CAMERA** breaker. Check the affected branch, including the eight small switches under the retrofit rack. Resetting a breaker leaves any separate device fault intact.
- **Overcurrent** stops both wing motors. Wings on their way out stay where they are. Wait for gusts to ease or snow to slide or melt before resetting, and the pending movement resumes. Wings on their way in carry on by the manual backup at a fifth of the speed, so you can always pull them in to drive, and retracting scrapes the snow off. Reset the breaker once they are stowed. The charging circuit is separate.

Follow the open-sided gangway to the rear motors. Walk Up to return to the landing. This route stays open while driving.

While parked, continue left from the landing to the road. Walk Up onto the pavement and Down to return to the foot of the stairs.

## Driving and weather

Sliding doors open as you walk up to them. Two buttons on the Survivor console set every door at once, and the active one glows. **AUTO DOORS** makes them open by themselves. **LOCKDOWN** closes them and leaves them to you: press a door to open it and press again to close it: click, tap, or press **E** on the outlined door or the one you are facing. **O** works the nearest door. On a phone, the action button also offers **Open** or **Close** for the door in front of you. The whole doorway counts, from either side, and a yellow box marks it. Pressing an automatic or crew-locked door opens it for three seconds. Doors never close on you. With a weapon drawn, use the first-person crosshair or top-down cursor and press **E** to operate the outlined object. Clicking still fires.

Click or tap the raised cockpit keys from close by in top-down or first-person view. A touch acts when you lift your finger, on the control it first touched. It can roll slightly, land under the thumbstick or come while another finger is down. With mouse look active, aim the white dot and click. Press Esc for a free cursor. Click an instrument screen for the full popup. Green keys indicate active settings and gray keys are unavailable.

- The crawler’s two overhead camera displays work independently. The rocker below each screen or the power button in the expanded view switches that monitor on and off. Each draws 20 W on the camera circuit. An off monitor skips all feed rendering. Journey saves remember both switches. Click a screen to watch it live or use **Cameras** from the driver’s seat. Flip the amber toggle on either monitor to cycle modes, or tap a mode label directly. In the live view, select **Left** or **Right** and drag the three-position lever. **Stay** holds a channel. Turning the knob or using the arrow keys also selects Stay. **Tour** cycles every eight seconds through the grille, rear, greenhouse, pen and individual pet cameras. **Motion** follows the latest chase, fight, warning, intruder alert, rooster call or hatching. It stays on that subject until the next event. The left display starts on Tour and the right on Motion. The menu’s **Overhead previews** setting controls only the small screens. Snapshot mode holds the last image while you walk or settle into the seat, then refreshes the screens at least 200 ms apart. Live previews alternate between visible screens each frame. Both preview modes use 192 × 108 pixels and reuse the main view’s shadows. When you enter the cab or switch channels, each preview starts with larger shapes and adds finer details on its next two updates. Expanded cameras stay live at 960 × 540.
- **Roof PTZ** is mounted on the port rail of the roof gangway. Select it to pan, tilt and zoom. A tornado warning automatically aims the camera at the radar contact and takes priority on every Motion display. Clearing the siren leaves tracking active. When the warning ends, manual aiming returns and Motion resumes the latest animal feed. Rain and fog can obscure the view.
- On the Survivor console, **SOLAR** deploys or retracts the solar panels. Press **LOCKDOWN** to close every door. Occupied doors close once clear. Press again to close any reopened doors. Press **AUTO DOORS** once to go back to automatic doors, even while the crew hold a lockdown. The truck display shows the mode and how many doors are open, and opens a security map where you can press any door. The camper display opens a single panel with live power readings, solar controls and its three doors.
- On the center console, engage **PILOT** on a road. If the front steps are down, PILOT waits and both PILOT and **STEPS** blink until you raise them, then the truck drives off. Rocker indicators are mint for an active request, amber for an inactive request with power available, and dark without power. A control that cannot act springs back and says why. Turn the **KM/H** knob by dragging with a mouse or touch. Tap or press **E** to step the setting (reverses at either limit). Read the set speed beside the knob. Use **STOP** for an emergency stop. Drag the joystick with a free cursor.
- On the left console, **LIGHTS** cycles the headlights and **CAB** cycles Off, White and Red. Press **B** while seated to cycle the same selector. Red dims the instruments for night driving.
- On the overhead radio, drag **TUNE** to select channels 1–10 and **VOL** to adjust radio volume from 0–100%. Click, tap or press **E** to advance one channel or step the volume by 5%. Volume reverses direction at either limit. The six lower presets select channels 1–6. The rocker above **VOL** switches radio power on or off and glows green when powered. Use **Mute** in the radio panel to silence audio while keeping reception active. The smaller right dials adjust squelch and the key between them toggles adaptive squelch.

Face the driver's chair and press **E** or tap **Sit**. The first-person windshield view combines the dashboard, navigation and solar controls. Drag the joystick up/down to drive and left/right to steer, or use W/S and A/D or the arrow keys together. Centering the steering holds your world heading. Drive through gaps in the barriers or posts to leave the road. Large rocks, parked cars, rails and posts stop the truck on contact. Back away to clear them. Autopilot is available on pavement and centers the truck on the current road. Manual input disengages autopilot and preserves the cruise setting. Release to brake. The speed meter shows motor draw and metres per 1% of battery before solar generation. Emergency stop cuts speed and disengages autopilot. Press **E** or tap **Stand** to leave the chair.

The last vehicle you sat down to drive is your home. It will not move until everyone who calls it home is aboard. If you try to drive without someone, **Man overboard** flashes with their name.

You start with empty hands. In **first person (F)**, scroll the mouse wheel, press **X**, or tap the weapon button to go from empty hands to the shotgun, then the M16, then back. Scrolling up goes the other way. Empty hands disable shooting. Left click or press **Space** to fire, and **R** to reload. Ammunition is unlimited for both. Touch players can drag to aim and use the Shotgun or M16, Grenade and Reload buttons.

- **Shotgun:** six shells, pump action. Each shell fires 20 pellets that spread quickly, so it hits hardest up close. The blast also knocks back zombies and Skitters in a cone reaching about 2 metres ahead. It swats Skitters off the ceiling or out of a leap, and knocks zombies off the front steps. Walls and closed doors stop the blast.
- **M16:** a fully automatic rifle with 30-round magazines. Hold the trigger to fire 12 rounds a second. An empty magazine reloads by itself in two seconds. Right click or press **Q** to fire a grenade from the launcher under the barrel, even while reloading.

Grenades detonate on contact with a zombie or a floor, or after three seconds.

Your pack has **unlimited grenades** for the M16 and rail MGs, including those on the side gangways. Right click or press **Q** to launch one per shot. Each Habitat twin turret has its own **five-round semi-automatic grenade magazine**. Each press fires one grenade. Holding the trigger does not repeat. The last grenade starts a two-second reload automatically. Press **R** or tap **Load grenades** to top up a partial magazine at any time. Stay mounted to finish reloading. Reloads are unlimited and each turret’s loaded count is saved separately. On touch, tap **Switch to grenades**, then **Launch** once per shot. Switch back to resume MG fire.

The forward machine gun on the front patio rail is **double-barreled**. Walk right out of the cab and forward to the starboard corner. Press **E** or tap the mount prompt and hold Space or Fire to shoot. The guns take turns, together firing twice as fast as a rail MG. Each has its own 120-round can. **R** or Reload changes the emptier one while the other keeps firing, and pressing again changes the other. The other rail MGs also hold 120-round cans and reload with **R**, and stop firing while they do.

The two twin turrets are at the front corners of Habitat, forward of the solar wings. Walk to either corner and press **E** to enter.

The **roof gangway** has a quad AA machine gun midway along the walkway and a twin flak cannon at the bow. Press **E** to mount, aim with the mouse, touch drag or WASD, and hold **Space** or **Fire**. Both turn a full circle and point up to the zenith. Lead targets with the quad’s slightly scattered tracers. Flak shells explode near Crows and eagles or at maximum range. In darkness, fog or a storm, every flak and grenade explosion lights a patch of sky around it amber for about a second, so nearby birds stand out as silhouettes. Release the trigger to cool the barrels.

**A gun is no shelter.** Zombies, Skitters and Crows attack you and the crew at a gun just as they do anywhere else, and eagles do at any gun in the open. Only the two Habitat turrets are safe from birds, and only Skitters that have got inside can reach them. One on the hull cannot get through the enclosure. Blows and pecks land while you keep firing. Anything that grabs a gunner drags them off the gun, and you have to break free before you can take it again.

The birds that wander overhead are **Crows**. Wild Crows never attack, even when shot at. Mutant eagles command Crows of their own. Each eagle stands off, high and distant, and calls in a group of 5–8 Crows once nobody has fired at it for a few seconds. When they have joined it, it circles high overhead and sends them to mob anyone in the open, including gunners. They go for you first.

An eagle attacks only once all of its own Crows are dead. It swoops at whoever is nearest in the open, you, the crew or an animal, and latches on with its talons. It aims at one spot, so a quick sidestep makes it miss.

- **You** have 4 seconds. It holds on and pecks until you press **E** or tap 8 times, someone pulls it off, or it is shot. Run out of time and it carries you away. It plucks you off any gun in the open, too.
- **Crew** have about three and a half seconds before it lifts them. Confident, rested and healthy people are more likely to wriggle free.
- **Animals** have about one second.

Until it lifts, anyone beside the victim can pull it off, and any hit makes it let go. Near misses do not. Once it is airborne only shooting it down helps. The victim falls back aboard, hurt but alive. Otherwise it flies away to its nest and returns alone about 25 seconds later. Whoever it took turns up aboard after a minute, crew in their own bunk.

Any hit or near miss sends an eagle with empty talons back to a safe distance, where it calls another group if it has none left. Firing at a distant eagle delays the call. Shooting an eagle down scatters its Crows, and taking shelter stops the attacks.

Eagles arrive in groups, three on average, and take turns to swoop. Each has 20 health, which does not recover: a bullet takes 1 and an explosion 4. The next group comes about a minute after the last eagle falls. Fallen eagles stay on the ground during the session.

**Enemies** defaults to **On** in the game menu. Switching it off clears zombies, Skitters, mutant eagles and their Crows. Wild Crows remain and weather continues normally. Your browser remembers this setting across journeys. When you play with friends, the switch is shared by everyone, and the server remembers it.

**Menu → Enemies console** has a switch, an average group size and spawn buttons for each kind of enemy. Only zombies come by default, in groups of 7. Skitters and eagles are off until you switch them on, in groups of 7 and 3. Each group varies by up to half either way. Turning a kind off removes it from the world. Your browser remembers these settings too. In a world on a server, its developer sets them for everyone and the server remembers them.

With enemies on, zombies and any Skitters appear along the road in separate groups, up to 420 at once. Zombie groups come every 10–25 seconds and Skitter groups every 40–80 seconds, sooner while driving. Zombies go for people first, then animals, then the truck, and the nearest comes first among people. You and the crew count the same. They resume roaming when nothing is in range. A player on the road draws attention within 36 world units, even from a zombie beside the truck. A parked truck draws attention within 14 units, rising to 40–70 while driving depending on speed. Each shot reaches 115 units for 12 seconds, then fades over 8 seconds. Zombies stand as tall as you and the crew.

Zombies far from everyone walk as herds, alone or on a server. A herd moves as one crowd, standing in knots with gaps between, and costs the same however many are in it. There can be up to 6,000 zombies in herds besides the 420. A zombie becomes its own within 40 units of the truck's hull or of anyone on foot, the nearest first, and goes back into a herd when it has wandered more than 55 units off with nothing on its mind. When all 420 are taken, the rest of the herd waits at 40 units, and one steps forward for each that dies. Drive in among them and the ones around the truck are always the real ones. The dead take up no room. The **Enemies console** lets a zombie group average up to 2,000. Whatever happens to one of a herd happens to it as a zombie. A shot lands on whoever it reaches first, and those within 3 units of one that screams run with it while any of the 420 are free. A blast, a lightning strike or flying debris reaches into a herd as it would any crowd, whether or not there is room. A tornado on the ground takes up whoever it reaches, and those beyond the 420 are simply gone. A gale carries a herd downwind. A herd goes round what stands in its way. It parts round anything narrower than itself, such as a parked car or a house in front of a big herd, with each zombie keeping to one side of it and closing up behind. Coming to something longer, such as a row of barriers or a building wider than the herd, it turns and walks along it, round by the shorter way if it is after someone. A zombie in a herd that meets such a wall anyway is put outside it at the nearest place, and one standing on the very middle of a barrier may step over it. A building counts whole for this, even where it stands over a road that the truck drives through. Going round is worked out from the map alone, so a server and its browsers agree on it, give or take a zombie astride a barrier. For now, a zombie that is part of a herd leaves no tracks in snow and makes no sound, and a herd that turns sharply beside a car or a house may send a few of its zombies through it. A herd more than 300 units from everyone is forgotten. On a server everyone sees the same herds, and the same zombie step out of one. A server from before there were herds has none, and its zombie groups average 60 at most.

Aim down from a gun and lead moving targets. Headshots and crushed heads kill instantly. Moving tires stamp snow and crush individual body parts in either direction. Zombies strike the truck and sometimes climb the lowered front steps while parked. Once aboard, they cross the patio and pursue you on the cockpit deck, in Engineering and along the motor catwalk, heading for the cab entrance when you go higher up. The gun display tracks kills for the session. Their attacks do not damage the truck.

**Aboard, zombies move as a crowd.** They make way for whoever is closest to their target, spread out and surround you where there is room. Those who find no way forward, because a door is locked or there is nobody on their deck, prowl about until something changes.

**An injured zombie screams and sprints** toward where the injury came from, whether that was a shot, a bite, a tire or a lightning strike. It heads that way, not after whoever hurt it, until it comes across something to attack: the truck within 14 units, you on the road within 18, or anyone it can reach aboard. Then it goes after that, still sprinting. The sprint ends after 20 seconds, or at scenery or a wall aboard. During its first second, zombies within 3 units join in, and each of those rouses its own neighbors the same way. Only the injured one screams, and in a crowd you hear at most two at once.

**Losing limbs changes how a zombie moves**, and all of them can still sprint:

- **One arm.** It lurches along with its head lolling and the other arm swinging.
- **Both arms.** It runs bent over, face first.
- **One leg.** It drops to all fours and bounds like a dog, faster than it ran before. With no arms either, it hops.
- **Both legs.** It walks on its hands. With one arm left, it drags itself.
- **All four.** It can only squirm.

A crushed torso forces a crawl.

**Zombies pile up to get aboard**, even with the front steps raised. While you are parked, those in front of the bow crowd under the middle landing, brace on all fours and climb onto each other's backs. The motor catwalk at the stern is just as low, and those behind the truck heap up there. So are the wheel catwalks along both sides, where they climb over the middle and take the wheel stairs up. Any that end up right against the hull claw at it for a while before joining in. From three bodies up, one at a time can haul itself over the rail. From the stern they walk forward past the motors, through the Engineering door and up the front stairs. Locking that door holds them on the catwalk. It usually takes eight or more zombies. A notice warns you when a heap starts to rise. Kill one underneath, throw a grenade or drive off, and everyone above it falls. Bodies in a heap stay there longer and can be climbed too. The patio machine gun can aim steeply enough to hit the bottom of the heap at the bow. The side guns cover the catwalks. No gun covers the stern, so use grenades or drive off. Zombies with no arms, or too crippled to stand, only serve as steps.

**Sprinting zombies do not climb, they hurl themselves.** They leap onto the heap from over three units away, scramble up it and fling themselves over the rail one after another. A sprinting pack can put its first zombie aboard within about four seconds of starting, and all but a few follow. Some leaps fall short. Shooting into a heap without killing can set the whole thing off.

**A zombie with all its limbs picks up one with none** if it sees it within 9 units and has nobody right in front of it. It carries the body overhead, even at a sprint, and swings it as a club. A blow knocks you back a step, or jars you at a gun, and wounds crew and animals. Shoot off one of its limbs, or kill either of them, and it drops the body.

**Zombies grab you too**, on the road or aboard. One that gets within reach takes hold of your head and bites. Press **E** or tap 8 times within 4 seconds to throw it off, just as with a Skitter.

**Run out of time and you die**, whatever has hold of you. Each pull from someone else buys you at least another second and a half. A zombie or Skitter leaves you where you fall, and the view draws back to the whole truck. An eagle flies off with you while you watch from outside. About five seconds later you wake in your bed, unharmed, and nothing can grab you for the next 8 seconds.

Sitting in the cockpit frees the cursor for the joystick and dashboard controls. Drag away from the joystick to look around. Standing up restores mouse look if you return to first person. Mounted guns keep mouse look active. Press Esc to free the cursor and click the scenery to resume aiming. Use I/K to look up/down and J/L to look left/right. Tap **Center** or press C to face forward.

Use **Headlights** (H) to cycle Auto, On and Off. Auto follows daylight. **Cab** (B) toggles the warm interior light independently. Both settings stay in effect when you stand. In first person or top-down view, open the dashboard to control both lights. Open Navigation to drag the throttle toward reverse or forward. Release to return to neutral.

Moving storm cells bring drizzle, rain, sleet, snow, lightning and hail. Cloud cover, precipitation, fog and the length of the seasonal day affect solar charging. The cab weather station reports sunrise, sunset, wind, precipitation and available sunlight.

From the driver’s seat or standing beside navigation, point at the overhead radar or radio screen and press **E** or tap the screen to open it. Press **E** on a control to operate it directly. **R** reloads your weapon. The entire map table opens the chart.

Power rockers show mint when powered on and amber when switched off with power available. The indicator goes dark when the supply is unavailable. Restoring power preserves the switch position. Press the rocker to toggle power. The taller toggles below show the selected setting in green. **MODE** switches between precipitation (PREC) and velocity (VEL). **RANGE** switches between 6 km and 1.5 km. Switch **RADAR** off to save 1.5 kW while keeping the local readings. **DISPLAY** controls only the radar screen. The scanner, alerts and five surface readouts keep working with the screen off. Each sensor has its own rocker beside its readout. Click, tap or aim and press **E** to flip a switch. Journey saves remember these settings. Breakers and faults still take precedence. Press **SILENCE ALARM** or the red warning strip to acknowledge the siren or the scope to open the full report.

The radio monitors ten channels. The green trace shows voices as peaks above a fluctuating noise floor. The gold line marks the tuned channel. Tap the spectrum in the expanded view or press **1–9** or **0** (channel 10) while driving. Conversations last 30 seconds to five minutes on a random channel. Expect a new call about once a minute when the band is clear. Longer calls finish before another begins. Stay tuned through the pauses for the reply and sign-off. You may hear only one side. Listen in the cab. Distance and ionization along the route affect reception. The recordings use Piper Lessac and Ryan medium voices. The game filters the speech and mixes in static as reception changes.

The overhead speaker pans as you turn and fades as you walk away. Cab walls muffle the sound, and opening a nearby door lets more through. **Volume** and **Mute** affect only the radio. **Auto** squelch follows the noise floor by default. Uncheck it to set a minimum received signal percentage. Set it to zero to hear static between calls. Journey saves remember these controls.

In the radio popup, expand **Radio developer tools** to see the current random or triggered conversation, channel, elapsed time, speaker and scripted line. This follows the broadcast even if you cannot hear it. To replace the current broadcast, choose a conversation and channel, then select **Tune and start conversation**. This replaces any current call. Random scheduling resumes automatically. Drag either **Received signal** slider to override that station from 0% to 100%, including during a call. Uncheck its box to restore automatic reception. Overrides follow the station across channels until cleared or the page reloads. Noise and mast outages still apply.

Open **F8 → Instruments** or **Menu → Weather console → Instruments**. Uncheck a device to simulate a failure. **Restore all** clears simulated faults. Faults last for this session only. The console keeps showing the actual weather for comparison. The amber radar sector behind the radio mast is blind and weak distant echoes can go undetected.

The radar, wind instruments and aft radio mast each have a yellow power and electronics box facing the roof gangway. The roof scanner sweeps 6 km every five simulation seconds. Road ahead is up. Rain, snow and mixed precipitation have separate colors with stronger echoes at 3 and 15 mm/h. The dark area during startup has yet to be scanned. Switch between **Precipitation** and **Velocity** and select **1.5 km** for nearby storms or **6 km** for an overview. In velocity mode green echoes move toward the radar and red echoes move away, corrected for truck motion. Brighter colors indicate faster motion.

A **tornado watch** means conditions favor rotation. A **tornado warning** means the scanner measured a tight pair of opposing velocities. A gold ring marks the estimated location in either mode. The warning expires after six simulation seconds without another detection. A warning cannot confirm touchdown. Dry or distant funnels and those hidden behind the mast can escape detection. Temperature, humidity and pressure traces show the last minute of onboard readings. Loading a save or jumping seasons starts a new scan and history.

After two sweeps, the cab forecast estimates arrival windows and crossing times in simulation seconds for precipitation on your course. The HUD prioritizes nearby funnels and vehicle strikes over tornado, blizzard, wind and lightning risks. Watches are estimates. Storms can change course or dissipate, and dry hazards can escape detection.

Open **Menu → Weather console** while walking or driving, or press **F8**. The simulation resumes when the console opens. Select precipitation, pressure or visibility. Hover to inspect, tap or click to pin a location relative to the vehicle, or keep vehicle readings on the HUD. Rates use liquid-equivalent mm/h. Jumping seasons rebuilds nearby cells and changes the saved weather clock. Reduced motion disables lightning flashes, bolts and the amber glow of explosions.

Open **F8 → Storm settings** to scale storm size, duration, extra lightning bolts, snowfall and rainfall from 0.5× to 2×. Size and duration apply to newly formed cells, including seeded storms except dense fog and tornadoes. The other sliders apply live. Extra bolts leave the timing of damaging strikes and full flashes unchanged. Settings travel with each save. **Reset storm defaults** restores 1×. See `src/stormSettings.ts` for the multipliers and baseline values.

In **Menu → Weather console**, choose **Seed a storm** and tap **Develop**. Try Downpour, Blizzard, Dense fog, Hail, Thunderstorm or Tornado. Pin an offset first to aim there. Otherwise the cell approaches the vehicle’s current position. Allow 15–45 climate seconds and watch the map, or close the console to see the approach from the cab. The storm keeps moving independently. A close pass or direct lightning hit is possible but not guaranteed. The severe weather map shows charge, rotation and recent strikes. Lightning and tornadoes currently cause no damage.

To test snow, open **Menu → Weather console** or press **F8**, develop a **Blizzard** and select a greenhouse pane, solar section, deck or ground in the snow readout. Watch depth, load and temperature as the storm passes. Compare stacked and extended solar wings. Snow persists across saves. Precipitation in mm/h measures water equivalent. The depth readout in cm accounts for density, compaction and melting. At 1×, two real minutes of steady snowfall deliver one hour’s water equivalent on a fully exposed, freezing surface before losses. Jump to a warmer season to watch it melt.

For a quick test, open **Menu → Weather console** and tap **Add 20 cm of snowfall everywhere**. Each press queues 20 climate seconds of falling snow across the region at 1 cm per second. The console shows the amount left. Shelter, wind, settling, sliding and thaw affect what stays on each surface. Saves preserve the remaining snowfall.

Watch snow travel down the glass onto the inboard solar sections. Retract the wings to push snow off the six sliding sections. The two upper sections stay exposed. Snow reduces charging in proportion to panel coverage, so buried top sections leave stowed wings with nothing. Check the HUD for overall coverage or the weather console for individual sections. Fully retract and redeploy buried wings to recover up to 75% of clear-panel power while the top sections remain covered. On exterior walkways and stairs, walking compacts a path and pushes banks to either side. Select a surface in the console to check mean and peak depths.

Deep snow spills through open exterior entrances and fans across three interior floor tiles per doorway. Sliding doors admit snow as they open. Tracks and drifts persist after the door closes and gradually melt indoors. Select **Doorway drifts** in the weather console for mean and peak depth.

Snow deeper than 5 cm slows you on the road and exterior walkways. At 1 m, the route closes. Walk into the buried cell, then hold **E** or the on-screen prompt to shovel it. You stay braced in place while digging. Release at any time and keep walking once the depth drops below 1 m, or hold on to clear the cell down to 25 cm. The same works if snow buries you where you stand. Nearby banks can slump back into the gap. Pits dug on the road last until you drive away or load a save. The deck readout shows snow underfoot and the weather console shows mean and peak depths for mapped surfaces.

## Cab doors

Walk toward the port, patio or Cockpit door from either side. It slides open automatically, stays open while you stand in the doorway and closes behind you, unless the doors are in lockdown. The overhead view lowers the walls so you can see the aisle.
## Save and load

Open **Menu** or press **M** to pause. With other players, the game pauses only while everyone has the menu open. Choose **Save** in one of three slots, then **Resume**. On a later visit, open Menu and **Load** a slot to replace the current game. Saving is manual. Slots belong to this browser profile and site. Clearing site data removes them.

Each slot includes your deck edits, position and stair progress, stamina, day and time, journey, battery, solar panels, autopilot, cruise speed, weather, cockpit view, lights, gun ammunition, radar settings and camera monitors. Saves from earlier versions still load. Held inputs are released on pause. A manually driven truck brakes when resumed unless you apply throttle again.

## Choosing a vehicle

Open **Menu → Choose a vehicle**. **Camper van** comes with a furnished 4 × 6 living space behind the cab. Select **Van exterior** to inspect the roof and body, then **Camper van** to rearrange the furniture. The shell and floor are permanent. Use **Floor** to clear an item. To leave, stop the van, disengage autopilot and walk left or right across the cab. The sliding doors open automatically. Walk back toward either orange step to board. In lockdown, press a door to open or close it. The steps are fixed, so there is nothing to raise before driving.

**Homeship** restores the factory truck. **Bare truck** starts an empty build. Each choice opens a preview. **Apply** replaces your current layout while keeping the journey. Save to a slot first to keep a custom layout, or use **Cancel** to return without changing vehicles.

## Deck editor

1. Choose **Menu → Bare truck** for a bare truck or **Menu → Edit layout** to change the current vehicle. Level 0 contains the fixed chassis, cab and engineering. Use **Add Level** to raise the grid, up to three construction levels. The factory truck already has all three.
2. Rotate the view in quarter turns. Use the level selector or ↑ and ↓ to move between levels. Higher decks disappear while you work. The cab marks the bow. Cyan outlines your position.
3. Tap or drag to paint. **Floor** restores walkable floor, **Walled floor** adds walls along exposed edges, **Partition** divides rooms and **Erase** removes the tile. **Wall fittings** edits the bottom, middle and top of fixed perimeter walls. Dim cells are fixed. A **Bed** takes two cells. Tap where the pillow goes and the foot takes the next cell. **↻ Pillow** sets which way it points, and tapping a bed turns it to the next way it fits. Painting over either end removes the whole bed.
4. **Undo** and **Redo** work across levels. **Reset all** returns to the bare chassis for scratch builds or the factory layout for factory trucks. Escape and **Cancel** ask before discarding changes.
5. **Apply** updates the truck. Save to a journey slot to keep changes after reload. **Export** downloads the layout as JSON. **Import** opens a layout for review without replacing the journey. In layouts and saves from when beds were one cell long, each bed gets its second cell where it is least in the way, and one with no room for it is taken out.

Connect walkable tiles to the cab door on scratch builds. If your current position disappears, Apply moves you to the cab entrance. Scratch builds omit the factory gangways, turret mounts and solar roof. For a red obstruction or unreachable tile, use **Show cell** to visit its level. Columns run across the truck and rows run from bow to stern.

For a two-level starter, paint the first two cells directly behind the cab door (column 6, rows 2 and 3). Add Level 2 and paint column 6, rows 3 and 4. Choose **Stairs**, face south toward the rear and tap row 3 in that column.

### Stairs and platforms

To build a **Switchback**, start on Cockpit or Habitat. Tap the lower platform, then choose three teal arrows. Each arrow places a landing two cells away and raises it by ⅓ of a level. Tap the current platform or use Undo to go back one step. Switch decks to inspect the gold preview, then choose **Continue** to return to the starting deck. Each tread and intermediate platform needs clear space on both decks. **Floor** removes the entire staircase from either deck.

Try a U-turn on the factory layout. Choose **Habitat, column 5, row 9** and tap **↑ → ↓** (columns and rows 5/7, 7/7, 7/9). Apply the layout. From the lower platform walk toward the bow, turn right, then walk toward the stern to reach Greenhouse.

For a staircase with a stop on every deck, select **Stairs** and tap the same Habitat cell until it shows **◆↕ All levels**. On the factory layout try **Level 2 · Habitat, column 5, row 8**. The other platforms land in column 5 on Cockpit row 10 and Greenhouse row 6. Hold Up or Down to continue, or walk sideways onto Habitat. Clear the shared platform to remove both flights, or clear one tread to remove just that flight. Through stairs skip Habitat.

Choose **Menu → Edit layout → Stairs**. Tap a teal cell to place stairs. With Stairs selected, tap the same **cell** again to cycle through the available connections. Habitat cycles ↑ Up, ↓ Down, ↕ Through, ◆↕ All levels. Cockpit and Greenhouse cycle through one floor, express and All levels. Existing platforms accept matching landings and block treads. Blocked choices are skipped. Each tap is one undo step. Tap a blocked editable cell for the deck and coordinates of the obstruction. The bow is the north end of the grid.

| Direction | Where to start | Result |
| --- | --- | --- |
| ↑ Up | Cockpit or Habitat | Connect to the deck above. |
| ↓ Down | Habitat or Greenhouse | Connect to the deck below. |
| ↕ Bidirectional | Habitat | Connect Cockpit to Greenhouse through Habitat without a middle exit. The second tread extends toward the bow when placed from Habitat. |

Every flight can be walked both ways. For an adjacent flight at row 8, the lower platform is at row 9 and the upper one at row 7. The two platforms and shaft are placed together. For a through flight at row 8, reserve rows 8 and 7 on all three decks and put the upper platform at row 6. This example assumes a northward climb.

Use **Platform** for a standalone walkable pad or an extension beside a landing. A flight can use a preplaced platform at either end. **Floor** on a linked landing or tread removes the entire connection and preserves any separately placed pads. Undo and redo work across floors. Apply checks connectivity. Save to a slot or export the layout to keep it.

### Checking performance

Run `gamePerf()` in the browser console to get the mobile and desktop targets, recent rendered FPS, frame time, CPU timings, draw calls and triangles. The window holds up to 180 rendered intervals. Draw calls and triangles include security camera passes in the same frame. For a clean comparison switch views or weather, run `gamePerf(true)` to clear history, play for a few seconds, then run `gamePerf()` again. The menu and tab visibility changes break the timing interval. View, weather and speed describe the moment of inspection.

Each per-frame value includes mean, 95th percentile and peak. Simulation includes weather and snow physics. Weather includes the snow surface solver. `groundTrackMs` measures ground updates and tire contact within `snowPhysicsMs`. Rendering CPU time includes `snowPrepMs`, which includes ground mesh and texture preparation in `groundPrepMs`. Avoid adding nested timings. Check snowTicks and peak cost because most frames have no snow update. At 8×, snowTicks counts two snow updates for every eight climate seconds. Each update combines four successive weather readings. Browser timing precision can round short work to zero. Snow GPU time and total snow memory are unavailable (null). Measure those budgets separately with a profiler.

### Choose a map

Use **Menu → Map → Start drive**. Save first. Each map keeps its own three local save slots.

- [Florida · OpenStreetMap](https://mmurfin87.github.io/html5-3d-game/) is the default. It starts the homeship northbound on Florida’s Turnpike near St. Cloud, heading toward I-4. The map includes the corridor through Lakeland to Tampa and the I-4 approach to downtown Orlando. Side streets end at the edges of the corridor.
- [Straight highway](https://mmurfin87.github.io/html5-3d-game/?route=highway) is the original endless road. The camper van and semi start there.

Choose **Menu → Infinite power** to keep the battery full. Breakers and safety interlocks still work.

The [streaming guide](docs/streaming.md#i-4-corridor) describes coverage, elevation and route testing. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Elevation data comes from USGS 3DEP.

### Greenhouse chicken pen

Look for the straw pen on the right side of the Greenhouse, aft of the stairs. Open **Pets → Chicken pen** (F7 on desktop) for activities, preferred companions and egg progress. **Export Behavior** includes the flock.

Poppy, Pepper and Juniper roam, peck and roost at night. Calm encounters build preferences and chases teach birds to avoid a bully. Hens take turns brooding one egg for 36 simulation seconds. Chicks mature in two simulation minutes and can raise chicks themselves. Laying pauses at eight birds. No feeding or tending is required.

In **Edit layout**, paint **Chicken pen** tiles (CP) on any interior deck. Tiles sharing an edge form one enclosure. The flock occupies the largest enclosure. Clearing the last tile pauses the flock until you place another. Rusty the rooster crows at dawn. Listen for squawks during scuffles or nearby gunfire, chirping chicks and a crack when an egg hatches.

### Animal relationships and territory

Proximity builds familiarity. Dogs learn trust and affection from company, shared naps, exploring together, protection and comfort after a scare. Repeated peaceful naps establish a favorite patch of home turf. A dog may guard it from a less trusted visitor or defend it against boarders. The claim fades with disuse. Warnings and eight-second scuffles can lead to retreat, a cooling-off period and later reconciliation. Confidence and sociability adjust at the change of day.

Chickens learn individual preferences from companionship, tending chicks, crowding and scuffles. Sociability and boldness can rise or fall within a limited range around inherited traits. Chicks and brooding hens are excluded from fights. A banner names the fighting animals and their deck. Repeated calls and alternating lunges last through the encounter. Neither species suffers injuries from these disputes.

**Pets → Export Behavior** includes event counts and recent experiences with before/after values. Each dog retains 24 events and the flock retains 48, plus 20 recent sound cues. Each journal uses seconds on its own simulation clock. A scuffle has two perspectives. Count the “Scuffle” entries to count incidents. New telemetry begins when a save first runs this version.

### Animals in weather

Rain darkens dogs’ and cats’ fur, and snow collects on their heads and backs. When they get inside they shake it off, leaving damp paw prints that fade over 18 seconds. Wet fur and paws dry naturally and need no care.

A shower on the patio, snowflakes on the roof and snow underfoot are separate experiences. Dogs and cats can bound through snow, sniff a drift, look up into the rain or shake and seek cover. Personality, intensity and previous experiences influence their reaction. The inspector and behavior export show these reactions. Dogs and cats remember each preference across saves and use it when choosing where to roam and rest.

Sheltered pens stay dry. Hens and chicks that walk through a doorway drift can hop, investigate or shake and move to a clear patch of the pen. Reactions last six seconds and each animal gets at most one new experience per condition per minute of uninterrupted play.

### Crew

Four people live aboard. Each has a personality, a shift and skills that improve with practice.

| Crew | Known for | Sleeps |
| --- | --- | --- |
| Mara | Gunnery, steady nerves | 21:00–05:00 |
| Theo | Animals, easily startled | 22:00–06:00 |
| Imogen | Electrical work, night shift | 08:00–16:00 |
| Dez | A bit of everything, never sits still | 00:00–08:00 |

Everyone claims a bunk and sleeps there on their off hours. Beds decide how many crew are aboard. Remove one in **Edit layout** and its owner leaves until you place another reachable **Bed**, keeping their skills and friendships. The van and semi have two bunks.

With time to spare, crew play fetch with dogs, fuss over cats, tend the chickens, keep watch at the guns, talk to each other, stroll or settle on a sofa. Needs, talents, distance, weather and past experiences decide what comes next. Pets befriend them in return.

Urgent work goes to whoever suits it best:

- **Zombies in range.** Mara, Dez and Imogen take the guns covering them. Skill affects reaction time, aim and overheating. The roof guns answer eagle attacks. Crew never fire at zombies already aboard. Use an occupied gun yourself to relieve its gunner.
- **Skitters closing in.** The alarm goes up when one comes within about 25 meters, or 45 meters for three or more. Someone runs to the cab and presses **LOCKDOWN**, and anyone passing an outside door shuts it by hand. Everyone who can shoot mans the guns before the Skitters are in range. When they get close, crew leave the outside guns and come in. Crew carry keys, but never unlock a door with a Skitter beside it. Eight seconds after the last one has gone, every door returns to the way you left it. Press a locked door to slip through. It shuts and stays locked behind you. Press **AUTO DOORS** or **LOCKDOWN** yourself and the crew leave the doors to you for the rest of the attack. In your own lockdown, crew open doors by hand and shut them behind them.
- **Tripped breaker.** An electrician walks to Engineering and resets it. Main power is worth waking up for. Circuits you isolated stay isolated.
- **Frightened pet.** Theo or Dez comes to comfort it.
- **Boarder.** Confident crew fight it. Others get clear. A friend in trouble brings out courage.
- **Someone they love, caught outside.** In a lockdown, sensible crew stay in and shout. Someone who loves the victim enough unlocks the door, runs out and leaves it open behind them. Theo does this for almost any animal, Dez for a favorite, and anyone might for a very close friend. Anything outside can walk in. The others shut the door when they can, and hold it longer for someone they trust. You can press the open door to shut it yourself.

Whoever saw it loses a lot of trust in the runner and a little affection. It costs more if something got in, and more again if it hurt someone. Saving an animal they love softens the blow. The rest hear about it in conversation. Talking it over with the runner mends a little. Crew are slower to help someone they do not trust.

Lockdown takes about ten seconds, so Skitters that start very close can still get in. Skitters crawl over the whole outside: every wall, the cab roof, the greenhouse glass and the roof. The rear landing and solar wings are in their way, so they go around. They check the doorways and look around in between, until they notice an open door and go in. Automatic doors open for them as they pass, as for anyone, and any door that is standing open will do, even a locked one you have just pressed. They also leap at anyone outside, on the gangways, patio, rear landing or roof. An open door is a way to leap through as well. A leap goes to where you stood when it sprang, and only catches you if you meet it on the way. Keep moving and it misses, then lies dazed for a moment. They spread out rather than pile up, and no more than two at a time leap at the same person. Those locked out roam the hull for about 45 seconds, then climb down, drop off and back away, where the guns can reach them. Gunfire draws them back.

Skitters hunt whoever is closest to reach: you, the crew or the animals. Once one has picked someone, it is fixated on them for 10 to 16 seconds and ignores everyone else, even right in front of it. After that it looks for whoever is nearest again. It gives up sooner on a player it cannot catch for now. Zombies aboard are the same, as long as they can walk to whoever they are after. Some Skitters would sooner watch than hunt: with someone in the greenhouse, they lie still on the glass above and stare down. Zombies prefer you and the crew, and settle for an animal when they can reach nobody else. A zombie grabs people face to face, locks its arms around them and bites at the neck. A Skitter crouches wherever it is, on the floor, the ceiling, the outside of the hull or the road, pounces from up to two cells away, wraps its legs around its victim and gnaws at their head. Crew and animals on the move can slip clear of the leap too. The victim struggles free eventually, but every bite costs health. To help:

- Stand beside them and press **E** or tap the prompt five times to pull the attacker off.
- Shoot it. A wound or a lost leg loosens its grip and a kill ends it.
- Leave it to nearby crew and dogs, who pry it off a leg at a time.

The crew come for you too. While a Skitter has you, anyone fit runs over and hauls at it. Each pull counts for three of your eight presses and is not lost if you run out of time, so three pulls free you even if you do nothing. Badly hurt or terrified crew stay away.

No crew member dies. At zero health someone is knocked out and boarders lose interest in them. They come round after 14 seconds. Below 45% health crew stop working and limp to their bunk, where a full recovery takes about half a day. Lighter injuries slow them down until they heal. A bandage marks anyone hurt.

The crew speak aloud, with captions. They shout warnings, call for help when something grabs them, chat with each other and answer you. What they say depends on what is happening, how they feel, how well they know you and what they remember. Pull a Skitter off someone and they will bring it up later. You hear ordinary talk when someone is near you on the same deck. Shouts carry through the ship. **Sound volume** in the menu controls the voices.

They also hold conversations. They ask after each other's day and health, answer with what really happened to them, and tell friends stories from before the ship. News travels this way too. Only those who saw a pet die, or a friend get hurt, know about it until someone tells them. Hearing that a friend is hurt sends people to visit. Hearing that you rescued someone makes them like you more. Anyone who has shaken off a Skitter can teach the knack, which helps others get loose sooner. An alarm cuts a talk short, and whatever was left unsaid stays unknown.

Press **P** or tap **Crew** to see what everyone is doing, their health, skills, friendships and decision scores. **Fire at will / Holding fire** controls whether they shoot. Gunfire draws more zombies and scares the pets. Stand near someone and press **E** or tap **Talk**. Saves keep the crew. Older saves gain all four automatically.

### Homeship cats

Miso, a friendly ginger tabby, starts in the Habitat. Soot, an independent charcoal cat, starts in the Greenhouse. Both roam, seek cozy naps, watch the flock from outside the pen and learn from their encounters with you, each other and the dogs. Cats retreat from nearby boarders. They meow on arrival when called and purr when petted.

Energetic, curious dogs sometimes chase a nearby cat with a clear escape route. Cats leap onto cat trees or duck under tables, then emerge after twelve seconds. A call or boarding alert interrupts the chase. Each interior deck has a cat tree in the default layout. In the editor, place **Cat tree** or **Table** next to an open floor tile to create another escape spot.

While walking, press **E** or tap **Pet [name]** for the closest available animal. Tap a specific animal directly with your weapon holstered to choose it in a group. You can reach over the pen fence to pet hens, chicks and the rooster. Focused switches and controls take priority over the pet prompt.

Dogs wag and wiggle when petted. Cats purr and can pause to rub against your legs. Birds bob their heads and cluck. Sociability, confidence and trust shape the response. Each bird remembers past pets through its saved journal totals.

**Pets → Next** cycles through all five companions. **Call all** (J) calls both species and **Pet nearest** (K) pets the closest companion. Older saves gain both cats automatically. **Export Behavior** lists them under `cats`.

### Homeship dogs

Pets pause to sniff or look around after exploring. Cats can climb a free cat tree to survey the room. Friends influence where pets explore and settle. Wary pets give rivals space, and timid hens can move away from birds they dislike. Familiar walks no longer build confidence. Daily learning gradually returns toward innate traits when experiences stop reinforcing a change.

Open **Pets** or press **F7** and select **Export Behavior** to copy a compact JSON report (homeship-animals-v3). Each pet keeps 12 recent decisions with a reason and up to three scores, five comfort memories and five recent history entries in the export. Full saves retain all learned places. Activity, proximity and sleep totals sample every quarter second and restart on load. The switches count tracks same-action target changes within a second. The rankingChanges count compares the winning score with the same eligible choices after removing explicit relationship adjustments. It excludes choices already ruled out, such as approaching a distrusted animal.

**Sleep in any bed nobody is using.** Stand beside either end of it and press **E** or tap **Sleep in bed**. Press **E**, Escape or a movement key to get up. The last bed you slept in is where you wake if something kills you, and it is saved with your journey. You start with one picked at random, from those the crew have not claimed if there are any. If your bed is removed or in use, you get another. Crew go without a bunk while you are in theirs.

Look for a sofa and dog pillow at the rear of the Cockpit, the front of the Habitat and the rear of the Greenhouse. In the editor, paint **Dog bed** (Db) to add a pillow or **Floor** to remove one. Stand in front of a sofa and press **E** or tap **Recline**. Move or use **Stand up** to get up. Try the Greenhouse on a clear night to see the stars through the glass roof.

Press **J** anywhere aboard to call all five pets, then **K** to pet the nearest companion on your deck. Start walking as they arrive and they’ll follow you between decks. Once you settle down, they resume their own activities.

Tired dogs weigh the time and energy needed to reach a resting spot against its comfort, safety and familiarity. They still favor pillows but may settle nearby when the route is long. Below 25% energy, rest becomes more urgent. An undisturbed nap lasts at least three seconds and continues until the dog has at least 95% energy. Calls, alarms from nearby threats and startling sounds can interrupt sleep.

Dogs can roam from Engineering to the roof, including the cab, patio and catwalks. They use automatic doors, cannot open doors in lockdown, take alternate paths around closed doors, and wait if a closed door blocks every route to you. The inspector shows each dog’s deck and flags blocked routes. Dogs stay aboard when you go down to the road.

Tap **Pets** beside **Menu** on mobile to toggle the inspector. Use **Next** to cycle pets, **Call all** to call the pack, **Pet nearest** to pet the closest companion and **×** to dismiss the inspector. On a keyboard, **F7** opens the live inspector. Press **]** or choose **Next** to cycle pets. Expand Personality, Relationships, Recent learning or Decision scores for details. The scores show the best candidate for each behavior at the last decision. Learned changes show confidence and sociability since birth. Compare the dogs during a thunderstorm or after a burst of gunfire. Petting reinforces a social approach once per activity. Save slots retain learned preferences and recent experiences. Loading starts a fresh activity.

When a zombie boards, the nearest dog gives a double bark and a HUD alert names the deck. A five-second cooldown groups arrivals. Check **Pets** to see who is attacking or retreating. Confidence and activity favor pursuit. Sensitivity, fear and nearby crowds favor retreat. A bite wounds a zombie and a second bite can finish it. Dogs can warn you about ceiling Skitters but can only bite them on the floor.

**Boarders can kill the animals.** Zombies seize dogs, cats and chickens they can reach. Skitters pounce on them from the ceiling, wrap their legs around them and bite until they are dead, then spend about five seconds eating. A Skitter that finishes its meal springs back to the ceiling. Dogs and cats survive several bites and chickens only a few. To save one, press **E** beside it to pull the attacker off, or shoot the attacker. Crew and dogs come to help as well. Crew on the same deck usually get there in time. From another deck they can save a dog or cat, but rarely a chicken. Confident animals break free more easily. A cat in a tree or under a table is out of reach.

A dead dog or cat is gone for good on that journey and stays in the **Pets** panel. Friends among the pets and crew take the loss hard. While one hen survives, new chicks can take the place and name of lost birds. Rusty the rooster is not replaced. Loading an earlier save brings everyone back. Set **Enemies** to **Off** to keep the animals safe.

### Habitat lighting

Aim at a rocker in first person and press **E** or tap the prompt. The entry switch on the port side of the forward partition and the left switch over the kitchen counter both operate the ceiling lights. The right switch over the counter controls kitchen lighting. Each bed has its own reading lamp.

Engineering has separate **CAB** and **LAMPS** breakers on the factory and survivor racks. Switches remember their settings through a blackout. Follow the glowing tread markers to find the stairs.

## Voice credits

The crew's voices are computer generated. Theo's voice comes from the [CSTR VCTK Corpus](https://datashare.ed.ac.uk/handle/10283/3443) (speaker p274) by Christophe Veaux, Junichi Yamagishi and Kirsten MacDonald, University of Edinburgh, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It was synthesized with [Piper](https://github.com/OHF-Voice/piper1-gpl) and [Chatterbox](https://github.com/resemble-ai/chatterbox), then edited. Mara, Imogen and Dez use Chatterbox with voices from [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M).
