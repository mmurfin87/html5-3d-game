# Sanctuary in Transit

Working title · Design brief for the HTML5 game. The repository contains a playable three-deck traversal prototype. The following describes the intended game.

## 1. The vibe

> You are on a journey, even while sleeping.

The player can get up, walk through a familiar room, step onto a steel catwalk and watch abandoned cars and faded mile markers slide by. The homeship carries everyone toward the same destination, even when nobody is giving orders. Preserve that feeling of riding a train through unfamiliar country.

### Home and landscape

Use the scale and exterior walkways of a Caterpillar 794 AC mining truck as a reference. The crew removed the entire dump bed. They fitted a cockpit and storage deck, a single enclosed Habitat deck and a rooftop greenhouse to the electric chassis. The crew wrapped all four Habitat walls in ribbed aluminum siding salvaged from RVs. A continuous teal stripe ties the walls together. Thin walls sit at the outer edges of the 9 × 15 floor. Both side aisles are usable interior space.

Each exterior wall face has three equal-height slots. A window replaces the siding in any chosen third. Adjacent glazed thirds form one taller opening. Solid sections accept shelves or bookcases, and the bottom third also accepts a desk. As in the cab, a desk below a window leaves the view clear and space for storage overhead. Lower fittings occupy only their depth. Crew can walk under the top third. On Cockpit, Habitat, Greenhouse and the side walls of Engineering, choose **Wall fittings**, tap a perimeter cell and select the face at corners. Choose **Solid** to clear a slot.

Connect rooms, machinery, lookout points and weapons with doors, stairs and railed walkways. Make it possible to recognize the way home from a glance at a doorway.

Earth after the collapse is lush. A clearing can be full of life and still offer almost nothing safe to eat. The families cannot settle here. The route is fixed, but the reason for choosing its destination is open. They may have heard of a region with abundant resources or learned how to farm again and need fertile soil.

The player leads the group, an ordinary man trained to operate and maintain the machine. Start with perhaps two small families. Keep the changing population at or below fifteen. People follow their own routines, respond to alarms and can die. Show what is at stake through ordinary moments, such as someone putting a meal aside to take watch.

The tone is a cozy apocalypse. Leave time between threats for people to resume their lives. Keep the living quarters safe throughout the MVP. Reserve a possible single invasion for a later story climax. Dangerous room-by-room exploration belongs off the ship.

### Two views of one place

| View | Composition | Play |
| --- | --- | --- |
| Primary | Elevated third person, looking down with the bow toward screen north. Align room walls with the screen axes. Remove the diagonal 45-degree rotation. | Walk between rooms, operate equipment, repair systems and explore sites on foot. The whole world is open to walk, and every building's rooms fill exactly its outline. |
| Scenic | Side-on along exterior walkways, with a view past the railing to the landscape. | Keep movement responsive. The player can fight here. Every danger gets an advance alarm, even during quiet scenic moments. |

Use restrained detail, realistic proportions and readable silhouettes. Keep the warmth of the interior against the open prairie and the greenhouse greens. Avoid exaggerated cartoon shapes and dense surface grime. A useful framing test from the concept discussion shows the leader at a console, several rooms visible around him and a cleared interstate bordered by rusted wrecks pushed onto the shoulders decades ago.

### Defense during travel

1. During normal travel the homeship follows its course automatically. The player moves around freely. The player can engage or disengage autopilot at the cyan cab console.
2. An alarm identifies an approaching threat early enough to reach a station. Crew members respond independently. Give the player time to see what they are doing.
3. In combat the player gains limited control over the homeship and uses mounted weapons against rival heavy vehicles, smaller attackers or raiders on foot. Ranged positioning matters. Breaking contact with everyone alive counts as success.
4. Damage can reduce speed, disable equipment or force a stop. Visit the affected system, repair or replace it and get moving again. Let damage persist when the crew can only manage a partial recovery.
5. Restore the sound and rhythm of ordinary travel. A small upgrade or a replacement part should change what the crew can do next time.

Off the ship, use the same top-down controls to search bounded sites for parts and supplies. Give cover and sight lines a purpose. A successful trip ends with getting supplies back to the families.

### Furniture and contextual Use

Grid occupancy determines placement. Physical geometry determines movement. The cab is the first room to use this model. Anchor each fixture to a deck and cell with an offset and orientation. Rotate one or more local collision boxes with it. Leave every gap that fits the player walkable, including space inside a furnished cell. Apply this principle as other rooms are converted.

The cab spans X −3 through 0 and Z −9 through −8. The windshield row holds the factory dashboard and navigation controls, a yellow solar retrofit and a wooden communications table. Each is 0.96 cells wide. Their depths are 0.55, 0.65, 0.55 and 0.65. The fixed 0.65 × 0.70 seat sits at the rear of the cell behind navigation. The facing edges leave a 0.65-cell aisle for a 0.40-cell player. Keep that route open from the port door to the patio and Cockpit.

Use E or the touch prompt to act on the highlighted target. Choose by distance to the reachable surface and facing direction. A direct click or tap chooses a specific component within the same reach and visibility limits. The full map table opens the chart. The radar and radio occupy the overhead console above navigation. Decorative parts belong to their fixture. Portable objects retain an identity while carried or placed in a surface slot.

Each target supplies a contextual verb and an action (Use, Open, Take, Place, Harvest or Configure). The cab currently uses Use and Configure. Storage and harvesting belong to future fixtures. The overhead radio and radar face the seated driver. The radio samples all ten channels for intermittent calls. A tuned channel can receive speech only while the carrier exceeds the noise floor by a detection margin. Voice reception depends on distance and mean ionization along the path. The ionosphere shares the atmosphere seed, seasonal daylight and climate clock. Its 500 m grid blends into a 25 km grid between 4 and 6 km. Surface weather and lightning do not affect it. Conversations last 30–300 real seconds, even during accelerated travel. Pick a random channel every 50–70 seconds, delaying the next start until at least five seconds after the previous sign-off. Each turn uses the current speaker’s coordinates and transmitter strength. Both remain accessible after standing. The ham radio embeds its ten-channel analyzer beside the speaker and tuning dial. The chart is illustrative, heading is fixed and the weather screen shows daylight and a short-range forecast. RPM and temperature are estimates derived from speed.

### Energy and forced stops

The cab opens onto the Cockpit center aisle, front patio and port gangway. The patio connects directly to the starboard gangway at X 5, Z −8. Its amber console operates the solar wings. The cyan console switches autopilot on or off. Neither station can be operated remotely. Autopilot follows the highway at the selected cruise speed with any positive battery charge. The homeship's autopilot holds still until the panels are fully retracted. The pilot and solar rockers both flash until either is flipped, and the solar rocker keeps flashing until retraction finishes. Under manual drive, solar panels deploy or retract independently at any speed. Panels produce daylight power from whatever area is open to the sky. The top section of each stowed wing stays exposed, so a stowed truck still makes a quarter of full output. The three sections beneath phase in as they slide clear of the frame above. Motor draw combines rolling resistance and aerodynamic drag, so higher speeds reduce distance per unit of energy. The driver sees motor draw and solar generation separately.

| Condition | Consequence | Recovery |
| --- | --- | --- |
| Battery depleted | Both drive modes stop and disengage. | Deploy in daylight and re-engage after charging. |
| Wheel broken (planned) | The homeship stops even with full batteries. | Repair or replace the wheel. |

The prototype includes a wide exterior inspection view to watch both arrays move. Walking restores the character camera.

### Two-cell rule for stairs

Place the centers of adjacent-deck landings two grid cells apart along the direction of travel. Reserve the intervening cell for the slope. A flight spanning multiple decks needs one sloped cell per level crossed. Only the flat landings connect to the surrounding floor.

Give each direction one meaning at a landing. On the starboard stairs, Down climbs toward the stern. On the port stairs, Up climbs toward the bow. Left climbs the express flight along the cab bulkhead. On a switchback, follow the direction of each flight. The two-cell rule describes the layout. Players can enter anywhere they fit between the rails, keep their lateral position while climbing, and step sideways or diagonally on the treads. Let them turn as soon as their feet clear the bend. Rails prevent stepping off the sides of a flight. The player can release to pause or reverse to back out.

### Front stairs and electric drive

Keep the same camera orientation on the patio, stairs, service deck and road. At Z −11, travel left from X 2 to the service landing at X 0 and left again to the road at X −2. Each flight follows the two-cell rule. Only the lower flight retracts. Use a separate front step control at the navigation console and driver’s seat. Driving requires fully raised steps. Changing step position requires a stationary truck with drive disengaged. Road access requires fully lowered steps.

From the middle landing, Down leads through an automatic sliding door flush with the grille into a 5 × 2 Engineering room. The battery management and motor control boards flank a one-cell open-sided gangway to the 5 × 5 rear bay. Leave a clear path between the two rear traction motors. Use the electrical cabinet here to isolate circuits. Roof boxes are local service points.

### Rear greenhouse switchback

The center aisle opens onto a nine-cell gangway across the stern. Start two cells left of center. Each flight rises one third of the distance to the roof. Each bend has a shared flat landing where the player can stop, turn or reverse.

| Flight | From (X, Z) | To (X, Z) | Ascent |
| --- | --- | --- | --- |
| Aft | (−2, 8) | (−2, 10) | ↓ |
| Across | (−2, 10) | (0, 10) | → |
| Onto the ridge | (0, 10) | (0, 8) | ↑ |

Keep the bow at the top of the screen throughout the turn. Cut away the overhead landing while walking beneath it. Test both directions with held keys and verify that walking along the rear gangway never starts a climb.

## 2. The technology

### Project constraints

Build a custom 3D browser game with fixed camera perspectives. Use Node.js for tooling, TypeScript for game code, Vite for development and builds, and Three.js for WebGL rendering. Keep gameplay logic independent of the renderer. Add low-level libraries only for concrete needs. Build original assets and gameplay systems. The starter's orbit control is a rendering aid and should leave the playable build.

### Proposed implementation

These are starting points for prototyping. Exact dimensions, timing, weapon behavior and camera parameters require playtesting.

- **Movement and cameras.** Keep onboard positions relative to the deck. Track route distance separately and use it to move nearby scenery. Entering the walkway changes framing and the audio mix while preserving player position and simulation time. Fade obstructing roofs or walls. Test orthographic and narrow perspective projections for interior readability.
- **Simulation.** Start with a fixed update step, initially 60 Hz. Store crew, ship systems and threats as plain data with stable IDs. Update movement, energy, damage, weapons and crew behavior independently of frame rate. Use simple character volumes, box colliders and raycasts for visibility and shots.
- **Warnings.** Schedule detection, alarm and earliest possible damage in that order. Feed the same bearing, location and arrival estimate to crew behavior, sound and the HUD. A camera change must never skip the warning interval.
- **Crew.** Start with authored paths between rooms and stations. Give each person a routine and a response to an alarm. When danger clears, let them resume work or help with repairs.
- **Presentation.** Build modular floors, walls, rails and machinery on a common scale. Try Blender and GLB with simple rigs and separate collision shapes. Instance repeated parts where useful. Measure frame time, draw calls and load size before adding visual effects.
- **Interface and audio.** Use HTML and CSS over the canvas for speed, battery, generation source, faults, crew alerts and threat direction. Mix engine rumble with interior hum or exterior wind. Lower ambient sound during alarms and pair audio alerts with visible cues.
- **Content and saves.** Keep tunable rates, repair costs, roles and encounters in validated data. Save route progress, crew health, supplies, ship condition, battery, fuel and encounter state. Start with a small versioned browser save.

### Performance targets

Keep simulation at 60 Hz. Aim for 60 rendered frames per second (16.67 ms per frame). The snow budgets cover additional work per rendered frame and additional resident memory.

| Target | Mobile | Desktop |
|---|---:|---:|
| Minimum sustained FPS | 30 | 60 |
| Snow physics | 1 ms | 2 ms |
| Snow rendering | 2 ms | 2 ms |
| Snow memory | 10 MB | 30 MB |

Use `gamePerf()` in the browser console for spot checks. Compare the same camera, weather and speed after warmup. Use physical devices to assess sustained performance. CPU submission time alone cannot establish GPU cost.

### Proposed playable milestones

1. **Walk through a moving home.** Cross from a furnished room to a catwalk and back. A crew member continues a routine. The landscape advances while the player stands still. Both cameras preserve control and orientation.
2. **Survive one attack.** Signal a hostile vehicle, let the player reach a weapon and allow escape. Verify that switching views cannot cause an unannounced hit.
3. **Recover mobility.** Test a broken wheel, an empty battery and both together. Show why the ship stopped and let the player fix each cause. Test one upgrade that changes the next journey.
4. **Return from a scavenging trip.** Explore one small site, use cover, collect a needed part and bring it back to restore a system.

### Open design questions

How much steering should combat allow? Can the player order a voluntary stop? What happens to the homeship during a scavenging trip? Which destination story fits the families? Set the vehicle dimensions, camera pitch and walking speed together after testing the first room and walkway.

### Driver view and storms

Sitting moves the camera to the driver's eyes and keeps instruments, navigation and solar controls visible together. Standing returns the player to the original approach position. Seated commands share the station logic. Dragging the joystick takes over from autopilot. Deflection sets signed manual speed independently of the cruise setting. Release to brake.

The seated camera pivots at eye level. Each drag stays assigned to the joystick or camera from first contact until release, so looking around cannot change the throttle. Center the view on entry. Keep the headlight setting (automatic, on or off) and cab light switch independent of each other and of the automatic running lights. Both selections persist after leaving the seat.

Clear stretches alternate with brief storm fronts. Gusts drive the clouds and precipitation, and severe storms have a hail core. Lightning cooldowns use real time even at accelerated simulation speed. Respect reduced motion by suppressing bolts and flashes. Weather affects visibility, automatic lighting and solar charging. Damage and steering changes remain future work.

### Cab enclosure

Three sliding doors connect the cab to the port gangway, patio and Cockpit. Each opens on approach from either side, holds while someone occupies the threshold and closes after they clear it. Leave the floor free of door swings. Full-height walls and glass enclose the seated view. Lower the walls for overhead play. Doors work with an empty traction battery so the crew can always reach the solar controls.

AUTO DOORS and LOCKDOWN on the Survivor console set every door. Each button does one thing however often it is pressed, and glows while active. In Auto, doors respond to approach. In lockdown, each door starts closed and changes only when pressed, and stays that way. There are no per-door modes to learn or forget. A press must always do something visible: it opens a door that closes itself, or that the crew have locked, for three seconds. Prefer the door the player faces over a nearer one. Closing waits for a clear threshold. The player’s press outranks a crew lockdown until the next alarm. In the player’s lockdown, crew work doors by hand and shut them behind them. Journey saves retain the mode and any doors left open.
The Survivor panel shows each deck on graph paper. Press a door marker or its label to work that door. The label tracks physical travel.

## Proposed systems for the next prototype

These are design proposals. The quantities below are starting values for playtesting. The current build has no hunger, panel wear or repair costs.

### Food and crew routines

Start with one shared pantry in Habitat. Count **servings** and show how many full meals remain for the present crew. At breakfast and supper, reserve one serving per person, including whoever is driving or on watch. Let the crew eat automatically. At the current four-minute day, requiring the player to serve every plate would dominate the journey.

- **Harvest** a visibly ripe greenhouse bed. Leave the roots in place and show regrowth in stages. Start with a staggered crop schedule so a single missed harvest is recoverable.
- **Place** produce in the galley. One batch makes four servings. Let a crew member handle routine cooking after the player demonstrates it once. **Open** the pantry to see fresh meals, shelf-stable reserves and the next harvest time.
- Use fresh food first. Warn when fewer than two full meals remain. One missed meal slows stamina recovery until the next meal. Keep walking and repair available. Start with two days of emergency rations and defer spoilage and starvation deaths.
- For six people, budget 12 servings per day. Try four batches daily for 16 servings. Missing one batch leaves enough for everyone. Measure how often the player has to interrupt driving to maintain that margin.

### Solar exposure and failure

Keep the choice to travel with panels deployed. The benefit is charging on the move. The cost is exposure. Track the four physical sections on each wing as Port 1–4 and Starboard 1–4, numbered outward from the greenhouse. Store mount wear and cell condition separately.

| Cause | What the player notices | Decision and consequence |
| --- | --- | --- |
| Road vibration | A rattle and an amber mount warning identify a section. | Wear mounts by distance travelled in either direction, weighted by exposed area and speed squared relative to top speed. Slow down or stow to limit wear. A loose mount eventually disconnects that section. |
| Hail | The weather monitor warns of a hail core. Impacts leave visible cracks. | Stow before impact or keep collecting power. Damage exposed cells by hail intensity and exposed time. Partial retraction protects the covered area. |
| Ordinary rain | Reduced visibility and a weather report. | Leave panels deployed without damage from rain alone. |

A parked truck takes no vibration wear. Fully stowed sections take neither kind of damage. Run wear on simulation ticks. Before the first hail impact, return accelerated time to normal and give at least ten seconds of actionable warning, including the three seconds needed to retract. Make the alert available away from the cab.

Multiply the existing sunlight generation by the sum of connected section health fractions divided by eight, each scaled by the share of the section clear of the frame above it. With seven healthy sections and one disconnected, output is 87.5% of the undamaged rate. The solar console should distinguish low sunlight from a fault and show actual versus potential output. Do not impose a speed cap or force braking.

### Inspection and repair

1. **Diagnose in the cab.** The solar console identifies the wing, section, symptom and lost output. Acknowledge the warning or retract immediately.
2. **Prepare in Cockpit.** Take a wrench and, for cracked cells, a spare module. Keep the first kit in a marked locker. The Engineering room can later host circuit diagnostics.
3. **Service from the roof gangway.** Park and stow the arrays. Bring the selected section to a service position within reach of the center walkway. Provide a hand crank for a flat battery. Never require walking on the panels.
4. **Repair and verify.** Tightening a mount needs only the wrench. Replacing cracked cells consumes a spare. With no spare, bypass the damaged cells for partial output. A manual bypass must restore enough generation to recover from zero charge in daylight. Show the changed condition immediately and the restored output on deployment.

### First playable milestones

1. Ship the pantry, one renewable crop and automatic meals. Verify the same consumption and regrowth at normal and accelerated time.
2. Add section diagnostics and vibration wear, then implement the entire loose-mount repair before enabling permanent faults.
3. Add hail warnings, cracked cells and replacement parts. Test a storm at accelerated time, a partially retracted wing, and recovery with zero charge and no spares.

Keep food production independent of traction power in the first pass. Once both systems are playable, test an optional powered greenhouse boost. A dead battery should still leave a path to food and repairs.

### Persistence and layout editing

The menu pauses simulation once every player has it open. Manual slots store independent versioned journey snapshots, each with its own layout. Loading validates the version, fields, player placement and routes before replacing active state. Keep transient input, rendering objects and DOM references out of saves. The asynchronous SaveStore interface in src/saves.ts reads and writes serialized data by slot. LocalStore is the current browser adapter. A server adapter can replace it at the menu construction in src/main.ts without changing the editor or simulation. A save has a record for the world, each vehicle and each player (src/records.ts). Migrate older versions before validation, as src/legacySaves.ts does for version 1.

The first editor uses sparse overrides of the original deck tiles. The 3D renderer and walker read the same tile lookup. The editor holds edits in a draft across decks and validates connectivity from Habitat through stair links and walkways. Imported layout files describe only deck changes and can be applied to a different journey. The cab retains its separate furniture geometry and precise collision system.

### Linked interior stairs

Store each interior flight once, using the lower platform position and the lower and upper deck numbers. Layouts carry additions and removals relative to the original flights. Derive the tread openings, directional marks, landings, mesh and movement from that connection. Validate a saved climb against the saved layout before loading it.

Up and Down describe the connection from the edited deck. Both allow return travel. On Habitat, Bidirectional places an express shaft with no middle exit. Keep each tread cell clear on every intersected floor and check both landing cells before placing a flight. Allow existing flat platforms at the ends. A standalone platform adds level walking space. Clear or undo a flight as one operation across all decks.

With the Stairs brush, tap once to place a flight and tap the same cell again to cycle connections. Habitat cycles up, down, through and all levels. Outer decks cycle adjacent, express and all levels. Existing platforms can host landings but cannot become treads. Skip obstructed choices and preserve the previous flight if none fit. Treat each successful replacement as a single undoable edit.

### Shared staircase platforms

All levels places two reversible flights as one edit. Each rises one deck over two cells toward the bow. Only the matching end and start platforms may overlap. The shared Habitat platform needs a walkable side exit. Vertical input selects the outgoing flight, and sideways movement leaves the stairs. Both connections count for reachability and a saved climb retains its destination. Express flights retain their separate no-stop behavior.

## Environment and weather

The environment is the first adversary. Give players time to spot an approaching front, read the instruments and decide whether to keep driving, stop or stow exposed equipment. Clear intervals reward charging. Gentle rain will eventually replenish water. A storm should leave evidence behind after the sky clears.

### Stage 1 · Atmospheric foundation

One year takes 80 simulation minutes at 1× or ten real minutes at 8×. Every season owns 20 minutes. Blend climate targets smoothly for five minutes centered on each boundary, including the year wrap. Spring starts halfway through the thaw, reaches full strength at 02:30, holds until 17:30 and yields completely to summer at 22:30. At 20:00 the weights are equal. Weather patterns continue across every boundary.

| Season | Minutes | Base °C | Relative humidity | Wind scale km/h | Daylight hours | Character |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Spring | 0–20 | 14 | 75% | 20 | 12 | Thaw, showers, rotating storms |
| Summer | 20–40 | 29 | 50% | 12 | 16 | Long charging windows, heat, violent isolated storms |
| Autumn | 40–60 | 11 | 80% | 30 | 10 | Fog, sustained rain, gales and early snow |
| Winter | 60–80 | −12 | 70% | 24 | 7 | Accumulation, blizzards and cold clear spells |

**How the simulation works.** Sample a world grid spaced 500 m apart. The road runs along its forward axis. Convert journey distance to metres at 1.8 m per game unit. Each query evaluates the four surrounding grid points at the same simulation time and blends them bilinearly. Crossing a cell edge or reversing direction preserves continuity. The vehicle can sit still while pressure patterns pass overhead.

Each point has a surface layer and an upper layer around 5 km. Seeded travelling waves generate pressure anomalies over minutes. Their gradients steer horizontal winds. The layers share a broad pattern while the upper layer also has a faster disturbance. Seasonal baselines, pressure anomalies and the existing day cycle influence temperature and humidity. Compare pressure changes within each layer because their reference pressures differ. Wind bearings describe travel toward a direction clockwise from road forward.

This is a procedural approximation. Grid points have no stored history and exchange no mass or heat. Evaluating them on demand makes distant queries cheap and avoids creating new weather when terrain streams in. The fixed simulation clock, journey position, hour and seed reproduce the field. Save those inputs and the storm generator state. Older saves inherit elapsed simulation time. Save evolving storm cells separately. Older timer-based saves retain their clock and seed when available and start with an empty cell list.

**Testing.** Use Menu → Weather console from either driving or walking, or press F8 during play. Opening the console resumes simulation. Scrub the year, jump to a season midpoint, change the climate clock multiplier or switch the pressure map between layers. The 17 × 17 samples span 8 km per side with the vehicle at the center. Blue denotes low pressure and amber high pressure. A zero rate holds the climate clock while the day and vehicle continue. Closing restores 1×. Saving retains the selected time. The cab weather report shows both layers. Precipitation is the default map. Pressure maps are available for either layer. Scrubbing rebuilds the last 180 climate seconds at the current position. It previews conditions and does not replay the route.

**Live diagnostics.** Keep the vehicle sample visible while inspecting both layers at another location. Hover or use the arrow keys on the focused grid. Click, tap or press Enter to pin a vehicle-relative offset. Leaving the grid returns to the pin or center. Enable “Keep vehicle readings on HUD” to monitor conditions while driving. Both displays include local liquid-equivalent precipitation rate, gust speed, irradiance, cloud, fog, fronts, dew point, estimated ground temperature and 15-second pressure change. Keep these displays synchronized as later stages add visibility, electrical activity and snow loads.

### Stage 2 · Fronts, storm cells and sunlight

Every 12 climate seconds, sample jittered positions in an 11 × 11 neighborhood spaced 1.5 km apart. Moisture and lift govern formation. Avoid spawning within 1.5 km of another center. Simulate up to 96 cells at one-second intervals and retire them after 65–180 seconds or beyond the 9 km buffer. Cells grow for 18 seconds, pulse, then fade over the final 28 seconds. Cell water and electrical charge evolve independently. A pressure tendency compares the same location and hour 15 climate seconds apart. Front labels describe local tendencies in the travelling field. Surface cooling is local to the passing precipitation.

Daylight is centered on noon. Summer sunrise and sunset are 04:00 and 20:00, winter 08:30 and 15:30. At full deployment the array produces 1.6 percentage points of charge per second at 1,000 W/m², and a quarter of that when stowed. Noon sun reaches 1,000 W/m² in summer, 92% of that in spring, 87% in autumn and 81% in winter. Averaged over a clear winter day, stowed wings cover a 4 m/s cruise and the instruments. Under full overcast, extended wings do the same. Clouds, precipitation and fog attenuate this continuously.

Use the grid as the background for smaller, persistent storm objects. Look for cooling aloft over warm moist air, falling surface pressure, saturation and lift. Track dew point, pressure tendency, instability, shear, cloud water and ground temperature. Spawn a cell once in a favorable region. Give it a world center, radius, motion, moisture, charge and growth, mature and decay phases. Steer it with upper winds and let precipitation cool the surface and deplete its supply. Generate cells beyond radar range and retain them until they dissipate or are safely out of reach. Radar and the vehicle must query the same cells.

Aim for 5–15 minute pressure systems, 2–8 minute fronts, 30–180 second storms and 5–30 second cores. Allow several showers with clear breaks under one low. Cold fronts bring gusts and rapid cooling. Warm fronts bring widespread rain. Stalled fronts prolong exposure. High pressure favors clearing. Tune frequencies through atmospheric conditions so a season change never switches off an active storm.

Combine cloud, fog, gust and precipitation intensities independently. Resolve drizzle, rain, sleet, snow and hail from temperature through the column, moisture and updrafts. Report liquid equivalent in mm/h for future collection. Derive irradiance in W/m² from solar elevation, seasonal daylight, cloud and obscuration. Connect it to solar generation when the sky, lights and cab sunrise and sunset agree.

### Stage 3 · Visibility

The HUD, cab and map share a meteorological range in metres. Red map samples are below 10 m, gold below 100 m and teal at or above 100 m. The scene has a shorter draw distance than the reported clear-air range. Convert 1.8 m per scene unit and allow for the camera boom and dashboard. Wind-driven snow uses sustained storm wind for visibility and instantaneous gusts for particle movement. Severe cores pulse with climate time. The windshield streaks stay still under reduced motion.

Keep instruments readable as the world disappears. Target 300–600 m in light rain, 40–100 m in heavy rain, 10–40 m in dense fog and 2–10 m in a blizzard. Let intense cores drop to 1–5 m for 5–20 seconds with brief openings. Dark rain sheets and windshield streaks catch headlights. Blowing snow erases contrast and lifts from the ground. Fog diffuses lights in still air.

### Stage 4 · Severe weather

**Development controls.** Develop seeds a 120-second cell 210 m ahead of the selected world position. A pin is converted to world coordinates once. The cell starts at age zero and mixes with the surrounding upper winds. The presets introduce local air masses, moisture, wind, charge, shear and precipitation potential. They can temporarily produce out-of-season weather without changing the clock. Existing cells keep evolving. Repeated seeds can interact. Saves preserve these cells and the last strike.

**Simulation.** Evaluate rotation at age 12 using shear, moisture, charge and buoyancy. A vortex follows its parent cell and contributes a tangential wind field, pressure deficit and visibility loss. Render the nearest funnel and debris, with a wind roar inside 500 m. The severe map displays electrical charge in violet, rotating cells in gold and the latest strike in white for 30 climate seconds.

Sample precipitation at the vortex so a driver outside the rain can see curtains around the funnel. At touchdown, a soft shadow anchors a skirt of dust on dry ground. Rain suppresses dust and shifts its color toward spray. Regional snow cover turns the plume pale and reduces visible debris. Stronger shear lifts more fragments higher in two spirals. Solid fragments disappear in ground fog before the suspended plume. Reduced motion freezes the curtains and plume and hides fragments.

Resolve the nearest active charged cell within 1.2 km on climate ticks, with at least nine climate seconds between strikes. A ground leader within 72 m can attach to greenhouse framing, a roof mast or an exposed solar section. Record the component and world coordinates. Direct mast and panel strikes trip the corresponding feed. The frame is grounded. Thunder travels at 343 m/s. At accelerated time throttle sound and flashes independently from the recorded discharge. Reduced motion hides bolts, flashes, funnel rotation and debris.

Spring and summer favor charged storms, hail and rare rotating cells. Track lightning origin, endpoint, time, intensity and exposed component hit. Include cloud flashes, ground strikes, vehicle strikes and distance-delayed thunder. Keep real-time flash limits and reduced-motion suppression even at 8×.

Strong shear and instability can produce a lowering, funnel, touchdown, mature vortex and dissipation over 45–150 seconds. The parent storm steers its path. Local pressure, rotating wind, debris, roar and visibility give warning. Start with one close encounter every one to three years and more distant sightings.

### Exposure and wind

Shelter the main hull, interior stairs, greenhouse, cab, Engineering room and motor bay from atmospheric fog and wind. Use the same room boundaries for movement and rendering, with a small rendering margin for wall thickness. Exclude the open service aisle between bays. Keep the exterior visible through glass subject to fog. Overhead cameras allow extra clearance around stair flights. The funnel takes the scene lighting and fog, with softer distance falloff to retain a silhouette against the sky.

Use the world wind vector including gusts for exposed movement. Above 45 km/h progressively increase the effect until 100 km/h. At that point a direct headwind leaves 6% of normal stride and a tailwind adds 2.3 cells per second. Idle drift respects collision and costs no stamina. On exposed flights, constrain wind to the climb axis and allow a stationary grip. Wind cannot initiate a climb.

### Stage 5 · Persistent snow

Each climate second, update 20 greenhouse panes, eight sliding solar sections, the exterior deck and stair zones and one regional ground deposit. Roads and terrain share that deposit as the vehicle travels. Store temperature, depth and load (kg/m²) for each surface. Existing saves start bare. Seeking to a season preserves the current pack so the developer can test thaw without replaying a winter.

For pacing, each climate second deposits 1/120 of the hourly water equivalent in snow and a quarter of that in sleet before accounting for temperature, slope and shelter. Stacked solar sections shelter the panels beneath them. Extended wings shelter the side catwalks. Compaction reduces depth while preserving load. Strong crosswinds move loose snow onto leeward glass and blow some off the vehicle. Sun, warmth and rain drive melt.

Coverage builds from scattered patches to opaque glass. Stored depth and load continue to grow beyond the visual limits. Walkways and ground show up to 1.2 m of snow. Glass and solar meshes show up to 60 cm. Display peak glass and solar loads and allow individual inspection in the weather console. Damage, vehicle traction and water collection remain separate work.

The player keeps full speed through 5 cm of settled snow. Walking, running and wind drift slow linearly toward 10% speed just below 1 m. At 1 m the surface becomes impassable until settling or melting brings it below the threshold. Test both the current zone and the destination so a player cannot enter a buried walkway from a clear room. On stairs, allow retreat toward an open landing. The covered service aisle stays clear. On the vehicle, sample the local height map for each exposed walkway, tread and landing. Undisturbed terrain shares the regional depth. Player and zombie movement compresses local heights, while cars and barriers collect banks. The ground mesh and road footing read the same height samples. Each affected cell has 8 × 8 samples near the player’s route, 4 × 4 around the truck and 2 × 2 farther away. Flat cells merge into strips as new snowfall buries tracks. The rolling map spans 144 × 224 cells, shifts in eight-cell increments and discards tracks outside its bounds. Saves retain regional depth and load. Local terrain relief is transient.

**Shoveling.** When snow of 1 m or more is the only thing blocking a step, remember that cell and offer “Hold E · Shovel snow”. The offer outlasts the direction key and ends when the player walks off. Digging removes 60 cm per second from every column in the cell, or from every tread of a flight, and stops at 25 cm. Thrown snow leaves the vehicle. Mass leaves with depth, so density and saves stay consistent. Normal slope balancing lets neighboring banks slump into the gap. Digging ignores movement and wind and takes priority over other E actions. The road stores pit depth separately from footprints at 8 × 8 per cell, anchored to the landscape. Pits refill only when the surrounding pack melts to their floor and fresh snow falls. Like other road relief, they are transient.

### Stage 5A · Physical snow on the roof gangway

**Design.** Give each exposed floor cell a height map storing depth and mass per unit area. Density follows from those two quantities. Bake edge connections when constructing or editing the vehicle. A solid wall retains snow, connected cells exchange it and a free edge sheds it to a receiving surface below. Later, let door state change connections, rail geometry restrict outflow and stairs route snow downhill. Use the same surface for movement and rendering. Keep exposed glass and solar panels coarser than walkways. Group connected cells in shared meshes. Eventually let settled cells sleep until weather, a neighbour or a moving body disturbs them.

**Roof prototype.** Flatten the 15 connected 12 × 12 maps into one strip of 2,160 columns. Each covers 13.5 × 15 cm on the 1.62 × 27 m walkway. The two short ends retain snow. Both long edges drain onto the matching greenhouse panes in proportion to physical area. No airborne particles are required for mass transfer. Temperature controls the stable slope. Powder forms a low ridge between open edges and warmer snow can support steeper banks. A narrow exposed gangway may shed snow before it reaches the one-metre walking limit.

**Traversal.** Interpolate depth at the player’s position. Moving compresses snow and pushes some into banks beside a 68 cm wide path. Scale disturbance by distance travelled. Standing still leaves the pack alone. A path crosses tile boundaries continuously, makes later trips easier and fills during further snowfall or bank collapse. Keep tracks in saves. Expand older uniform deposits on first disturbance.

**Cost.** At 1× run one settling pass per climate second, alternating direction. Skip empty dry roofs. Apply contact only in a small neighbourhood and rebuild the shared mesh only after changes. Each snow update sweeps the full snowy strip. Keep accelerated weather in the performance checks as coverage expands. Check snow physics and mesh preparation separately with `gamePerf()` and verify GPU cost on physical mobile hardware.

### Stage 5B · Walkways and stairs

Extend the roof model to the patio, both catwalks, both wheel decks, rear gangway and exterior stairs. Keep the underbody service aisle dry under the hull. Use 8 × 8 columns per added floor tile (22.5 cm pitch) and eight across each stair tread. The roof retains its 12 × 12 resolution. Together the walkable height maps contain 10,720 columns, including the doorway drifts.

Bake neighbouring edges once. Floor tiles within a zone exchange snow and share rendered seams. Hull walls retain snow and open rail edges shed excess out of the vehicle simulation. Each front, wheel and rear flight uses the same endpoints as movement. Snow above the retention depth of a tread slides to the next lower step and then onto the landing, accounting for the different sample areas. The front lower flight and road landing move with the retracting stair assembly. Overlapping rear platforms remain distinct by elevation.

Walking compresses the path and shifts snow toward its sides. Check local resistance on the flight and prevent crossing a buried step. Keep a route back toward a clear landing. Store all tracks in saves. Older saves retain their existing surface amounts and start new stair deposits bare. Batch visible meshes by cutaway and stair transform. Reuse unchanged snow meshes. At 8× game speed, keep all eight climate samples per real second at the default climate rate. Apply snow twice, once after each group of four samples. Sum fresh mass, volume and melt from the actual timestamps, update surface temperatures in order and compound settling and wind loss. Run one redistribution pass per group. The same grouping reduces eight snow passes to two per fixed step at the developer console’s 60× climate rate. Movement and contact stay at 60 Hz. Local banks and runoff can differ slightly from normal speed. Flush partial groups on return to 1×, climate pause or time scrubbing. Apply pending samples to the saved copy when saving mid-group.

### Stage 5C · Doorway drifts

Move actual mass and volume through ten exterior openings. Snow enters only across the exposed portions of sliding doors. Snow can reach the first 1.8 m of sheltered floor at each entrance. Give each portal three sheltered floor cells. Snow crosses the central tile and spreads laterally into both neighbors. Taper the toes of the bank to the floor. Taper snow to the support at exposed edges of flat walkways and landings, including both ends of the wheel gangways and the front stair platforms. Keep shared edges continuous across adjacent tiles and thresholds. Leave the rest of the interior clear.

The receiving floor gets no direct snowfall or wind scour. Track the snow that crosses the threshold even after the door shuts. Apply normal walking resistance, compression and displacement there. Use an assumed sheltered temperature of 8 °C for gradual thaw until a room heat model is available. Keep the new drifts in saves and initialize these sheltered cells dry for older journeys.

### Stage 5D · Glass and solar snow

Track depth and mass on a 12 × 4 grid per sloping pane and a 6 × 20 grid per solar section. These add 1,920 columns for 12,576 total. The gangway feeds the uphill edges of the glass. Snow above the local holding depth releases in strips and moves one column downhill per snow update. Warm panes shed thinner layers. When snow leaves an eave, transfer its mass and volume to the inboard panel below using the ratio of the two column areas. Snow beyond the panel ends leaves the vehicle.

Retracting frames scrape the three lower sections on each side. Each covered strip pushes its snow into the next exposed strip until the bank falls off the tip. The two top sections stay exposed.

Each section contributes one eighth of available solar power, scaled by the area clear of both the stack and the snow. Scraped snow lies on the strip still in the open, so it takes its whole share from the lit cells. Estimate coverage per height column with a smooth ramp from clear at zero depth through half coverage at 2 cm to opaque at 4 cm. Average across each panel so piling snow into a narrow bank restores output on the rest of the panel. A complete cycle after full burial can restore 75% of current clear-panel output if the two upper sections remain buried and no fresh snow falls. Save the individual maps and expand legacy uniform loads when first disturbed. Render changing heights from one shared texture. Up to 96 falling clumps illustrate releases in one additional draw call. Reduced motion hides the clumps.

The weather console queues 20 climate seconds of region-wide snowfall per press. Each second delivers 1 kg/m² at 100 kg/m³ before shelter and losses. Use the falling snow visuals, melt, compaction and transport. Retain ambient visibility and temperature so clear-weather tests remain visible. The storm population keeps evolving. Save the remaining ticks, and use the usual four-second groups at 8×.

### Stage 6 · Physical weather station and forecasts

Provide separate electronics and power control boards on the radar, weather sensor and aft radio masts facing the gangway. Mount a rotating radar on the top gangway clear of walkways and solar travel. Give the scanner, mast anemometer and vane, sheltered temperature and humidity probe, barometer, receiver and cab display separate component identities and mount positions. Route observations through these devices so a future failed scanner can remove radar returns while local readings remain available.

Feed a small range-ring screen at the cab weather station with precipitation echoes from successive sweeps. Show the vehicle at center, road forward up, range and last sweep age. The developer pressure map is a diagnostic. Radar measures precipitation and can miss dry hazards. Use local history for pressure trends and successive scans for uncertain arrival windows. Distinguish stale or missing observations from clear skies. Keep the driver summary short and leave detailed trends and warnings at the station.

### Stage 6C · Forecasts and advance warnings

After each five-second sweep, group neighbouring precipitation returns across the forward seam. Track their intensity-weighted centres in world coordinates. Project the measured area and motion against the vehicle's course for up to 90 simulation seconds. The cab station reports a wider arrival window on early scans, approximate crossing duration and the recent pressure change. Weak, newly formed or changing echoes may lack reliable timing. Changing speed, storm growth and dissipating cells can invalidate a prediction.

Use local wind, pressure, thermal and shear readings alongside recent precipitation to watch for tornadoes, lightning, blizzards and dangerous wind. Watches can be wrong. Prioritize radar-detected rotation and vehicle strikes on the HUD, then risks, then incoming weather. Discard old tracks when replacing the weather population.


### Stage 6D · Instrument reliability

The developer console independently switches the radar scanner, anemometer, vane, temperature and humidity sensors, barometer, receiver, display and radio mast. Faults last for the session and leave the environment simulation and developer readings intact. Speed and direction can fail independently. Trend graphs retain a minute of history with gaps and stale ages. Forecasts drop estimates that lack the necessary observations.

A scanner outage drops tracks and leaves local sensing intact. Recovery requires new sweeps. The taller radio mast shadows a 10° sector aft even when unpowered. Weak echoes are harder to detect at distance and distant arrival windows widen. Receiver failure clears the observation history. A display outage leaves the receiver and driver alerts running. The radio mast has its own failure state.


### Doppler radar

A passive lightning pickup on the radio mast feeds both radar modes independently of the sweep. Yellow bolts mark ground and vehicle contacts for 15 simulation seconds. The game uses simulated contact positions as an idealized location estimate. Cloud flashes stay off the map. A radio outage stops new detections and receiver loss erases the history.

Both radar modes use the same five-second sweep. Sample 50 m gates inside 1.5 km and 250 m gates beyond, preserving the 250 m forecast grid. Wrap a curved band of precipitation around rotating updrafts in the weather field. Measure the ground-relative radial component of wind only where precipitation returns exist. Green is inbound, red outbound. Range selection affects the view only.

Local conditions can trigger a watch. A tornado warning requires opposing radial velocities on consecutive wet bearings at the same range, at most 300 m apart. The gold ring follows the last measured location as the vehicle moves. Lose the warning after six simulation seconds without another qualifying scan or immediately on scanner or receiver failure. Detection indicates rotation, with no direct knowledge of the funnel stage or touchdown.

Radar-confirmed rotation also triggers a vehicle-wide siren and a red cab light. The light pulses once per real second or stays steady with reduced motion. Acknowledging a warning from the radar or driver controls clears both the siren and light. Radar tracking continues. Both alerts rearm when rotation clears.

## Planned vehicle systems · Stages 7 and 8

**In progress.** These stages follow the weather station and Doppler radar. Use forecasts to give the player time to protect equipment, budget power and decide when it is safe to go outside. Defer surface water, ice and traction simulation. The stages below give the development order.

### Electrical controls and equipment origins

The Cockpit occupies level 01. Engineering sits below the cab behind the grille. Keep electrical distribution, isolation and diagnostics in Engineering. The driver operates equipment from the cab, including the retrofit solar deployment switch. A cab command cannot override a disconnected feed.

| Engineering rack | Systems |
| --- | --- |
| Port · Factory | Battery management, traction motors, dashboard, navigation and autopilot, retractable front steps |
| Starboard · Survivor retrofit | Solar charging and wing drives, radar, weather sensors, receiver and display, radio, Habitat and Greenhouse systems |

The main bus uses a provisional 500 kWh bank and 80 kW peak solar output. Saves retain percentage charge. Ten simulation seconds represent an hour. Acceleration adds to rolling and aerodynamic demand. Healthy radar, weather instruments, radio and cameras draw 1.5, 0.25, 0.25 and 0.04 kW respectively. Unloaded wing motion draws 2 kW. A low reserve disconnects auxiliary instruments below 0.5 kWh until the bank recovers to 2 kWh. Traction, charging, individual photovoltaic sections, radar, weather instruments, radio and the camera system have saved switches. Habitat and Greenhouse loads will come with the thermal simulation. A section disconnect removes its share of generation without disabling the wing drive.

### Stage 7A · Component foundation

Give each serviceable part a stable identity, physical location, parent assembly and connections to power, controls and moving parts. Persist its identity, installation, operating state and eventual faults across saves. Layout changes should move a component with its history intact. The object the player inspects, the circuit diagram and the simulation must all refer to the same part.

Start with a solar assembly. Its photovoltaic sections, frame, hinge, actuator, electrical connection and control board can fail independently. A disconnected section can leave the actuator working. A jammed hinge can leave healthy cells exposed to hail. Apply the same approach to the roof instruments and their electronics boxes. Reuse these identities for maintenance, inventory, customization and combat.

### Stage 7B · Electrical foundation

Connect solar arrays, a battery bank and a future backup generator to a main bus. Track stored energy in kWh and power in kW. Surplus generation charges the bank up to capacity. A deficit draws down the bank. Track the power each device requests and what its circuit can actually deliver.

| Branch | What drives demand |
| --- | --- |
| Propulsion | Motor speed and acceleration |
| Life support | Heating and cooling demand, room lighting and scheduled greenhouse lights |
| Auxiliary | Radar scanning, radio reception and transmission, moving solar actuators, weapons and other active equipment |

### Stage 7C · Engineering controls

The aft wall carries a factory switchboard and a salvaged retrofit bank. Read and operate their handles in first person or use the detailed cabinet. The factory controller records peak load and differentiates main overload F01 from downstream supply loss F02. Retrofit labels identify the affected circuit and broad fault class. Lightning opens the struck section or mast circuit independently of visual flash limits. The roof PTZ, all camera feeds and both monitors share one camera breaker.

Prototype ratings use 55 kW of delivered load on the main bus and 6 kW for the shared wing motors. A moving wing adds 4 kW at 20 kg/m² of snow on the heavier wing or a 100 km/h gust at full extension. Wind pressure scales with speed squared and exposed area. Check the branch before the main. A normal full acceleration peaks near 50 kW of traction, leaving room for 2 kW of instruments and 2 kW of unloaded wing movement. A heavily loaded motor can exceed the remaining margin. Main trips cancel drive. Manual isolation and breaker latches persist separately. The hand crank winds the wings in past a tripped motor breaker at a fifth of motor speed, whatever the charge, so a buried truck can still scrape its panels and drive. It never pushes them out. Isolation holds them in place.

Choose the first auxiliary branch to disconnect below 5 kWh and restore it at 7 kWh. The deeper reserve disconnects the remaining auxiliary loads below 0.5 kWh and restores them at 2 kWh. The following thermal tradeoffs depend on later stages.

Place a breaker cabinet in Engineering. Show live generation, demand by circuit, battery charge or discharge rate, estimated runtime at current draw and fault indicators. Let the player isolate branches, reset breakers and choose which loads shed first when power runs short. Distinguish deliberate isolation, automatic shedding and fault trips so the player can diagnose a dark console.

During a long winter storm, the player may have enough energy to heat the greenhouse or drive out of the storm. Show how much runtime each choice buys and what information they lose by switching off the radar.

### Stage 7D · Room temperatures

Treat each room as a thermal zone. Track temperature, effective thermal mass, insulation, exposed area, glazing, neighboring rooms and internal heat sources. Use the weather simulation for outside air temperature and sunlight. Retain room temperatures between updates and across saves.

Exchange heat through walls and windows, between rooms and through open doors, stairwells and breaches. Heat leaving one room for another enters the receiving room. Add solar gain, machinery waste heat and delivered heating or cooling. Thermal mass determines how quickly the room responds. Opening a door changes the rate of heat transfer immediately, while the temperature changes gradually.

| Zone | Dominant influences |
| --- | --- |
| Cab | Windshield solar gain and heat loss through windows |
| Engineering | Waste heat from running machinery |
| Habitat | Good insulation and high comfort priority |
| Greenhouse | Strong daytime solar gain and rapid heat loss through glass at night |
| Storage | Minimal conditioning and exchange with adjacent rooms |

**First playable version.** The forward cab and the main Cockpit deck behind it (Storage) have separate air temperatures. Engineering, Habitat and Greenhouse each have their own zone. Edited windows and stair connections change heat flow. Track passive heating and cooling before adding powered equipment. Cold seals gather frost around the edges of the glass, leaving the middle clear. Sunlight and warmer air gradually clear it. Below 7°C the player exhales small clouds of condensation. Show the local temperature while walking and all five readings in Engineering.

### Stage 7E · Heating, ventilation and air conditioning

Engineering houses a survivor-installed 10 kW heat pump and a 6 kW backup resistance bank on the HVAC breaker. Outdoor temperature affects exchanger efficiency. Open vents share capacity in proportion to demand. Backup heat covers unmet heating demand. The plant pauses during hard acceleration above 35 kW of drive demand and drops out on reserve or when isolated. At cruise it counts toward the main breaker like other loads.

Aim at a wall thermostat and press E or tap the prompt. Look along the forward wall on the port side, or the rear bulkhead in the Cab. The screen shows room temperature, target, mode, thermal output and electrical draw. Choose Auto, Heat, Cool or Off, adjust the target from 5 to 30°C or shut the vent. Engineering's electrical console provides the same controls for all five zones.

The Cab starts at 18°C and Habitat at 21°C in Auto. Storage, Engineering and the glass-heavy Greenhouse start Off. In winter, compare the cost of keeping crops warm with the energy needed to reach the next stop. Future work includes motor or generator waste heat recovery and damage to the ductwork.

## Life aboard · Stages 7F–7K

Give the crew time to enjoy their home between storms. Keep routine needs manageable during a four-minute day. Build lighting first, then gardening to supply the kitchen, followed by cooking, sleep, furnishings and water.

### Stage 7F · Interior lighting and atmosphere

The Habitat ceiling lights start on. Operate the entry or counter switch in first person with E or a tap. A second counter switch controls the work lights. Each bunk has a reading lamp. Lit Habitat windows show a warmer tint outside.

The factory CAB selector cycles Off, White (24 W) and Red (6 W). Red dims the instruments independently of the headlights. The survivor LAMPS breaker supplies the ceiling (120 W), kitchen (40 W) and reading lamps (5 W each). Trips and reserve cut power without changing switch positions. Independent emergency markers remain visible on stair treads.

The heater fan fades with room output. Rain has a brighter sound on glass, closed doors muffle storms and loose fittings rattle in motion.

### Stage 7G · Cooking, food and hot drinks

Use the existing pantry and automatic crew meals. At the galley, brew coffee, heat soup, bake bread or cook a harvest. Show steam, play the kettle whistle and let the player carry a mug to a window seat. A hot meal grants a temporary comfort benefit. Basic meals continue while the player drives or repairs equipment. Display ingredients, water and appliance power before starting a recipe.

### Stage 7H · Sleeping and daily routines

Let the player claim a bunk, set a wake time and sleep while parked or on autopilot. Preview expected charge at wake-up using current draw. Advance the same weather, travel, energy and growing systems during sleep. Interrupt time acceleration for serious weather, a stopped truck or an intruder. Wake to daylight, rain or the radio and summarize what changed overnight.

**Built so far.** Four crew claim beds, sleep in shifts and choose their own work and leisure. `src/crew.ts` holds needs, personality and coordination. It shares the floor graph, movement, rest scoring, weather and experience journals with the pets. The player can sleep in any free bed, which becomes the one they wake in after losing a struggle (`src/beds.ts`, `Voyage.bunk`). `src/passing.ts` films what happens in between. Wake times and passing the night asleep remain to be built.

`src/lockdown.ts` runs the crew's own lockdown: the alarm, which doors they hold and who may go outside. Boarders choose the nearest reachable person or animal. `src/hunt.ts` runs grabs on pets and birds, which unlike crew can be killed and eaten. `src/holds.ts` runs each grab on a crew member, including the Skitter's pounce. `src/snatch.ts` does the same for eagles, which carry people and animals away instead of biting. Those taken return after a minute. Rescuing them from the nest could come later. Injuries heal in bunks and never kill. Medical care can speed up recovery once there is a system for it.

`src/crewLines.ts` holds every line the crew can say, the recording it belongs to and what must be true first. `src/voices.ts` picks the speaker and the line. Danger interrupts small talk, a memory is raised once, and a line about a pet needs that pet alive. A new line needs an MP3 with the same name in `public/voices`. Mara, Imogen, Dez and Theo's shouts are recorded with Chatterbox. Theo's quiet lines use the Piper VCTK voice p274. A job's `cue` names what someone may say about it.

`src/conversation.ts` plans longer talks. Each person keeps `facts`: what they know and when it happened. A talk opens with a visit to anyone hurt or shaken, then up to two pieces of news. Otherwise it rotates through their day, a story, a quick exchange and health. The listener learns only when the talk finishes. To add news, record a fact where it happens and give `news` its lines and effect.

A heedless rescue is attachment beating discipline. `heedless` in `src/crew.ts` weighs affection, a soft spot for animals and the victim's health against diligence, fear, injury and the number of raiders. It names nobody, so the traits decide who breaks. A job marked `heedless` ignores the lockdown and leaves each locked door `ajar`. `src/breach.ts` follows what comes in, then lets the witnesses judge it. Lines matched by `captionOnly` have no recording yet.

Ship systems offer jobs in `src/crewJobs.ts`. A job names a place, an urgency, a skill and the work done there. Critical jobs go to the best available person. To add gardening or repair, add the skill to `skills`, give each crew member a starting value, default it in older saves and offer jobs from the new system.

### Stage 7I · Greenhouse gardening

Plant vegetables, herbs, berries and flowers in individual beds. Show seedlings, mature plants and harvests over multiple days. Give sunlight, temperature and water visible effects. Cold slows growth before it damages a crop, giving the player time to intervene. Add timers for grow lights, optional irrigation and the ability to move potted flowers into Habitat. Start with a hand-watered bed and a harvest that reaches the pantry.

### Stage 7J · Furniture and personal belongings

Extend the layout editor with reading chairs, rugs, curtains, shelves, framed photos and small keepsakes. Let the player sit beside a window and watch the road pass. Retain placed objects across saves and protect doors, stair landings and service access. Make a bunk or reading corner recognizable as someone's own through the objects they choose.

### Stage 7K · Water collection and plumbing

Collect rain and snowmelt from the roof. Route runoff through a filter to a tank with a visible level gauge. Supply the galley, washbasin and greenhouse from a powered pump. Let the crew reserve drinking water before automatic irrigation runs. Provide a manual draw point during outages. Show estimated days remaining and make cleaning the filter an occasional task.

## Vehicle damage and repair · Stage 8

### Stage 8A · Component damage

Track material, exposure, accumulated wear, specific faults and repair requirements per component. Keep condition separate from function. A radar drive can slow down, a scanner can miss sectors and a control board can lose communication. Route these failures through the existing instrument reliability and warning behavior.

Distinguish impact, electrical, structural, thermal, mechanical and corrosion damage. Introduce causes incrementally. Expose measured stresses, affected parts and fault causes in the developer console to tune thresholds before applying permanent consequences.

### Stage 8B · Environmental loads

| Hazard | How exposure becomes damage |
| --- | --- |
| Wind | Use wind relative to vehicle motion, orientation and exposed area. Doubling relative wind speed quadruples pressure. Stowing panels reduces the load on mounts. |
| Snow | Derive local weight from depth, density and supported area. A concentrated drift can overload one pane while its neighbors hold. |
| Hail | Apply impacts to exposed glazing and panel sections. Preserve the warning window and partial retraction protection in [Solar exposure and failure](#solar-exposure-and-failure). |
| Lightning | Start at the physical strike attachment. Resolve local electronics damage, grounding and surge protection before tracing any remaining surge along connected circuits. |
| Tornado | Combine local wind loads, debris impacts and associated storm hazards. Distance to the funnel alone causes no damage. |

### Stage 8C · Inspection and maintenance

Follow the [inspection and repair](#inspection-and-repair) loop. Detect a symptom, diagnose the circuit, isolate hazardous equipment, reach the part, repair it and verify operation after restoring power. Identify required tools and spares. Some tasks can be done inside, while roof work may have to wait for a lull. A temporary window patch, manual crank or electrical bypass can restore limited function until a permanent repair is possible.

### Stage 8D · Cascading failures

Let failures propagate through actual connections. A mast strike might destroy its board while surge protection saves the bus. A shorted panel might trip a shared breaker. Show the initiating fault and downstream loss of service separately so players can trace the cause.

**Example winter storm.** The radar gives enough warning to retract the arrays. Snow drifts onto one greenhouse pane until it breaks. Cold air enters and the thermostat requests more heat. Engineering shows battery runtime falling. The player can isolate greenhouse heating to preserve Habitat, but the crops will cool while they wait for safe roof access. Clearing the drift and patching the breach should reduce heat loss and bring demand back down. Each consequence follows from the simulation, so an earlier intervention can change the outcome.

**Performance.** Update power balances, room temperatures and gradual wear at low simulation frequencies using elapsed simulation time. Handle breaker trips, isolation and failures immediately. Check the existing performance budgets at normal and accelerated time, including a storm with active snow physics.
