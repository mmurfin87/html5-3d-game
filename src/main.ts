import { drive, dragFrom, rest, tapSlop, thumbstick, touchLayout, withoutKey } from "./touch.ts";
import {horizontalScale} from "./worldScale.ts";
import {WalkControls} from "./walkControls.ts";
import {perform,type Command} from "./commands.ts";
import {atSwitchboard} from "./panels.ts";
import {feet,eyes as eyePoint} from "./stance.ts";
import {sofaSeat} from "./seats.ts";
import {driveUrl} from "./driveUrl.ts";
import {region,atlas} from "./region.ts";
import {roofCamera,tornadoTarget} from "./roofCamera.ts";
import {security} from "./security.ts";
import {loadLandscape} from "./relief.ts";
import { formatSpeed, formatTemp, roadSpeed } from "./units.ts";
import {pickedAnimal,type AnimalTarget} from "./petting.ts";
import {nearbySofa,sofaOf} from "./lounge.ts";
import { habitatLights } from "./lighting.ts";
import { birds } from "./birds.ts";
import { climatePlant } from "./thermostats.ts";
import {coop} from "./coop.ts";
import { companions } from "./companions.ts";
import { shipmates } from "./shipmates.ts";
import { advanceRooms, envelope, roomAt } from "./thermal.ts";
import { breath, windowIce } from "./cold.ts";
import { switchboard } from "./switchboard.ts";
import {Obstacles} from "./obstacles.ts";
import {extent} from "./extent.ts";
import {definitionOf} from "./definitions.ts";
import {highwayTileLength} from "./exterior.ts";
import { faces } from "./doors.ts";
import { Vehicle } from "./vehicle.ts";
import { World } from "./world.ts";
import {requestDestination,restoreDestination,laneCenter,driveStep,routeSpeed,clearRoute,roadFrame,roadMotion,alignedRoad,pavementLift} from "./route.ts";
import { captor, stepStruggles } from "./struggle.ts";
import { grabView } from "./grabView.ts";
import { beattyDrive } from "./beattyDrive.ts";
import { combat } from "./combat.ts";
import { cabinet } from "./cabinet.ts";
import { supply } from "./electrical.ts";
import {Navigator} from "./navigator.ts";
import { mixer, installAudio } from "./audio.ts";
import {radioReceiver} from "./radio.ts";
import { tireRadius } from "./tires.ts";
import {GroundTracks} from "./groundTracks.ts";
import { horde } from "./horde.ts";
import {weatherStation} from "./weatherStation.ts";
import {spillDoors} from "./walkSnow.ts";
import { FrameStats, ticksDue, tickSeconds } from "./performance.ts";
import { wingLoad, sectionCover, solarCover, roofIndex, leaveTracks, footing, shovel, snowLimit, snowPace, snowReport } from "./snow.ts";
import { snowCover } from "./snowCover.ts";
import { shelterFog } from "./shelterFog.ts";
import { reading } from "./atmosphere.ts";
import { weatherLab } from "./weatherLab.ts";
import { enemyLab } from "./enemyLab.ts";
import { readEnemySettings } from "./enemySettings.ts";
import { mounts } from "./mounts.ts";
import {menu} from "./menu.ts";
import {LocalStore,capture} from "./saves.ts";
import {buildView, disposeDeck} from "./buildView.ts";
import {vanLocal} from "./vanSpace.ts";
import {camper,vanOffset} from "./camper.ts";
import {cargoHeight,pin} from "./trailer.ts";
import {semiTruck} from "./semi.ts";
import {move,isSemi,semiLayout,camperVan,homeship,Structure,isVan,factoryBody,levelCount,type Layout} from "./ship.ts";
import {Weather} from "./weather.ts";
import {storm, windshield} from "./storm.ts";
import { cabControls } from "./cabControls.ts";
import { Journey } from "./power.ts";
import { solar } from "./solar.ts";
import { gangwayPitch } from "./solarGeometry.ts";
import { highway,type CarSurface,type CarFootprint } from "./highway.ts";
import { Flares } from "./flares.ts";
import { atmosphere, daylightFactor } from "./sky.ts";
import * as T from "three";
import {
  destinations, rearPassages, frontPassages,
  roofDeck,
  customPassages,
  decks,
  Walker,
  passage,
  stairsFor,

} from "./ship.ts";
import {
  Parts,
  cab,
  fittings,
  deck,
  rearGangway,
  elevation,
  person,
  eyeScale,
  chassis,
  finishDeck,
  roof,
  wheelGangs,
  radioBeacon,
} from "./model.ts";

const canvas = document.querySelector("canvas")!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(44, 1, 0.06, 260);
// Include any security camera passes in the frame reported by gamePerf.
renderer.info.autoReset=false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.BasicShadowMap;
const cars:CarSurface[]=[], footprints:CarFootprint[]=[];
const beatty = region!=="highway";
const toRoad=new T.Matrix4(), roadPoint=new T.Vector3();
const travelScale=beatty ? horizontalScale : 1;
const regionSelect=document.querySelector<HTMLSelectElement>("#region")!;
regionSelect.value=region;
document.getElementById("startRegion")!.onclick=()=>{
  if(!confirm("Start a new drive here? Unsaved changes will be lost.")) return;
  location.assign(driveUrl(location.href,regionSelect.value).href);
};
const obstacles=new Obstacles(beatty ? 0 : highwayTileLength);
const land=region!=="highway" ? await loadLandscape(region).catch(error=>{
  console.warn("Using flat map fallback",error);
  return undefined;
}) : undefined;
if(land) {
  camera.far=7600*horizontalScale;
  camera.updateProjectionMatrix();
}
const flares = new Flares();
const sky = atmosphere(scene,!!land,flares),
  mappedRoad = beatty ? beattyDrive(scene,obstacles,land) : undefined,
  road = mappedRoad ?? highway(scene,cars,footprints,obstacles);
const tracks=new GroundTracks(footprints);
const deposits=snowCover(scene,tracks,cars,land);
// The layout of the vehicle on screen, shared by everything aboard it.
const structure = new Structure(homeship());
const craft = new Vehicle(structure);
const world = new World();
const journey = new Journey(structure, world.clock);
const departure=atlas?.starts.northbound;
if(departure){
  journey.street=departure.street;
  journey.distance=departure.distance;
}
// Fresh journeys are already underway. Loading replaces all of these settings.
journey.stepsRequestedUp = true;
journey.stairLift = 1;
journey.requested = false;
journey.extension = 0;
journey.autopilot = true;
journey.speed = journey.cruise;
const weather=new Weather(), precipitation=storm(scene);
let seatBlend=0, frameSeconds=0;

const arrays = solar();
const truck = chassis(structure.plan);
const boards = switchboard(journey);
truck.service.add(boards.root);
const { body, wheels, stairs, shell } = truck;
const levels = decks.map((_, i) => deck(i, structure.plan));
const { actor, limbs, spade } = person();
const canopy = roof(),
  details = fittings();
const vehicle = new T.Group();
const van = camper();
const semi=semiTruck();
vehicle.add(van.root,semi.root);
const climate=climatePlant(journey,send);
journey.lights.ceiling=true;
const habitat=habitatLights(journey,structure,send);
// Keep the light count stable when the cutaway hides a deck. Three.js
// otherwise needs a different shader program for every lit material.
vehicle.add(habitat.root,habitat.task);
vehicle.add(climate.root);
const rear = rearGangway(structure.plan);
const gangs = wheelGangs();
const routes = new Navigator(journey,beatty);
const cockpit = cab(send,routes,beatty);
const station=weatherStation(levels[roofDeck],cockpit.barometer,cockpit.radarMap,weather,journey,send,craft.consoles);
const wetGlass = windshield(cockpit.root);
vehicle.add(
  rear.base, rear.top,
  cockpit.root,
  cockpit.walls.serviceDoor,
  cockpit.walls.greenhouseDoor,
  details,
  gangs,
  canopy,
  body,
  ...levels,
  actor,
  arrays.root,
);
vehicle.traverse((obj) => {
  if (obj instanceof T.Mesh && !obj.material.transparent) {
    obj.castShadow = true;
    obj.receiveShadow = true;
  }
});
const ice = windowIce();
const exhale = breath(scene);
const shelter = shelterFog(ice);
let hull = envelope(structure.plan);
shelter.install(vehicle);
scene.add(vehicle);
const lamps = new Parts();
const lenses = new Parts();
const headlights = new T.Group();
const scattering = {value:0};
const lamp=craft.consoles.siren;
const lampOn=new T.Color(0xff3526);
const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
const beacon=cockpit.beacon;
const redLight=new T.PointLight(0xff1008,0,2.25,1.5);
redLight.position.set(-2,1.22,-8.86);
vehicle.add(redLight);
const lampSwitch=document.querySelector<HTMLButtonElement>("#lampSwitch")!;
const radarClear=document.querySelector<HTMLButtonElement>("#radarClear")!;
lampSwitch.onclick=radarClear.onclick=()=>send({do:"silence"});
const dome = new T.PointLight(0xffd798, 2.8, 3.2, 1.65);
dome.position.set(-1.65,1.46,-8.36);
const diffuser = new T.Mesh(new T.BoxGeometry(.64,.035,.18),new T.MeshBasicMaterial({color:0xffedc8}));
diffuser.position.set(-1.65,1.57,-8.36);
scene.add(dome,diffuser);
const lampsGroup = new T.Group();
for (const s of [-1, 1]) {
  for (const i of [-1, 1])
    lenses.box(s * 3.61 + i * 0.3, -0.22, -10.01, 0.44, 0.25, 0.07, 0xfff4da);
  for (const z of [-5.36, 5.1]) {
    const ring = new T.Mesh(
      new T.TorusGeometry(1.07, 0.032, 6, 40),
      new T.MeshBasicMaterial({ color: 0x5ff4ff }),
    );
    ring.position.set(s * 5.21, -2.36, z);
    ring.rotation.y = Math.PI / 2;
    lampsGroup.add(ring);
  }
  for (let i = -1; i <= 1; i++)
    for (let j = -2; j <= 2; j++)
      lamps.box(
        s * 5.09,
        -1.35,
        i * 1.68 + j * 0.17,
        0.05,
        0.3,
        0.08,
        0x6beaff,
      );
  const beam = new T.SpotLight(0xffe9ba, 250, 33, 0.4, 0.68, 1.5);
  beam.position.set(s * 3.6, -0.18, -10.1);
  beam.target.position.set(s * 3.85, -4.5, -23);
  headlights.add(beam, beam.target);
}
lampsGroup.add(lamps.finish(new T.MeshBasicMaterial()));
headlights.add(lenses.finish(new T.MeshBasicMaterial()));
scene.add(lampsGroup, headlights);
// Soft halos and tapered headlight beams over the road.
const glowCanvas = document.createElement("canvas");
glowCanvas.width = glowCanvas.height = 64;
const ctx = glowCanvas.getContext("2d")!;
const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
gradient.addColorStop(0, "white");
gradient.addColorStop(0.24, "#ffffff66");
gradient.addColorStop(1, "#ffffff00");
ctx.fillStyle = gradient;
ctx.fillRect(0, 0, 64, 64);
const glowMap = new T.CanvasTexture(glowCanvas);
function halo(x: number, y: number, z: number, size: number, color: number, group=lampsGroup) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      color,
      map: glowMap,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  sprite.position.set(x, y, z);
  sprite.scale.set(size, size, 1);
  group.add(sprite);
}
for (const s of [-1, 1]) {
  halo(s * 3.61, -0.2, -10.16, 3.6, 0xffe0a5, headlights);
  for (const z of [-4, 0, 4]) {
    halo(s * 1.8, 5.47, z, 3, 0xff9241);
    halo(s * 4.75, 3.24, z, 1.6, 0xff9432);
  }
  const beam = new T.Mesh(
    new T.ConeGeometry(2.9, 16, 24, 1, true),
    new T.ShaderMaterial({
      transparent: true, uniforms: {scattering},
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader:
        "varying float v; void main(){v=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "uniform float scattering;varying float v;void main(){gl_FragColor=vec4(1.,.84,.54,(.14+.23*scattering)*v*v*smoothstep(0.,.1+.8*scattering,v));}",
    }),
  );
  beam.position.set(s * 3.61, -2.5, -17.68);
  beam.rotation.x = 1.28;
  headlights.add(beam);
}
const warm = [-4.6, 0, 4.6].map((z) => {
  const lamp = new T.PointLight(0xffad52, 0, 5.4, 1.45);
  lamp.position.set(0, elevation(1)+1.38, z);
  scene.add(lamp);
  return lamp;
});
// Embedded browsers can expose a smaller visible rectangle than the layout viewport.
const stage = document.querySelector("main")!;
const hud = document.getElementById("hud")!;
const controls = document.getElementById("controls")!;
function fitControls() {
  const scale = Math.min(1, hud.clientWidth / 320, hud.clientHeight / 280);
  if (!scale) return;
  controls.style.width = controls.style.height = 100 / scale + "%";
  controls.style.transform = "scale(" + scale + ")";
}
let viewportChanged = true;
canvas.addEventListener("webglcontextrestored", () => (viewportChanged = true));
function resize() {
  const v = window.visualViewport;
  const w = Math.floor(
    Math.min(
      innerWidth,
      document.documentElement.clientWidth,
      v?.width ?? Infinity,
    ),
  );
  const h = Math.floor(
    Math.min(
      innerHeight,
      document.documentElement.clientHeight,
      v?.height ?? Infinity,
    ),
  );
  if (w < 1 || h < 1) return;
  stage.style.transform =
    "translate(" +
    (v?.pageLeft ?? scrollX) +
    "px," +
    (v?.pageTop ?? scrollY) +
    "px)";
  stage.style.width = w + "px";
  stage.style.height = h + "px";
  fitControls();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, w < 600 ? 1.4 : 1.5));
  renderer.setSize(w, h, false);
  viewportChanged = true;
}
new ResizeObserver(fitControls).observe(hud);
resize();
for (const event of ["resize", "scroll"])
  window.visualViewport?.addEventListener(event, resize);
addEventListener("resize", resize);
addEventListener("pageshow", resize);
// Only a fresh journey gets a camera move. Saves keep their ordinary view mode.
const introHold = 2;
const introDuration = introHold + 8;
let introSeconds: number | null = reducedMotion.matches ? null : 0;
let overview = true,
  fast = false;
const el = (id: string) => document.getElementById(id)!;
const bridgeView=el("bridgeView");
let bridgeCamera=0;
bridgeView.onclick=()=>{
  introSeconds=null;
  bridgeCamera=(bridgeCamera+1)%3;
};
function toggleOverview(mouse: boolean) {
  standUp();
  introSeconds = null;
  overview = !overview;
  if (mouse && walkingLook()) captureMouse();
}
el("view").onclick = (e) => toggleOverview(e.pointerType === "mouse");
el("time").onclick = () => (fast = !fast);
const player = { x: -5, z: -8, deck: 0 };
const walker = new Walker(player, craft);
const me = world.join("Driver");
// Everything this player does aboard goes through here. Online, the commands
// will go to the server instead.
const hands=()=>({player:me,walker,arms:arsenal.arms,company:crew.company,journey,navigator:routes,yard:{aboard:[walker],rebuild:applyLayout}});
function send(command: Command) {
  attend();
  perform(hands(),command);
}
// A weapon stays lowered, and creatures hold off, while the player looks elsewhere.
function attend() {
  const to = document.querySelector("dialog[open]") ? "menu" : overview ? "overview" : "ship";
  if (to !== me.controls.attention) perform(hands(),{do:"attend",to});
}
const walkControls = new WalkControls();
const keys = new Set<string>();
const chickens=coop(vehicle,structure,title=>cctv.activity(title));
const dogs = companions(vehicle, walker, world, me, send, chickens.save, (title,i,j)=>cctv.activity(title,i,j));
let savedEnemies: string | null = null;
try { savedEnemies = localStorage.getItem("homeship-enemy-groups"); } catch {}
const enemySettings = readEnemySettings(savedEnemies);
const skyBirds = birds(scene,enemySettings.eagles);
const talons = document.getElementById("talons")!;
let scratched = 0;
const zombies = horde(scene,structure,undefined,source=>{
  dogs.pack.sound("Gunfire",1,source);
  chickens.gunshot(source);
},skyBirds.eagles,enemySettings,flares);
const { struggle } = me;
const bruise = document.getElementById("bruise")!;
let pummelled = 0;
zombies.viewer = me.id;
skyBirds.viewer = player;
const drawGrab = grabView(struggle, captureMouse, text => world.describe(text, me), send);
const guns = mounts(vehicle, levels, walker, me, send, canvas, keys, zombies);
const crew = shipmates(vehicle,walker,world,me,send,dogs.pack,chickens,guns,journey);
crew.company.onPet=(who,name)=>{if(who.name===me.id)dogs.heart(name);};
let firstPerson = false;
const walkingLook = () => !struggle.active && firstPerson && !overview && !guns.active;
function togglePerspective(mouse: boolean) {
  if (cabUI.seated || guns.active) return;
  if (reclining) {standUp();return;}
  introSeconds = null;
  firstPerson = overview || !firstPerson;
  overview = false;
  if (firstPerson) {
    cabUI.walk.yaw = actor.rotation.y;
    cabUI.walk.pitch = -0.19;
    if (mouse) captureMouse();
  } else {
    actor.rotation.y = cabUI.walk.yaw;
  }
}
el("perspective").onclick = (e) => togglePerspective(e.pointerType === "mouse");
const healthy = journey.healthy;
const panelSnow: number[] = [];
const infinitePower=document.querySelector<HTMLInputElement>("#infinitePower")!;
try { infinitePower.checked=localStorage.getItem("homeship-infinite-power")==="on"; } catch {}
journey.infinitePower=infinitePower.checked;
infinitePower.onchange=()=>{
  journey.infinitePower=infinitePower.checked;
  try { localStorage.setItem("homeship-infinite-power",infinitePower.checked?"on":"off"); } catch {}
};
const enemyMode = document.getElementById("enemies") as HTMLSelectElement;
try { enemyMode.value = localStorage.getItem("homeship-enemies") === "on" ? "on" : "off"; } catch {}
const lab = weatherLab(weather, craft.snow, journey,healthy);
const enemyPanel = enemyLab(enemySettings,{
  enabled: () => enemyMode.value === "on",
  count: zombies.count,
  spawn: zombies.spawnKind,
  spawnSkitter: zombies.spawnSkitter,
  changed() {
    applyEnemyMode();
    try { localStorage.setItem("homeship-enemy-groups",JSON.stringify(enemySettings)); } catch {}
  },
});
function applyEnemyMode() {
  const enabled = enemyMode.value === "on";
  if (struggle.attacker && (!enabled || !enemySettings[`${captor(struggle.attacker)}s`].enabled))
    struggle.step(0,zombies.voices,false);
  if (!enabled || !enemySettings.eagles.enabled) {
    scratched = 0;
    talons.style.opacity = "0";
  }
  zombies.setEnemies(enabled);
  enemyPanel.refresh();
}
applyEnemyMode();
enemyMode.onchange = () => {
  applyEnemyMode();
  try { localStorage.setItem("homeship-enemies",enemyMode.value); } catch {}
};
function weatherAlert(){
  const {online,forecast}=station.rx;
  if(!online.receiver) return "Weather receiver offline";
  return station.rx.warning(journey.distance*1.8) || weather.warning || forecast.warning;
}
function weatherReport(detail = false) {
  const {online,history}=station.rx;
  if(!online.receiver) return "Weather receiver offline";
  const air=weather.local, wind=history.at(-1);
  const speed=wind?.speed===undefined?"Anemometer offline":formatSpeed(wind.speed);
  const conditions=(air.fog>.65 && !air.mm?"Fog":air.type)+(air.mm?" "+air.mm.toFixed(1)+" mm/h":"")
    +" · "+speed+" · Vis "+Math.round(air.sight.metres)+" m";
  if(!detail) return weatherAlert() || conditions;
  return conditions + " · " + air.climate.season + " · " + Math.round(air.irradiance) + " W/m²"
    + (wind?.bearing===undefined?"\nWind vane offline":"\nWind toward "+Math.round(wind.bearing*180/Math.PI+360)%360+"° · 0° road ahead")
    + (online.scanner?"\nUpper · "+reading(air.upper).replace("↦","toward"):"")
    + "\n" + snowReport(craft.snow.deposits)
    + "\nRoof " + Math.round(craft.snow.deposits[roofIndex].depth*100) + " cm · Solar cover " + Math.round(solarCover(craft.snow.deposits)*100) + "%";
}
const radio=radioReceiver(weather);
let broadcastTime=0;
const ptz=roofCamera(levels[roofDeck],structure,craft.consoles.mount);
const cctv=security(cockpit.overhead,structure,()=>chickens.pen,dogs.pack,dogs.position,ptz,journey,station.rx.online,craft.consoles.monitors,send);
for(const receiver of cctv.receivers)receiver.lens.far=camera.far;
let penFights:string[]=[];
el("cameras").onclick=()=>{
  if(isVan(structure.plan) || overview || document.querySelector("dialog[open]"))return;
  keys.clear();
  cabUI.pause();
  releaseMouse();
  cctv.open();
};
const cabUI = cabControls(walker, me, send, journey, cockpit, camera, canvas, () => overview, keys,weatherReport, walkingLook,radio,beatty,
  () => mouseLocked() || hoverLook, () => lab.stopStrike.hidden && !guns.active && !struggle.active,
  () => arsenal.armed,cctv,station.rx.online,
  (e,distance) => e.isPrimary && !!animalAt(e,distance));

const controlPanel = document.querySelector<HTMLDialogElement>('dialog[aria-labelledby="panel-title"]')!;
controlPanel.addEventListener("close", () => {
  if (walkingLook()) captureMouse();
});
const mouseLocked = () => document.pointerLockElement === canvas;
const canLook = () => lab.stopStrike.hidden && !cabUI.seated && (walkingLook() || guns.active || (struggle.recoil > 0 && firstPerson && !overview)) && !document.querySelector("dialog[open]");
let hoverLook = false;
function setStrikeMode(active:boolean) {
  lab.stopStrike.hidden = !active;
  canvas.style.cursor = active ? "crosshair" : "";
  if (active) {
    releaseMouse();
    lab.panel.close();
  }
}
lab.startStrike.onclick = () => setStrikeMode(true);
lab.stopStrike.onclick = () => setStrikeMode(false);
// Capture before weapon fire, console use and camera drag handlers.
for (const type of ["pointerdown","mousedown","click"] as const) {
  canvas.addEventListener(type,e=>{
    if (lab.stopStrike.hidden || e.button!==0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (type!=="click") return;
    const rect = canvas.getBoundingClientRect();
    const picker = new T.Raycaster();
    picker.setFromCamera(new T.Vector2(
      2*(e.clientX-rect.left)/rect.width-1, 1-2*(e.clientY-rect.top)/rect.height
    ),camera);
    const target = zombies.strikeTarget(picker,vehicle);
    if (!target) return;
    const event = weather.strikeAt(target.x,target.z,journey.distance,target.y,target.name);
    if (target.victim) zombies.strikeVictim(target.victim);
    else if (event.target==="Ground") zombies.groundStrike(event,journey.distance);
    else journey.lightning(event.target);
  },true);
}
const arsenal = combat(scene, structure, me, walker, send, camera, canvas, guns, zombies,
  () => !overview && !struggle.active && !cabUI.seated && !document.querySelector("dialog[open]"),
  () => !firstPerson || mouseLocked() || hoverLook,
  {actor, look: () => firstPerson ? {yaw:cabUI.walk.yaw,pitch:cabUI.walk.pitch,auto:false}
    : {yaw:actor.rotation.y,pitch:0,auto:true}});
// Animals, crew, boarders and handheld weapons join after the truck is built.
for (const object of [vehicle, zombies.mesh, ...arsenal.objects]) shelter.install(object);
function captureMouse() {
  if (!canLook() || mouseLocked()) return;
  // Embedded browsers may deny pointer lock. Keep mouse look within the canvas.
  hoverLook = true;
  canvas.requestPointerLock?.()?.catch(() => {
    // Continue using hoverLook if the browser rejects the request.
  });
}
function releaseMouse() {
  hoverLook = false;
  if (mouseLocked()) document.exitPointerLock();
}
document.addEventListener("pointerlockchange", () => {
  hoverLook = false;
  if (!canLook()) releaseMouse();
});
window.addEventListener("blur", releaseMouse);
for (const target of [canvas, el("mount"), el("station"), el("stand")]) {
  target.addEventListener("click", (e) => {
    if (e.pointerType === "mouse" && !e.defaultPrevented) captureMouse();
  });
}
function mouseLook(e: MouseEvent) {
  if (thermostat.twisting || cabUI.twisting || !canLook()) return;
  if (guns.active) guns.aim(e.movementX * 0.004, e.movementY * 0.004);
  else cabUI.view.move(e.movementX * 0.0025, e.movementY * 0.0025);
}
document.addEventListener("mousemove", (e) => {
  if (mouseLocked()) mouseLook(e);
});
canvas.addEventListener("pointermove", (e) => {
  if (hoverLook && !mouseLocked() && e.pointerType === "mouse" && (!e.buttons || guns.active))
    mouseLook(e);
});
el("rate").onclick=()=>fast=!fast;
const runButton = el("run");
const stamina = el("stamina") as HTMLProgressElement;
let runEnabled = false;
runButton.onclick = () => {
  runEnabled = !runEnabled;
  runButton.setAttribute("aria-pressed", String(runEnabled));
};
const electrical = cabinet(journey,send);
const breakers = document.querySelector<HTMLButtonElement>("#breakers")!;
function inEngineering() {
  return !overview && !struggle.active && atSwitchboard(walker);
}
function openCabinet(room?:ReturnType<typeof roomAt>) {
  keys.clear();
  releaseMouse();
  electrical.show(room);
}
breakers.onclick = () => openCabinet();
const thermostat=climate.bind(canvas,camera,player,()=>{
  if(!overview && !walker.route && !cabUI.seated && !reclining && !guns.active && !struggle.active &&
    lab.stopStrike.hidden && !document.querySelector("dialog[open]"))return roomAt(walker.snowPosition);
},()=>walkingLook() && (mouseLocked() || hoverLook || arsenal.armed),()=>arsenal.armed,openCabinet);
const lever = document.querySelector<HTMLButtonElement>("#lever")!;
function lightSwitch() {
  if(walkingLook() && !walker.route && player.deck===1 && !cabUI.seated)
    return habitat.target(camera);
}
let reclining: {seat:NonNullable<ReturnType<typeof nearbySofa>>,previous:boolean,yaw:number,pitch:number}|undefined;
function standUp(){
  if(!reclining)return;
  send({do:"stand"});
  settle();
}
// Lie back or get up in the view whenever this player's seat changes.
function settle(){
  const sofa=sofaOf(craft.seats.seat(me.id));
  if(sofa && !reclining){
    reclining={seat:sofa,previous:firstPerson,...cabUI.walk};
    firstPerson=true;
    cabUI.walk.yaw=sofa.yaw;
    cabUI.walk.pitch=sofa.pitch;
    keys.clear();
  }
  if(sofa || !reclining)return;
  firstPerson=reclining.previous;
  cabUI.walk.yaw=reclining.yaw;
  cabUI.walk.pitch=reclining.pitch;
  reclining=undefined;
  if(!firstPerson)releaseMouse();
}
function loungeSeat(){
  if(!overview&&!walker.route&&!cabUI.seated&&!guns.active&&!struggle.active){
    const seat=nearbySofa(player, structure.plan);
    return seat && !craft.seats.taken(sofaSeat(seat), me.id) ? seat : undefined;
  }
}
// A console, gun or breaker within reach keeps E for itself.
function crewTargets(){
  const rescues = crew.targets(true);
  if (rescues.length) return rescues;
  return el("station").hidden && el("mount").hidden && !inEngineering() ? crew.targets() : [];
}
function animalTargets():AnimalTarget[]{
  if (overview || walker.route || cabUI.seated || reclining || guns.active ||
      struggle.active || !lab.stopStrike.hidden || document.querySelector("dialog[open]")) return [];
  return [...dogs.targets(), ...chickens.targets(walker,name=>send({do:"pet",name})), ...crewTargets()]
    .sort((a,b)=>a.distance-b.distance);
}

// Resolve a tap against the animal meshes, independently of the nearest E target.
function animalAt(e:MouseEvent,nearer?:number) {
  if(arsenal.armed || mouseLocked()) return;
  const targets=animalTargets();
  if(!targets.length)return;
  const rect=canvas.getBoundingClientRect(), ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(
    2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height
  ),camera);
  return pickedAnimal(targets,ray,nearer);
}
let tapStart: PointerEvent | undefined;
canvas.addEventListener("pointerdown", e=>{
  tapStart=e.isPrimary && e.button===0 ? e : undefined;
},true);
canvas.addEventListener("pointermove", e=>{
  if(tapStart && Math.hypot(e.clientX-tapStart.clientX,e.clientY-tapStart.clientY)>=tapSlop)tapStart=undefined;
},true);
canvas.addEventListener("pointercancel",()=>{tapStart=undefined;},true);
canvas.addEventListener("click", e=>{
  const start=tapStart;
  tapStart=undefined;
  if(!start || e.button!==0 || e.defaultPrevented || cabUI.claimed) return;
  const animal=animalAt(e);
  if(!animal)return;
  e.preventDefault();
  e.stopImmediatePropagation();
  animal.pet();
},true);
function useLever() {
  if(reclining){standUp();return true;}
  const rocker=lightSwitch();
  if(rocker){rocker.toggle();return true;}
  if(thermostat.use())return true;
  const aim = walkingLook() && inEngineering() ? boards.target(camera) : undefined;
  if (!aim) {
    const animal=animalTargets()[0];
    if(animal){animal.pet();return true;}
    const seat=loungeSeat();
    if(!seat)return false;
    send({do:"sit",seat:sofaSeat(seat)});
    settle();
    return true;
  }
  if (journey.trips[aim.id]) send({do:"resetBreaker",id:aim.id});
  else send({do:"breaker",id:aim.id,closed:!journey.circuits[aim.id]});
  return true;
}
lever.onclick = useLever;

// Hold E, or the prompt, to dig out the cell that stopped the player.
const shovelButton = el("shovel");
let shovelHeld = false, scrape = 0;
function buriedCell() {
  const target = walker.snowTarget;
  if (!target || overview || cabUI.seated || reclining || guns.active || struggle.active ||
      document.querySelector("dialog[open]")) return;
  // A stroke continues below the walking limit until the cell is clear.
  if (shovelHeld || footing(craft.snow.deposits, target) >= snowLimit) return target;
}
function startShoveling() {
  if (!buriedCell()) return false;
  shovelHeld = true;
  return true;
}
function stopShoveling() { shovelHeld = false; }
shovelButton.onpointerdown = (e) => {
  if (startShoveling()) shovelButton.setPointerCapture(e.pointerId);
};
shovelButton.onlostpointercapture = stopShoveling;
shovelButton.oncontextmenu = (e) => e.preventDefault();
const action = document.querySelector<HTMLElement>("#action")!;
const footer = document.querySelector("footer")!;
const status = document.querySelector("#deck")!,
  speed = document.querySelector("#speed")!;
const localLock = el("localLock");
function nearbyDoor() {
  if (!overview && !guns.active && !cabUI.seated && !walker.route) return craft.doors.nearest(walker.doorPosition,cabUI.facing);
}
function pressDoor(door: ReturnType<typeof nearbyDoor>) {
  if (door) send({do:"door",name:door.name});
}
// The door in front of the player, when it needs a hand to open or close it.
function facedDoor() {
  const door = cabUI.focusedDoor ?? nearbyDoor();
  if (door?.mode === "Manual" && (door === cabUI.focusedDoor || faces(walker.doorPosition,cabUI.facing,door))) return door;
}
addEventListener("keydown", (e) => {
  if (e.code==="Escape" && !lab.stopStrike.hidden && !document.querySelector("dialog[open]")) {
    setStrikeMode(false);
    return;
  }
  if (electrical.panel.open) {
    if (e.code === "KeyE" && !e.repeat) electrical.panel.close();
    return;
  }
  if(management.open)return;
  if(e.code==="KeyG" && (cabUI.seated || cabUI.radarOpen) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey)
    send({do:"silence"});
  if (e.code === "F8" && !e.repeat) {
    e.preventDefault();
    if (lab.panel.open) lab.panel.close();
    else if (!document.querySelector("dialog[open]")) {
      keys.clear();
      releaseMouse();
      lab.open();
    }
    return;
  }
  if (lab.panel.open || enemyPanel.panel.open) return;
  if (controlPanel.open) {
    if (e.code === "KeyE" && !e.repeat) cabUI.use();
    return;
  }
  if (e.key.startsWith("Arrow")) e.preventDefault();

  if (!e.repeat && !e.metaKey && !e.ctrlKey) {
    if (!document.querySelector("dialog[open]") && (crew.key(e.code) || dogs.key(e.code))) {e.preventDefault();return}
    if (e.code==="Escape" && reclining) {standUp();return;}
    if (e.code === "KeyO") pressDoor(nearbyDoor());
    if (e.code === "KeyE") {
      if (startShoveling() || useLever() || cabUI.useFocusedControl()) return;
      const door = facedDoor();
      if (door) return pressDoor(door);
      if (inEngineering()) return openCabinet();
      const handled = !overview && guns.use();
      if (!handled) cabUI.use();
      if (canLook()) captureMouse();
      else releaseMouse();
      return;
    }
    if (hoverLook && e.code === "Escape") releaseMouse();
    if (guns.active && e.code === "Escape") return guns.leave();
    if (e.code === "KeyR") {
      arsenal.reload();
    }
    if (e.code === "KeyX") arsenal.toggleWeapon();
    if (e.code === "KeyQ") arsenal.launch();
    if (e.code === "Space") arsenal.shoot();
    if (e.code === "KeyF") togglePerspective(true);
    if (e.code === "KeyV" && !cabUI.seated && !guns.active) toggleOverview(true);
    if (e.code === "KeyT") fast = !fast;
  }
  if ((canLook() || (!overview && !cabUI.seated)) && e.code === "Space") e.preventDefault();
  keys.add(e.key.toLowerCase());
});
addEventListener("keyup", (e) => {
  if (e.code === "KeyE") stopShoveling();
  keys.delete(e.key.toLowerCase());
});
addEventListener("blur", () => {
  stopShoveling();
  keys.clear();
});
function held(key: string, arrow: string) {
  return Number(keys.has(key) || keys.has("arrow" + arrow));
}
let stickMode: "walk" | "drive" | "off" = "walk";
const stick = thumbstick(el("stick"), p => {
  if (stickMode !== "drive") return;
  const {throttle,steering} = drive(p);
  send({do:"steer",throttle,steering});
}, e => cabUI.tapAt(e));
// A thumb still down from the last activity must not carry into the next one.
function updateStick() {
  const next = guns.active || struggle.active || document.querySelector("dialog[open]") ? "off"
    : cabUI.seated ? "drive" : "walk";
  if (next === stickMode) return;
  stick.cancel();
  stickMode = next;
}
for (const id of ["shoot","act","also","holster","throw","shells"])
  dragFrom(el(id), (dx, dy) => {
    if (!walkingLook()) return false;
    const sensitivity = 2.7/Math.min(canvas.clientWidth,canvas.clientHeight);
    cabUI.view.move(dx*sensitivity,dy*sensitivity);
  }, id === "shoot");
// First person, top down, then the whole vehicle.
el("camera").onclick = () => {
  if (overview || firstPerson) togglePerspective(false);
  else toggleOverview(false);
};
type Prompt = {label:string; run:()=>void; dig?:boolean};
const act = el("act"), also = el("also");
let prompts: (Prompt | undefined)[] = [];
for (const [i,button] of [act,also].entries()) {
  // The nearest target can change before the finger lifts. Use the one pressed.
  let pressed: Prompt | undefined;
  button.onpointerdown = e => {
    pressed = prompts[i];
    if (pressed?.dig && startShoveling()) button.setPointerCapture(e.pointerId);
  };
  button.onlostpointercapture = stopShoveling;
  button.oncontextmenu = e => e.preventDefault();
  button.onclick = () => {
    const prompt = pressed ?? prompts[i];
    pressed = undefined;
    prompt?.run();
  };
}
// Gather the prompts scattered around the desktop layout into fixed buttons.
// A pet or crew member strolling past must not take the button from a seat or
// gun just as the thumb comes down. Someone who needs rescuing still does.
let leverWanders = false;
function updatePrompts(door: ReturnType<typeof nearbyDoor>) {
  const ready: Prompt[] = [];
  if (!shovelButton.hidden) ready.push({label:shovelButton.textContent!,run(){},dig:true});
  const fixed = [el("mount"),el("station"),breakers];
  for (const button of leverWanders ? [...fixed,lever] : [lever,...fixed])
    if (!button.hidden) ready.push({label:withoutKey(button.textContent!).replace(/ · E$/,""),run:()=>button.click()});
  // A closed door in the way comes first. One off to the side is still offered.
  if (door?.mode === "Manual") {
    const prompt = {label:(door.manualOpen ? "Close " : "Open ")+craft.doors.title(door)+" door",run:()=>pressDoor(door)};
    ready.splice(ready[0]?.dig || door !== facedDoor() ? 1 : 0,0,prompt);
  }
  let second = ready[1];
  if (!second && !bridgeView.hidden) second = {label:bridgeView.textContent!,run:()=>bridgeView.click()};
  prompts = [ready[0],second];
  for (const [i,button] of [act,also].entries()) {
    const prompt = prompts[i];
    // Keep a held shovel in place until the finger lifts.
    button.hidden = !prompt && !(shovelHeld && i === 0);
    if (prompt) setText(button,prompt.label);
  }
}
installAudio();
let movedThisFrame=false;
let phase = 0,
  side = walker.side, sideTarget = side;
function step(dt: number) {
  cabUI.view.step(dt);
  frameSeconds+=dt;

  seatBlend=T.MathUtils.clamp(seatBlend+(cabUI.seated?1:-1)*dt*2,0,1);
  const previousRoad = roadFrame(journey,beatty);
  let cabTravel=0;
  const steps = fast ? 8 : 1;
  for (let i = 0; i < steps; i++) {
    const weatherStart=performance.now();
    const previousStrike = weather.strike, previousBolt = weather.visibleStrike;
    const readings=weather.step(dt/steps,steps,lab.rate(),world.clock.hour,journey.distance*1.8,journey.extension);
    craft.snow.fall(readings,journey.extension,steps,lab.rate(),stats);
    if (weather.strike !== previousStrike) {
      journey.lightning(weather.strike.target);
      zombies.groundStrike(weather.strike,journey.distance);
    }
    if (weather.visibleStrike !== previousBolt && weather.visibleStrike !== weather.strike)
      zombies.groundStrike(weather.visibleStrike,journey.distance);
    const { surface, gust } = weather.local;
    journey.setWingLoad(wingLoad(craft.snow.deposits), Math.hypot(surface.east, surface.forward) * gust);
    stats.weatherMs+=performance.now()-weatherStart;
    world.clock.dayLength=weather.local.hours;
    journey.setSun(weather.local,sectionCover(craft.snow.deposits, panelSnow));
    const extension=journey.extension;
    if(isSemi(structure.plan) && player.deck===-2) journey.command("stop");
    const beforeStep = journey.distance;
    world.clock.advance(dt);
    const conditioning=journey.step(dt,routeSpeed(journey,beatty),surface.temperature);
    advanceRooms(journey.rooms, journey.frost, hull, craft.doors, dt, surface.temperature,
      weather.local.irradiance, Math.hypot(surface.east,surface.forward)*gust, journey.driveKW, conditioning);
    cabTravel+=travelScale*driveStep(journey,beforeStep,beatty,{obstacles,extent:extent(structure.plan,beatty)});
    if(journey.extension<extension){
      const start=performance.now();
      craft.snow.retract(extension,journey.extension);
      stats.snowPhysicsMs+=performance.now()-start;
    }
  }
  walker.trailerAngle=journey.trailerAngle;
  station.spin(dt,journey.speed);
  updateStick();
  const thumb = stickMode === "walk" ? stick.value : rest;
  if (
    thumb.amount ||
    held("d", "right") ||
    held("a", "left") ||
    held("w", "up") ||
    held("s", "down")
  ) {
    introSeconds = null;
    overview = false;
  }
  const horizontal = cabUI.seated ? 0 : thumb.x || held("d", "right") - held("a", "left");
  const vertical = cabUI.seated ? 0 : thumb.y || held("s", "down") - held("w", "up");
  attend();
  settle();
  if(horizontal||vertical)standUp();
  const trackStart=performance.now();
  tracks.update(craft.snow.deposits.at(-1)!,(journey.reversed ? -1 : 1)*travelScale*journey.distance);
  tracks.roll(cabTravel,definitionOf(structure.plan).tires);
  const trackMs=performance.now()-trackStart;
  stats.groundTrackMs+=trackMs;
  stats.snowPhysicsMs+=trackMs;
  const {surface,gust} = weather.local;
  const wind = {east:surface.east*gust,forward:surface.forward*gust};
  const motion = roadMotion(previousRoad,journey,beatty);
  if(motion){
    motion.elements[12]*=travelScale;
    motion.elements[14]*=travelScale;
  }
  const exposed = walker.exposed && !cabUI.seated && !struggle.active;
  const vortex = {funnel:weather.local.funnel,distance:journey.distance};
  const strike = skyBirds.step(dt,[
    ...(exposed ? [{victim:player, kind:"player" as const, feet:new T.Vector3(player.x,elevation(walker.height),player.z),
      guarded:struggle.cooldown>0 || !!walker.route || me.controls.attention==="menu"}] : []),
    ...crew.quarries,
  ],motion,vortex);
  const heldBefore = struggle.active;
  const captured = skyBirds.eagles.live.find(e=>e.clutching && e.catch!.victim===player && e!==struggle.attacker);
  if (captured) struggle.seize(captured);
  scratched = Math.max(0,scratched-dt);
  if (strike==="call") {
    mixer?.hit(1380,.085,.7,false,0,0,.07);
    mixer?.hit(2150,.21,.65,true,.045);
  } else if (strike==="peck" && skyBirds.pecked.has(player)) {
    scratched=Math.max(scratched,.24);
    mixer?.hit(2600,.18,.13,true);
    mixer?.hit(490,.14,.09,false,.04);
  } else if (strike==="latch") {
    if (captured) scratched=.58;
    const loud=captured ? 1 : .5;
    mixer?.hit(114,.22*loud,.22);
    for (const delay of [0,.034,.072]) mixer?.hit(1890,.32*loud,.26,true,delay);
  }
  talons.style.opacity=String(Math.min(1,scratched*2.5));
  // In the driver's seat, climbing stairs or in a menu, there is nobody to pounce on.
  // A gun is no shelter, and nor is a landing, where one of them stands.
  const catchable = !walker.route &&
    !cabUI.seated && me.controls.attention!=="menu";
  const quarry = {...player,id:me.id,guarded:!catchable || struggle.active || struggle.cooldown>0};
  // Zombies move in truck coordinates and the scenery is registered on the map.
  toRoad.copy(roadFrame(journey,beatty).view).invert();
  const pavement = beatty ? pavementLift(alignedRoad(journey),journey.distance-journey.spurOrigin) : 0;
  const obstructed = (x:number,z:number) => {
    roadPoint.set(x/travelScale,0,z/travelScale).applyMatrix4(toRoad);
    return obstacles.stops(roadPoint.x,roadPoint.z-(beatty ? 0 : journey.distance),.25/travelScale,pavement);
  };
  zombies.setFigureScale(walkingLook() ? eyeScale : 1);
  zombies.step(dt, cabTravel, journey.stairLift === 0 && journey.speed === 0,tracks,craft.snow.deposits,stats, [quarry], journey.speed, craft.doors, {
    ...vortex, cars, gust: wind,
    impact(x) {
      const pan = T.MathUtils.clamp(x/6,-1,1);
      mixer?.hit(98,.31,.36,false,0,pan);
      mixer?.hit(750,.17,.16,true,0,pan);
    },
  },motion,
    overview || walkingLook() || guns.active || walker.side ? Infinity : Math.floor(walker.height),
    crew.prey, obstructed);
  stepStruggles(dt,zombies.voices,[{id:me.id,struggle,at:player,available:catchable,doors:craft.doors}]);
  // Whatever has caught a gunner drags them off the gun.
  if (struggle.active) craft.seats.vacate(me.id);
  pummelled = Math.max(0,pummelled-dt*2);
  for (const {attacker,victim} of zombies.blows) {
    const range = Math.hypot(attacker.x-player.x,attacker.z-player.z);
    if (range<16) {
      const loud = victim ? .7 : .3/(1+range/5);
      mixer?.hit(74,loud,.3);
      mixer?.hit(victim ? 520 : 1100,.6*loud,.16,true,.01);
    }
    if (victim!==me.id || !catchable || struggle.active) continue;
    pummelled = 1;
    // Knocked back a step by the blow, unless there is a gun to hold on to.
    if (guns.active) continue;
    const push = .5/Math.max(.1,range);
    move(player,(player.x-attacker.x)*push,(player.z-attacker.z)*push,structure.plan,craft.doors);
  }
  bruise.style.opacity = String(.8*pummelled**2);
  settle();
  if (heldBefore !== struggle.active) {
    keys.clear();
    stopShoveling();
    walker.running = false;
    if (struggle.active) releaseMouse();
  }
  flares.step(dt);
  guns.step(dt, horizontal, vertical);
  chickens.step(dt,!world.clock.daylight,craft.snow.deposits,weather.local);
  dogs.step(dt,world.clock.day,weather.strike,journey.distance*1.8,zombies,craft.snow.deposits,weather.local);
  crew.step(dt,zombies,craft.snow.deposits,weather.local,Math.hypot(surface.east,surface.forward)*gust,walkingLook(),skyBirds.eagles.members);
  arsenal.step(dt, cabTravel);
  if (guns.active || struggle.active) {
    craft.doors.approach(player, 0, 0);
    craft.doors.advance(dt);
    return;
  }
  const eyes = walkingLook() && !cabUI.seated;
  if (eyes) {
    cabUI.facing.x = -Math.sin(cabUI.walk.yaw);
    cabUI.facing.z = -Math.cos(cabUI.walk.yaw);
  }
  // From here on, directions are in the vehicle's frame.
  let heading = eyes ? walkControls.look(horizontal, vertical, cabUI.walk.yaw) : walkControls.follow(horizontal, vertical, walker.side);
  if (!eyes && (heading.x || heading.z)) {
    cabUI.facing.x = heading.x;
    cabUI.facing.z = heading.z;
  }
  // Digging takes both hands. Brace in place until the cell is clear or E is
  // released, then any held direction carries on into the opening.
  const digging = shovelHeld ? buriedCell() : undefined;
  if (digging) {
    heading = walkControls.follow(0, 0, walker.side);
    const start = performance.now();
    if (!shovel(craft.snow.deposits, digging, dt*.6)) walker.snowTarget = undefined;
    stats.snowPhysicsMs += performance.now()-start;
    const from = walker.doorPosition, to = isVan(structure.plan) ? vanLocal(digging) : digging;
    const dx = to.x-from.x, dz = to.z-from.z;
    // Hold an automatic door open while working through it.
    craft.doors.approach(from, dx, dz);
    if (Math.hypot(dx,dz) > .01) actor.rotation.y = Math.atan2(-dx, -dz);
    if ((scrape -= dt) <= 0) {
      scrape = .7;
      mixer?.hit(2300,.24,.34,true,0,0,.06);
      mixer?.hit(620,.09,.12,true,.38);
    }
  } else scrape = 0;
  send({do:"move",...heading,run:thumb.amount ? thumb.run : runEnabled || keys.has("shift"),effort:thumb.effort,dig:shovelHeld});
  const {move:stride} = me.controls;
  walker.held = stride.held;
  walker.effort = stride.effort;
  walker.approach(stride.x, stride.z);
  craft.doors.advance(dt);
  const { x, z, climbing } = walker.step(
    stride.x, stride.z,
    dt,
    isVan(structure.plan) ? journey.canToggleSteps : journey.stairLift === 0 && journey.speed === 0,
    stride.run,
    cabUI.seated || digging ? undefined : wind,
    craft.snow.deposits,
  );
  const walking = x !== 0 || z !== 0;
  movedThisFrame ||= walking || climbing;
  if (craft.doors.leaves.some(d=>d.open>0)) {
    const start=performance.now();
    spillDoors(craft.snow.deposits,craft.doors);
    stats.snowPhysicsMs+=performance.now()-start;
  }
  if (walking) {
    const start=performance.now();
    if(player.deck===-2 && !walker.route && (isVan(structure.plan) || player.z < -11.5)) tracks.step(player,x,z);
    else leaveTracks(craft.snow.deposits,walker.snowPosition,x,z);
    stats.snowPhysicsMs+=performance.now()-start;
  }
  if (walking || climbing) {
    if (walking) actor.rotation.y = Math.atan2(-x, -z);
    if (heading.x || heading.z) mixer?.step(walker, footing(craft.snow.deposits, walker.snowPosition));
    phase += dt * (walker.running ? 20 : 13);
  }
  for (const { leg, arm, s } of limbs) {
    const a = s * (walking || climbing ? Math.sin(phase) * (walker.running ? 0.8 : 0.57) : 0);
    leg.rotation.x = a;
    leg.position.z = -Math.sin(a) * 0.21;
    leg.position.y = 0.43 - Math.cos(a) * 0.215;
    arm.rotation.x = -a;
    arm.position.z = Math.sin(a) * 0.16;
    if (digging) {
      arm.rotation.x = .75 + .35*Math.cos(scrape/.7*2*Math.PI);
      arm.position.z = -Math.sin(arm.rotation.x) * .16;
    }
  }
  spade.visible = !!digging;
  spade.rotation.x = .3 - .4*Math.cos(scrape/.7*2*Math.PI);
  if (cabUI.seated) {
    actor.rotation.y = 0;
    for (const { leg } of limbs) {
      leg.rotation.x = 1.45;
      leg.position.setZ(-0.22);
      leg.position.y = 0.41;
    }
  } else if (player.deck === 0 && player.z < -7.5 && !walker.side && (heading.x || heading.z))
    actor.rotation.y = Math.atan2(-heading.x, -heading.z);
  // Ease into the catwalk orbit as well as out of it, including reversals.
  const follow=1-Math.exp(-dt*8);
  sideTarget+=(walker.side-sideTarget)*follow;
  side+=(sideTarget-side)*follow;
}
function setText(node: Element, value: string) {
  if (node.textContent !== value) node.textContent = value;
}
function render() {
  const compact = isVan(structure.plan);
  if(cctv.panel.open && (struggle.active || compact || overview))cctv.panel.close();
  const d = player.deck;
  const { x, y, z } = feet(walker);
  const below = d === -1 && !walker.side && !walker.route;
  const eyes = struggle.active || walkingLook();
  const frontFlight = walker.route?.direction && Math.min(walker.route.start.deck,walker.route.end.deck) < 0;
  const rearFlight = walker.route?.direction && Math.max(walker.route.start.deck,walker.route.end.deck) > 2;
  const insideFlight = walker.route?.direction && !frontFlight && !rearFlight;
  const cutaway = !compact && !eyes && !overview && (below || frontFlight || d === -2);
  shell.visible = cockpit.root.visible = !cutaway;
  stairs.scale.y = 1 - 0.42 * journey.stairLift;
  const onTrailer=isSemi(structure.plan) && player.deck===-2 ? cargoHeight(player,journey.trailerAngle) : 0;
  actor.position.set(x, y + 0.045, z);
  if (cabUI.seated) actor.position.set(cabUI.seat.x, 0.2, cabUI.seat.z - 0.09);
  const stern = d >= 2 ? T.MathUtils.smoothstep(z, 6, 8) : 0;
  const outside =
    cctv.panel.open || overview ||
    !!guns.active ||
    walker.height > 2 ||
    d === roofDeck ||

    (Math.abs(side) > 0.93 && walker.side !== 0);
  const tractor=isSemi(structure.plan);
  van.root.visible = compact && !tractor;
  semi.root.visible=tractor;
  semi.trailer.rotation.y=journey.trailerAngle;
  semi.stairs.visible=tractor && player.deck===-2 && journey.canToggleSteps;
  semi.gate.visible=!semi.stairs.visible;
  semi.sides.visible=overview || eyes || player.deck!==-2;
  semi.roof.visible=outside;
  semi.walls.visible=outside;
  if(tractor) for(const wheel of semi.wheels) wheel.rotation.x=(journey.reversed?1:-1)*travelScale*journey.distance/.91;
  body.visible = cockpit.truckOnly.visible = cockpit.walls.serviceDoor.visible = !compact;
  gangs.visible = cockpit.walls.sideDoors.visible = factoryBody(structure.plan);
  canopy.visible = factoryBody(structure.plan) && (eyes || outside);
  arrays.root.visible = canopy.visible;
  arrays.update(journey.extension);
  levels.forEach((g, i) => {
    // Deck zero also carries the permanent cab doorstep.
    const present = i === 0 || i < levelCount(structure.plan) || (i === roofDeck && factoryBody(structure.plan));
    g.visible = present && (eyes || outside || (!cutaway && (compact || i <= Math.floor(walker.height))));
  });
  cockpit.walls.greenhouseDoor.visible = factoryBody(structure.plan) && levels[2].visible;
  rear.base.visible = cockpit.walls.greenhouseDoor.visible;
  const fightNotice=el("animalFight");
  const currentFights=chickens.fights();
  for(const fight of currentFights)if(!penFights.includes(fight))cctv.activity(fight);
  penFights=currentFights;
  const fights=[...dogs.fights(),...currentFights];
  fightNotice.hidden=!fights.length;
  if(fights.length)setText(fightNotice,fights.join("\n"));
  chickens.render(levels);
  dogs.visibility(levels);
  crew.visibility(levels,camera);
  rear.top.visible = rear.base.visible &&
    (eyes || outside || rearFlight || (d === 2 && Math.abs(x) > 1.25));
  const roadRotation = road(journey.distance,journey);
  const snowStart=performance.now();
  stats.groundPrepMs=deposits(craft.snow.deposits,journey.extension,(journey.reversed ? -1 : 1)*travelScale*journey.distance,canopy.visible,levels[0].visible,rear.base.visible,rear.top.visible,stairs.scale.y,frameSeconds);
  stats.snowPrepMs=performance.now()-snowStart;
  wheels.forEach((w) => (w.rotation.x = (journey.reversed ? 1 : -1)*travelScale*journey.distance / tireRadius));
  const light = daylightFactor(world.clock.hour, weather.local.hours) * (1-.45*weather.local.cloud);
  lampsGroup.visible = factoryBody(structure.plan) && light < 0.72 && outside;
  const view=cabUI.view;
  const beams = journey.headlights==="Auto" ? light<0.72 : journey.headlights==="On";
  headlights.visible = !compact && beams;
  van.lights.visible = compact && beams;
  const bus=journey.bus;
  const red=journey.lights.cab==="Red";
  const domeOn=bus.delivered.dome>0 && !cutaway;
  if(cutaway) redLight.intensity=0;
  dome.color.setHex(red?0xff1206:0xffd798);
  dome.intensity=domeOn ? (red?1.85:2.8) : 0;
  diffuser.material.color.setHex(red?0xff3012:0xffedc8);
  habitat.update(levels[1],eyes || outside || d>1,journey.auxiliaryFeed("lamps"));
  diffuser.visible=domeOn && (eyes || outside || seatBlend>0.95);
  warm.forEach((l) => {
    l.intensity = levels[1].visible && journey.lights.ceiling && bus.delivered.lamps>0 ? 6.4 : 0;
  });
  const blend = Math.abs(side),
    angle = side * 1.21;
  const radius = T.MathUtils.lerp(
    Math.max(12.2, 7.5 / camera.aspect),
    Math.min(16, 11 + 3 / camera.aspect),
    blend,
  );
  const pitch = T.MathUtils.lerp(
    1.12 - stern * 0.36,
    T.MathUtils.lerp(gangwayPitch(journey.extension),.15,T.MathUtils.smoothstep(-walker.height,0,1)),
    blend,
  );
  const center = new T.Vector3(
    x * (0.66 + 0.34 * blend),
    y + 0.45,
    z * (0.72 + stern * 0.28 + 0.28 * blend) + Math.min(0, z + 5) * 0.58 * (1 - blend),
  );
  camera.position
    .set(
      Math.sin(angle) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(angle) * Math.cos(pitch),
    )
    .multiplyScalar(radius)
    .add(center);
  // The express stairs start inside the cab zoom region. Follow physical
  // height in both directions so acquiring a route never cuts the camera.
  if (Math.abs(walker.height)<1) {
    const close = (1-T.MathUtils.smoothstep(Math.abs(walker.height),0,1)) *
      T.MathUtils.smoothstep(-z, 6.4, 7.95) *
      (1 - T.MathUtils.smoothstep(Math.abs(x + 1.5), 1.85, 3));
    const range = Math.max(5.1, 5.9 / camera.aspect);
    center.lerp(new T.Vector3(-1.5, 0.44, -8.42), close);
    camera.position.lerp(new T.Vector3(-1.5, 0.44 + range * 0.91, -8.42 + range * 0.415), close);
  }
  const patioZoom=cutaway ? 1 : d===0 ? T.MathUtils.smoothstep(-z,9,10) : 0;
  if (patioZoom) {
    const range = Math.max(7.6, 9 / camera.aspect);
    camera.position.lerp(new T.Vector3(x,y+range*.96,z+range*.28),patioZoom);
    center.lerp(new T.Vector3(x,y,z),patioZoom);
  }
  camera.lookAt(center);
  if (overview) {
    const focus = new T.Vector3(0, 0.45, -0.55);
    const range = Math.max(
      25.6,
      (34 + journey.extension * 7) / camera.aspect,
      23 + journey.extension * 7,
    );
    const wide = new T.Vector3()
      .set(-0.79, 0.13 + journey.extension * 0.245, -0.78)
      .normalize()
      .multiplyScalar(range)
      .add(focus);
    if (introSeconds !== null) {
      // Orbit from behind the port shoulder, staying below the wing until clear.
      const t = T.MathUtils.smoothstep(introSeconds, introHold, introDuration);
      const reveal = T.MathUtils.smoothstep(t, 0.35, 1);
      const orbit = new T.Spherical().setFromVector3(wide.sub(focus));
      orbit.theta = T.MathUtils.lerp(-0.12, orbit.theta, t);
      orbit.phi = T.MathUtils.lerp(1.41, orbit.phi, reveal);
      const close = Math.max(1.15, 0.9 / camera.aspect);
      orbit.radius = close * Math.pow(range / close, t);
      focus.lerp(new T.Vector3(x - 0.3, y + 0.98, z), 1 - reveal);
      camera.position.setFromSpherical(orbit).add(focus);
    } else {
      camera.position.copy(wide);
    }
    camera.lookAt(focus);
  }
  if (compact) {
    const focus = new T.Vector3(-1.5,.42,-5.65);
    if(tractor && overview){
      focus.x+=14*Math.sin(journey.trailerAngle);
      focus.z+=pin+8*Math.cos(journey.trailerAngle);
    }
    if (!overview) {
      const follow = T.MathUtils.smoothstep(Math.max(Math.abs(x+1.5),Math.abs(z+5.65)),2,5);
      focus.lerp(new T.Vector3(x,y,z),tractor && player.deck===-2 ? 1 : follow);
    }
    const range = overview && tractor ? Math.max(41,60/camera.aspect) : overview ? Math.max(12,14/camera.aspect) : Math.max(14.8,7.4/camera.aspect);
    camera.position.set(overview ? -.84 : 0,overview ? .46 : 1,overview ? -.74 : .25)
      .normalize().multiplyScalar(range).add(focus);
    camera.lookAt(focus);
    for (const w of van.wheels) w.rotation.x = wheels[0].rotation.x*tireRadius/.61;
  }
  const blendSeat=overview?0:T.MathUtils.smoothstep(seatBlend,0,1);
  // Tilt the fixed consoles toward the cutaway camera when walking overhead.
  for(const unit of cockpit.overhead.children)
    unit.rotation.x=eyes || outside ? .15 : T.MathUtils.lerp(-1.05,.15,blendSeat);
  details.visible=eyes || outside || blendSeat>0.97;
  actor.visible=!eyes && !guns.active && blendSeat<0.35;
  if (eyes) {
    camera.position.copy(eyePoint(walker,me.id) as T.Vector3);
    camera.rotation.set(cabUI.walk.pitch, cabUI.walk.yaw, 0, "YXZ");
  }
  if(blendSeat){
    camera.position.lerp(new T.Vector3(cabUI.seat.x,1.24,cabUI.seat.z-0.17),blendSeat);
    camera.quaternion.slerp(new T.Quaternion().setFromEuler(new T.Euler(view.pitch,view.yaw,0,"YXZ")),blendSeat);
  }
  bridgeView.hidden=!atlas || !overview;
  if(!bridgeView.hidden){
    setText(bridgeView,["Aerial","Approach","Ship view"][bridgeCamera]);
    if(bridgeCamera){
      const aerial=bridgeCamera===1;
      const wide=Math.max(1,1.5/camera.aspect)*(aerial ? horizontalScale : 1);
      camera.position.set(aerial?-105:tractor?-39:-21,aerial?98:tractor?15:9,aerial?60:tractor?59:33).multiplyScalar(wide);
      camera.lookAt(0,aerial?0:1,aerial?-85*horizontalScale:-54);
    }
  }
  guns.render(camera, overview || struggle.active);
  arsenal.render();
  // Leave room for both screens on tall portrait viewports.
  const seatedFov=Math.max(64,2*T.MathUtils.radToDeg(Math.atan(.59/camera.aspect)));
  const fov=guns.active ? 68 : T.MathUtils.lerp(eyes ? 74 : 44,seatedFov,blendSeat);
  if(camera.fov!==fov){
    camera.fov=fov;
    camera.updateProjectionMatrix();
  }
  wetGlass(weather,blendSeat>.8,headlights.visible);
  scattering.value = weather.local.sight.veil;
  shelter.indoors.value = !overview && !guns.active && !walker.exposed;
  camera.updateMatrixWorld();
  const listener = {
    x: overview ? 0 : actor.position.x, y: overview ? 2 : actor.position.y, z: overview ? 0 : actor.position.z,
    rightX: camera.matrixWorld.elements[0], rightZ: camera.matrixWorld.elements[2],
  };
  precipitation(weather,craft.snow.deposits.at(-1)!.depth,frameSeconds,journey.distance,shelter.indoors.value && !eyes && !cabUI.seated, listener, camera);
  const room = cabUI.seated ? "Cab" : roomAt(walker.snowPosition);
  const degrees = room ? journey.rooms[room] : weather.local.surface.temperature;
  ice.update(journey.frost);
  exhale(frameSeconds,degrees,camera,actor,eyes || cabUI.seated,overview || !!guns.active || reducedMotion.matches);
  frameSeconds=0;
  // Leave enough room for the treads and both landings in overhead view.
  const focusDistance = overview ? camera.position.length() : guns.active || eyes ? 0 :
    camera.position.distanceTo(actor.position) + (walker.route ? 2 : 0);
  if(!cctv.panel.open) sky(world.clock.hour, camera, weather, T.MathUtils.lerp(focusDistance, 1.25, blendSeat), roadRotation);
  setText(el("forecast"),weatherAlert() || (!touchLayout() && (weather.strength || weather.local.sight.metres<100 ) ? weatherReport() : ""));
  cockpit.walls.update(craft.doors,details.visible);
  van.roof.visible = details.visible;
  van.walls.scale.y = details.visible ? 1 : .18;
  if (compact) details.visible = false;
  const wideShot=overview && introSeconds===null;
  // In the side view the camera sees the entire truck again. Keep fine
  // controls when approaching the cab or any of the forward thermostats.
  const distantControls=wideShot || (!overview && !eyes && !guns.active && !cabUI.seated &&
    !cctv.panel.open && z>-4 && (walker.side!==0 || walker.height>=1));
  cockpit.update(journey, cabUI.update(touchLayout(),distantControls));
  boards.root.visible = below || !!frontFlight;
  const aim = boards.root.visible ? boards.update(camera, walkingLook() && inEngineering()) : undefined;
  climate.update(levels,distantControls,
    eyes || outside || blendSeat>.5 ? undefined : roomAt(walker.snowPosition),player);
  const zone=thermostat.refresh();
  const rocker=lightSwitch();
  const sofa=loungeSeat();
  const animal=(!aim&&!zone&&!rocker) ? animalTargets()[0] : undefined;
  lever.hidden = !aim && !zone && !rocker && !sofa && !animal && !reclining;
  lever.classList.toggle("sofa",!!animal || !!reclining || (!!sofa&&!rocker&&!zone&&!aim));
  if(sofa)setText(lever,sofa.deck===2?"E · Recline under the stars":"E · Recline on sofa");
  if(animal)setText(lever,"E · "+(animal.prompt ?? "Pet "+animal.name));
  leverWanders = !!animal && !reclining && !crew.targets(true).length;
  if(rocker)setText(lever,"E · "+rocker.label+" · "+(rocker.selected()?"Off":"On"));
  if(zone)setText(lever,"E · "+zone);
  setText(breakers, aim || zone ? "Diagnostics" : "Electrical · E");
  if (aim) {
    const op = journey.trips[aim.id] ? "Reset" : journey.circuits[aim.id] ? "Isolate" : "Connect";
    const blocked = aim.id === "actuator" && journey.trips.actuator && journey.motorBlocked;
    setText(lever, blocked ? "Reset blocked · Check snow and wind" : "E · " + op + " " + aim.label);
  }
  if(reclining)setText(lever,"E · Stand up");
  const bank=buriedCell();
  shovelButton.hidden=!bank;
  if(bank) {
    lever.hidden=true;
    setText(shovelButton,shovelHeld ? "Shoveling · "+Math.ceil(footing(craft.snow.deposits,bank)*100)+" cm"
      : touchLayout() ? "Hold · Shovel snow" : "Hold E · Shovel snow");
  }
  climate.root.visible = !compact;
  if (compact) {
    for (const obj of [vehicle,camera,dome,diffuser]) obj.position.add(vanOffset);
  }
  for(const r of cctv.receivers)r.monitor.visible=!compact;
  cctv.update();
  el("cameras").hidden=compact;
  const nearMonitor=!compact && !overview && (cabUI.seated || (d===0 && z<-7.5 && x<.5 && x>=-3.5));
  const feeds=cctv.pending(camera,nearMonitor,movedThisFrame || (blendSeat>0 && blendSeat<1));
  function captureFeeds(){
    for(const r of feeds){
      sky(world.clock.hour,r.lens,weather,0,roadRotation);
      cctv.capture(r,renderer,scene);
    }
  }
  if(cctv.panel.open)captureFeeds();
  else if(feeds.length){
    // Reveal the upper decks only for the monitor pass, then restore the cab view.
    const visible=levels.map(level=>level.visible);
    const upper=[canopy,arrays.root,cockpit.walls.greenhouseDoor,rear.base,rear.top];
    const state=upper.map(obj=>obj.visible);
    levels.forEach((level,i)=>level.visible=i<levelCount(structure.plan) || (i===roofDeck && factoryBody(structure.plan)));
    upper.forEach(obj=>obj.visible=factoryBody(structure.plan));
    chickens.render(levels);
    dogs.visibility(levels);
    crew.visibility(levels,camera);
    cockpit.walls.update(craft.doors,true);
    captureFeeds();
    levels.forEach((level,i)=>level.visible=visible[i]);
    upper.forEach((obj,i)=>obj.visible=state[i]);
    chickens.render(levels);
    dogs.visibility(levels);
    crew.visibility(levels,camera);
    cockpit.walls.update(craft.doors,details.visible);
    sky(world.clock.hour,camera,weather,T.MathUtils.lerp(focusDistance,1.25,blendSeat),roadRotation);
  }
  if(cctv.panel.open)cctv.present(renderer,camera.aspect);
  else renderer.render(scene, camera);
  if (compact) {
    for (const obj of [vehicle,camera,dome,diffuser]) {
      obj.position.sub(vanOffset);
      obj.updateMatrixWorld(true);
    }
  }
  drawGrab(renderer,camera.aspect,reducedMotion.matches,camera);
  const patio = d === 0 && z <= -7.5 && x >= 0.5 && x < 4.5;
  const inCab = d === 0 && z <= -7.5 && x >= -3.5 && x < 0.5;
  mixer?.radio(radio.reception,radio.sound,{
    x:actor.position.x, y:cabUI.seated ? 1.24 : y+1.35, z:actor.position.z,
    rightX:camera.matrixWorld.elements[0], rightZ:camera.matrixWorld.elements[2],
  },cockpit.speaker,inCab,craft.doors.leaves);
  chickens.listen(listener);
  crew.listen(listener);
  mixer?.update(journey, weather, walker, !shelter.indoors.value, inCab, listener, zombies.voices);
  breakers.hidden = !inEngineering();
  if (electrical.panel.open) electrical.update();
  const link = walker.route ?? passage(player, structure.plan);
  if (action.hidden !== (overview || !link)) action.hidden = overview || !link;
  const custom = customPassages(player, structure.plan);
  const choices = custom.length ? custom : z < 0 ? frontPassages(player) : rearPassages(player);
  const flight = walker.route?.direction;
  if (flight || choices.length) {
    setText(action, flight ? (flight.x ? "← / →  Climb" : "↑ / ↓  Climb")
      : choices.map(({ direction: dir, sign, end }) => {
          const arrow = dir.x ? (dir.x > 0 ? "→" : "←") : (dir.z > 0 ? "↓" : "↑");
          if (end.deck === -2 && (journey.speed || journey.stairLift)) return "Road stairs raised";
          if (z <= -10.5) return arrow + (end.deck === -2 ? " Road" : end.deck === 0 ? " Patio" : " Landing");
          return arrow + (sign < 0 ? " Ascend" : " Descend");
        }).join(" · "));
  }
  else if (link && !walker.route && destinations(player, stairsFor(structure.plan)).length === 2)
    setText(action, "↑ Greenhouse · ↓ Cockpit");
  else if (link)
    setText(
      action,
      walker.route
        ? "↑ / ↓  Climb"
        : (link.sign < 0 ? "↑  " : "↓  ") +
              (decks[link.end.deck] ?? "Wheel gangway"),
    );
  if (eyes && link) setText(action, "Follow the stairs to climb");
  const depth = footing(craft.snow.deposits,walker.snowPosition);
  const pace = snowPace(depth);
  const location = tractor && overview ? "Hitch · "+Math.round(Math.abs(journey.trailerAngle)*180/Math.PI)+"°"
    : onTrailer ? "Trailer" : frontFlight ? "Front stairs"
    : insideFlight && Number.isInteger(walker.route!.start.deck) && Number.isInteger(walker.route!.end.deck) ? "Stairs"
    : insideFlight || (!Number.isInteger(d) && d < 2) ? "Switchback"
    : below ? (z < -9.5 ? "Service landing" : z < -7.5 ? "Engineering" : z < 2.5 ? "Service gangway" : "Motor catwalk")
    : flight || (d > 2 && d < roofDeck) ? "Rear stairs"
    : d === 2 && z >= 7.5 ? "Rear gangway"
    : d === -2
        ? "Interstate"
        : patio
          ? "01 / Patio"
          : inCab
            ? "01 / Cab"
            : d === -1
              ? "Wheel gangway"
              : "0" + (d + 1) + " / " + (tractor ? "Sleeper cab" : compact ? "Camper van" : walker.side ? "Catwalk" : decks[d]);
  setText(status, journey.blocked && journey.clearance ? "Low bridge · "+journey.clearance.toFixed(1)+" m" : !pace ? "Blocked · "+Math.floor(depth*100)+" cm snow" :
    walker.snowBlocked || bank ? "Snow blocks path" :
    location + (overview ? "" : " · " + formatTemp(degrees, 0)) + (pace<1 ? " · "+Math.floor(depth*100)+" cm snow" : ""));
  const nearby = cabUI.focusedDoor ?? nearbyDoor();
  localLock.hidden = nearby?.mode !== "Manual";
  if (nearby) {
    setText(localLock,craft.doors.title(nearby)+" door · "+(nearby === facedDoor() ? "E " : "O ")+
      (nearby.manualOpen ? "Close" : "Open"));
  }
  if (touchLayout()) updatePrompts(nearby);
  controls.classList.toggle("looking",eyes);
  const help = overview || cabUI.seated
    ? ""
    : eyes ? mouseLocked() ? "Esc to release mouse · F for top down"
      : hoverLook ? "Move mouse to look · F for top down"
      : "Click to capture mouse · Drag on touch · F for top down"
    : insideFlight || custom.length ? "Follow the arrows to climb or descend"
    : d === roofDeck ? "↑ Twin flak at bow · Quad AA midway"
    : d === 1 ? "Twin turrets · Both front corners"
    : d >= 2 && z >= 7.5
      ? "Roof  ↓ → ↑　·　Greenhouse  ↓ ← ↑"
    : tractor && d===-2 ? onTrailer ? "Exit down the rear steps" : "Walk beside the trailer to the rear steps · Return through either cab door"
    : compact && d === -2 ? "Walk to either cab step · Move toward the door to board"
    : compact && inCab ? journey.canToggleSteps ? "Walk left or right through a cab door to exit" : "Park and disengage autopilot to exit"
    : d === -2 && !walker.route ? "↓ Return to stairs　·　→ Climb"
    : below && z > -10.5 ? "↑ Front stairs　·　↓ Rear motors"
    : walker.offboard || below || frontFlight
      ? "← Road　·　↓ Engineering at midpoint　·　→ Patio"
      : d === 0 && x >= 4.5 && z <= -7.5
        ? "↑ Patio · ← Along starboard gangway"
      : patio
        ? z >= -8.5 ? "→ Starboard gangway · ← Cab" : "↑ Striped landing · ← Descend · → Patio"
        : inCab
          ? "Face a station or tap it · E to interact"
          : d === -1
            ? "← → Walk beside wheels　·　↑ Climb on stripes"
            : walker.side
              ? "← → Walk along rail　·　↑ Enter doorway"
              : compact ? "WASD · Walk to cab · E to interact · P crew · F7 pets" : "WASD · Follow stair arrows · P crew · F7 pets";
  if (footer.hidden !== overview) footer.hidden = overview;
  if (footer.textContent !== help) footer.textContent = help;
  const percent = Math.round(walker.stamina * 100);
  if (stamina.value !== percent) stamina.value = percent;
  if (stamina.classList.contains("tired") !== walker.exhausted)
    stamina.classList.toggle("tired", walker.exhausted);
  setText(el("effort"), walker.exhausted ? "Restoring" : walker.running ? "Running" : "Stamina");
  setText(runButton, runEnabled ? "Run on" : touchLayout() ? "Run" : "Run · Shift");
  const minutes = Math.floor(world.clock.hour * 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  setText(
    el("clock"),
    "DAY " +
      world.clock.day +
      "   " +
      pad(Math.floor(minutes / 60)) +
      ":" +
      pad(minutes % 60),
  );
  setText(el("state"), journey.faultAlert ? journey.faultAlert + " · Engineering" : journey.state);
  setText(el("charge"), journey.infinitePower ? "∞" : journey.batteryLabel + "%");
  el("fill").style.transform = "scaleX(" + journey.charge / 100 + ")";
  setText(el("pilot"), journey.autopilot ? "Autopilot on" : "Autopilot off");
  setText(el("perspective"), eyes ? "Top down" : "First person");
  setText(el("view"), overview ? "Walk" : tractor ? "Semi view" : compact ? "Van view" : "Truck view");
  setText(el("cameraLabel"), overview ? "Truck" : eyes ? "1st" : "Top");
  setText(el("time"), fast ? "Time ×8" : "Time ×1");
  if (el("time").getAttribute("aria-pressed") !== String(fast))
    el("time").setAttribute("aria-pressed", String(fast));
  setText(
    el("hint"),
    "Solar +"+journey.generationKW.toFixed(1)+" kW"+(journey.snowCover>=.005 ? " · Snow "+Math.round(journey.snowCover*100)+"%" : ""),
  );
  setText(
    speed,
    roadSpeed(journey.speed) + "  ·  " +
      (journey.odometer * 0.0018).toFixed(2) +
      " km · "+journey.driveKW.toFixed(1)+" kW",
  );
}
let renderedOverview: boolean | undefined;
let last = performance.now(),
  carry = 0;
function applyLayout(plan:Layout){
  standUp();
  if(!isSemi(plan) || !isSemi(structure.plan)) journey.trailerAngle=0;
  structure.install(plan);
  if (isVan(structure.plan)) {
    journey.stepsRequestedUp = true;
    journey.stairLift = 1;
  }
  hull = envelope(plan);
  crew.release();
  habitat.rebuild();
  chickens.rebuild();
  penFights=[];
  cctv.reset();
  dogs.pack.reset(dogs.pack.save());
  crew.crew.reset(crew.crew.save());
  for (let i = -1; i < 3; i++) {
    const old = i === -1 ? truck.engineering : levels[i];
    const parent = i === -1 ? shell : vehicle;
    parent.remove(old);
    disposeDeck(old);
    const next = i === -1 ? finishDeck(-1, structure.plan) : deck(i, structure.plan);
    next.traverse(obj=>{
      if(obj instanceof T.Mesh)obj.castShadow=obj.receiveShadow=true;
    });
    if (i === -1) truck.engineering = next;
    else levels[i] = next;
    shelter.install(next);
    parent.add(next);
  }
}
if(mappedRoad?.preload) await mappedRoad.preload(journey);
const startVehicle=atlas ? "homeship" : new URLSearchParams(location.search).get("vehicle");
if(startVehicle==="van" || startVehicle==="semi"){
  applyLayout(startVehicle==="semi" ? semiLayout() : camperVan());
  Object.assign(player,{x:0,z:-7,deck:0});
  journey.lateral=laneCenter(journey.street,journey.distance);
}
if(departure){
  introSeconds=null;
  const route=await requestDestination(journey,true,departure.goal)
    .catch(error=>console.warn("Trip unavailable",error));
  if(!route) journey.command("stop");
}
const management=menu(new LocalStore(),walker,
  ()=>capture(journey,walker,weather,{overview,fast,run:runEnabled,ammo:arsenal.save(),...cabUI.settings()},dogs.pack.save(),chickens.save(),crew.crew.save()),
  save=>{
    introSeconds = null;
    applyLayout(save.layout);
    clearRoute(journey);
    const {hour,day,...driving}=save.journey;
    Object.assign(world.clock,{hour,day});
    Object.assign(journey,driving);
    journey.infinitePower=infinitePower.checked;
    habitat.rebuild();
    if(journey.destinationRoad>=0 && journey.destinationBeatty!==beatty) {
      clearRoute(journey);
      journey.command("stop");
    }
    if(mappedRoad?.preload) restoreDestination(journey,mappedRoad.preload(journey));
    if (!beatty) Object.assign(journey,{airportRoad:false,street:0,turnStart:0,spurOrigin:0,longitudinal:0});
    weather.clearBoltTails();
    const {snow,...climate}=save.weather;
    craft.snow.restore(snow);
    Object.assign(weather,climate);
    crew.release();
    chickens.restore(save.flock);
    dogs.restore(save.dogs,weather.strike);
    crew.restore(save.crew);
    weather.refresh(world.clock.hour,journey.distance*1.8);
    world.clock.dayLength=weather.local.hours;
    journey.setSun(weather.local,sectionCover(craft.snow.deposits, panelSnow));
    Object.assign(player,save.player);
    walker.route=save.route??undefined;
    walker.stamina=save.stamina;
    walker.exhausted=save.exhausted;
    walker.recoveryDelay=save.recoveryDelay;
    craft.doors.setAuto(save.autoDoors);
    for (const door of craft.doors.leaves) door.manualOpen = save.openDoors.includes(door.name);
    walker.resetInput();
    walkControls.reset();
    craft.doors.settle([walker.doorPosition]);
    side=sideTarget=walker.side;
    firstPerson = false;
    overview=save.settings.overview;
    fast=save.settings.fast;
    runEnabled=save.settings.run;
    runButton.setAttribute("aria-pressed",String(runEnabled));
    cabUI.restore(save.settings);
    arsenal.restore(save.settings.ammo);
    flares.clear();
    seatBlend=Number(cabUI.seated);
    actor.rotation.y=0;
    phase=0;
    viewportChanged=true;
  },plan=>send({do:"layout",plan}),()=>{
    introSeconds = null;
    keys.clear();
    stick.cancel();
    guns.leave();
    cabUI.pause();
    describeJourney();
  },()=>lab.open(),()=>enemyPanel.open(),buildView(renderer,scene,vehicle,
    [body,cockpit.root,cockpit.walls.serviceDoor,details],shell,lampsGroup,cockpit.walls.sideDoors,van,semi,cockpit.root,cockpit.truckOnly));
// The touch layout moves occasional controls and readings into the menu.
function describeJourney() {
  setText(el("quickStatus"), [speed.textContent,el("pilot").textContent,el("hint").textContent,weatherReport()].join("\n"));
  setText(el("quickTime"), fast ? "Time ×8" : "Time ×1");
}
el("quickTime").onclick = () => { fast = !fast; describeJourney(); };
for (const [id,source] of [["quickPets","pets"],["quickCrew","crew"]])
  el(id).onclick = () => { management.close(); el(source).click(); };
management.onclose=()=>{keys.clear();viewportChanged=true;last=performance.now()};
const stats=new FrameStats();
Object.assign(window,{
  gamePerf(reset=false) {
    if(reset) stats.reset();
    return {...stats.snapshot(), width:canvas.width, height:canvas.height,
      view:overview ? "truck" : firstPerson ? "first person" : "top down",
      weather:weather.local.type, gameRate:fast ? 8 : 1, climateRate:lab.rate()};
  }
});
document.addEventListener("visibilitychange",()=>stats.pause());
last=performance.now();
renderer.setAnimationLoop((now) => {
  if ((mouseLocked() || hoverLook) && !canLook()) releaseMouse();
  if(management.open){stats.pause();last=now;carry=0;return;}
  const elapsed = Math.max(0, (now - last) / 1000);
  broadcastTime += elapsed;
  // Start on the first rendered frame and keep camera timing independent of simulation speed.
  if (introSeconds !== null && renderedOverview !== undefined) {
    introSeconds += elapsed;
    if (introSeconds >= introDuration || reducedMotion.matches) {
      introSeconds = null;
    }
  }
  carry += Math.min(0.15, (now - last) / 1000);
  last = now;
  // The sun and all animated geometry advance only on simulation ticks.
  // Keep the previous canvas (including shadows) between identical frames.
  const ticks=ticksDue(carry);
  if (ticks === 0 && !viewportChanged && overview === renderedOverview) return;
  stats.begin();
  movedThisFrame=false;
  renderer.info.reset();
  const start=performance.now();
  for(let i=0;i<ticks;i++){
    step(tickSeconds);
    carry -= tickSeconds;
  }
  supply(journey.effective, journey.enabled, station.rx.online, journey.bus.auxiliary);
  ptz.setPower(journey.auxiliaryFeed("cameras"));
  radioBeacon.color.setHex(journey.auxiliaryFeed("radio")?0xff482a:0x3a1610);
  station.update(journey.distance*1.8);
  if(radio.update(cabUI.channel,journey.distance*1.8,station.rx.online.radio,world.clock.hour,broadcastTime,journey.switches.radio)) cockpit.radioMap.needsUpdate=true;
  const rotation=station.rx.rotation;
  cctv.weatherAlert(rotation?tornadoTarget(rotation,journey.distance*1.8,weather.local.funnel):undefined);
  const tornado=!!rotation;
  const intensity=lamp.update(tornado,now/1000,reducedMotion.matches);
  mixer?.tornadoAlarm(intensity>0);
  radarClear.disabled=!intensity;
  radarClear.hidden=!intensity;
  const caption=tornado && !intensity ? "Warning acknowledged" : "Clear siren & light";
  if(radarClear.textContent!==caption) radarClear.textContent=caption;
  redLight.intensity=intensity*3.8;
  beacon.material.color.setHex(0x500b0b).lerp(lampOn,intensity);
  lampSwitch.hidden=!intensity;
  const drawing=performance.now();
  render();
  const {calls,triangles}=renderer.info.render;
  stats.record(now,drawing-start,performance.now()-drawing,calls,triangles);
  renderedOverview = overview;
  viewportChanged = false;
});
