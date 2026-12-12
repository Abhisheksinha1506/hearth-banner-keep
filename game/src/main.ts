// Boot + game orchestration: content data, scenario setup, input, loop,
// mission runtime, tribe AI, hint scripts, and screen flow (M8).
// Sim stays DOM-free; this file owns all DOM/canvas wiring.

import { World, TILE, seedFromQuery } from './sim/world';
import { loadData } from './core/data';
import { makeUnit, updateUnit, orderMove, type Unit } from './sim/unit';
import { makeSignpost, canPlace, buildingCenter, buildingSize, type Building } from './sim/building';
import { assignJob, updateJobs, unitSex, FOOD_PER_UNIT_PER_SEC, type JobContext } from './sim/jobs';
import { updateCombat } from './sim/combat';
import { makeResearch, researchTick, researchProgress, setFocusTrack, currentNodeCost, type ResearchState } from './sim/research';
import {
  availableRituals, castRitual, manaCapacity, manaCost, rituals,
  targetKind, tickZones, validTarget, worshipTick, zoneSpeedMult,
  type Particle, type Ritual, type Zone,
} from './sim/magic';
import { mulberry32 } from './core/rng';
import type { Job, Religion, Resources, FactionId, Stats, ResourceKind, BuildingDef } from './core/types';
import { ZERO_RESOURCES } from './core/types';
import { Renderer } from './render/renderer';
import { Engine } from './core/engine';
import { EventBus } from './core/events';
import {
  campaignList, campaignMissions, scenarioForMission, skirmishSpec, sandboxSpec,
  populateScenario, makeMissionState, missionTick,
  type MissionSpec, type MissionState,
} from './sim/mission';
import { makeAiBrains, makeAiBrain, aiTick } from './sim/ai';
import { showScreen, type ScreenHandlers, type EndStats } from './ui/screens';
import { serialize, deserialize } from './core/save';
import { restoreWorld, restoreUnits, restoreBuildings, restoreMission } from './sim/restore';

const MAP_W = 64, MAP_H = 64;
/** help-script "turn" units → seconds (original design; scripts are turn-based). */
const HINT_TURN_SECONDS = 0.15;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const hudEl = document.getElementById('hud') as HTMLDivElement;
const unitCardEl = document.getElementById('unitcard') as HTMLDivElement;
const selboxEl = document.getElementById('selbox') as HTMLDivElement;
const events = new EventBus();

const querySeed = seedFromQuery(location.search);
const data = loadData();
const renderer = new Renderer(canvas, window.innerWidth, window.innerHeight);

// ---- mutable game state (rebuilt per scenario) ----
let world = new World(MAP_W, MAP_H, querySeed, events);
let buildings: Building[] = [];
let units: Unit[] = [];
const selected = new Set<number>();
const factionRes: Record<FactionId, Resources> = {
  cromagnon: { ...ZERO_RESOURCES }, neanderthal: { ...ZERO_RESOURCES },
  saurian: { ...ZERO_RESOURCES }, wildlife: { ...ZERO_RESOURCES },
};
const researchByFaction: Record<FactionId, ResearchState> = {
  cromagnon: makeResearch(), neanderthal: makeResearch(), saurian: makeResearch(), wildlife: makeResearch(),
};
const aiBrains = makeAiBrains();
let playerFaction: FactionId = 'cromagnon';
let research = researchByFaction.cromagnon; // player alias (rebound per scenario)
let playerReligion: Religion = 'SKY';
let resources = factionRes.cromagnon;        // player alias (rebound per scenario)

let mission: MissionState | null = null;
let missionSpec: MissionSpec | null = null;
let simTime = 0;
let effectsOn = true; // fx toggle (✨ button / options)
const completedAnnounced = new Set<number>(); // buildings that already played build-finish sfx
const particles: Particle[] = [];
const zones: Zone[] = [];
let casting: Ritual | null = null;
const castRng = mulberry32(querySeed ^ 0xca57);
const birthRng = mulberry32(querySeed ^ 0xb17b);

// eggs in transit to hatch (saurian egg-capture)
interface PendingHatch { kind: string; faction: FactionId; pos: { x: number; y: number }; timer: number }
const pendingHatches: PendingHatch[] = [];
const EGG_HATCH_TIME = 25; // seconds — original design

// hint script state
let hintScript: { steps: { turn: number; text: string }[] } | null = null;
let nextHintIdx = 0;

// progression: which missions are done (localStorage)
const PROGRESS_KEY = 'dow_progress_v1';
function loadProgress(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}'); } catch { return {}; }
}
const progress = loadProgress();
function saveProgress(): void { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); }

// ================= scenario lifecycle =================

function buildingDefOf(kind: string) {
  return (data.entities.buildings as Record<string, BuildingDef>)[kind];
}

/** Full scenario reset: new world, populate, reset meta state. */
function startScenario(spec: MissionSpec): void {
  world = new World(MAP_W, MAP_H, spec.seed, events);
  buildings = []; units.length = 0;
  completedAnnounced.clear();
  selected.clear(); particles.length = 0; zones.length = 0; pendingHatches.length = 0;
  casting = null; placing = null; simTime = 0; nextHintIdx = 0;

  playerFaction = spec.playerFaction;
  playerReligion = (data.factions.factions as Record<string, { religion: Religion }>)[playerFaction].religion;
  for (const f of Object.keys(factionRes) as FactionId[]) {
    for (const k of Object.keys(ZERO_RESOURCES) as (keyof Resources)[]) factionRes[f][k] = 0;
    researchByFaction[f] = makeResearch();
  }
  research = researchByFaction[playerFaction];
  resources = factionRes[playerFaction];

  missionSpec = spec;
  mission = makeMissionState(spec); // sandbox specs use wipe-checks inside missionTick
  endScreenShown = false;

  const center = populateScenario(spec, mission, world, units, buildings, factionRes, researchByFaction);
  renderer.camera.x = center.x; renderer.camera.y = center.y;

  // hint script for this mission
  const scripts = data.helpScripts as unknown as Record<string, { steps: { turn: number; text: string }[] }>;
  hintScript = spec.helpScript ? scripts[spec.helpScript] ?? null : null;

  // rebuild dynamic UI for the new faction/religion
  rebuildMenus();
  showScreen('hud', { handlers });
  flashHint(`${spec.title} — ${spec.name}`);
}

/** Rebuild build/magic/research menus for the current player faction. */
function rebuildMenus(): void {
  buildEl.innerHTML = '<option value="">— pick —</option>';
  for (const kind of buildMenuKinds()) {
    const def = buildingDefOf(kind);
    if (!def) continue;
    const opt = document.createElement('option');
    opt.value = kind;
    opt.textContent = `${def.name} (${def.wood}w ${def.stone}s)`;
    buildEl.appendChild(opt);
  }
  magicEl.innerHTML = '<option value="">— pick —</option>';
  for (const r of availableRituals(playerReligion)) {
    const opt = document.createElement('option');
    opt.value = String(r.id);
    opt.textContent = `${r.name} (${manaCost(r)} mana)`;
    magicEl.appendChild(opt);
  }
  researchMenuEl.innerHTML = '<option value="">auto</option>';
  const tracks = data.research.tracks as unknown as Record<string, { name: string }>;
  for (const [id, t] of Object.entries(tracks)) {
    const opt = document.createElement('option');
    opt.value = id; opt.textContent = t.name;
    researchMenuEl.appendChild(opt);
  }
}

// ================= construction menu =================

const SHARED_BUILDINGS = [
  'campfire', 'yak_corral', 'bee_hive', 'wheat_field',
  'water_cistern', 'poison_cistern', 'medicine_cistern', 'tar_cistern',
  'earth_totem', 'death_totem', 'sky_totem',
  'rock_shrine', 'rock_idol', 'road', 'trench', 'wood_field',
];
const UNLOCK_REQUIRED: Record<string, string> = { road: 'unlockBuilding:road' };

function buildMenuKinds(): string[] {
  const f = (data.factions.factions as Record<string, { hut: string; carver: string; armory: string }>)[playerFaction];
  return [f.hut, f.carver, f.armory, ...SHARED_BUILDINGS];
}

let placing: string | null = null;
let lastMouse = { x: 0, y: 0 };

function placementState(kind: string, tx: number, ty: number): 'ok' | 'poor' | 'bad' {
  const unlock = UNLOCK_REQUIRED[kind];
  if (unlock && !research.unlocks[unlock]) return 'bad';
  if (!canPlace(world, buildings, kind, tx, ty)) return 'bad';
  const def = buildingDefOf(kind);
  if (def && (resources.wood < def.wood || resources.stone < def.stone)) return 'poor';
  return 'ok';
}

function ghostForMouse(): { kind: string; tx: number; ty: number; state: 'ok' | 'poor' | 'bad' } | null {
  if (!placing) return null;
  const w = renderer.camera.screenToWorld(lastMouse.x, lastMouse.y);
  const { w: bw, h: bh } = buildingSize(placing);
  const tx = Math.floor(w.x / TILE) - Math.floor(bw / 2);
  const ty = Math.floor(w.y / TILE) - Math.floor(bh / 2);
  return { kind: placing, tx, ty, state: placementState(placing, tx, ty) };
}

function confirmPlacement(wx: number, wy: number): void {
  if (!placing) return;
  const kind = placing;
  const def = buildingDefOf(kind);
  const markerDef = buildingDefOf('marker_post');
  if (!def || !markerDef) { placing = null; return; }
  const { w: bw, h: bh } = buildingSize(kind);
  const tx = Math.floor(wx / TILE) - Math.floor(bw / 2);
  const ty = Math.floor(wy / TILE) - Math.floor(bh / 2);
  if (placementState(kind, tx, ty) === 'bad') {
    flashHint('Cannot build there');
    audio.error();
    return;
  }
  buildings.push(makeSignpost(kind, def, markerDef, playerFaction, tx, ty));
  placing = null;
  audio.build();
  audio.playEvent('SOUND_PUT_SIGNPOST');
  flashHint(`Signpost placed — a Builder will construct the ${def.name}`);
}

// ================= magic =================

function statsFor(kind: string) {
  const e = data.entities as unknown as Record<string, Record<string, { str: number; spd?: number | null; smarts: number; spirit: number; armor: number }>>;
  const def = e.units?.[kind] ?? e.dinosaurs?.[kind] ?? e.wildlife?.[kind] ?? e.vehicles?.[kind];
  return def ? { str: def.str, spd: def.spd ?? 5, smarts: def.smarts, spirit: def.spirit, armor: def.armor } : undefined;
}

function spawnUnitAt(kind: string, faction: FactionId, pos: { x: number; y: number }): Unit {
  const stats = statsFor(kind) ?? { str: 4, spd: 5, smarts: 5, spirit: 4, armor: 0 };
  const u = makeUnit(kind, faction, pos, (stats.spd || 5) * 18, 4, stats);
  units.push(u);
  return u;
}

function removeBuildingAt(b: Building): void {
  const i = buildings.indexOf(b);
  if (i >= 0) buildings.splice(i, 1);
}

function burstAt(x: number, y: number, color: string, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = castRng() * Math.PI * 2, v = 140 * (0.3 + castRng() * 0.7);
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0, maxLife: 0.5 + castRng() * 0.4, color, size: 2 + castRng() * 3,
    });
  }
}

function castContext() {
  return {
    world, units, buildings, resources,
    simTime, rng: castRng, playerFaction, playerReligion, particles, zones,
    spawnUnit: spawnUnitAt, removeBuilding: removeBuildingAt,
  };
}

function spellGhost(): { x: number; y: number; radius: number; valid: boolean } | null {
  if (!casting) return null;
  const w = renderer.camera.screenToWorld(lastMouse.x, lastMouse.y);
  const tk = targetKind(casting);
  const radius = tk === 'area' ? 3 * TILE : tk === 'ground' ? TILE : 22;
  return { x: w.x, y: w.y, radius, valid: validTarget(casting, castContext(), w) };
}

function tryCast(wx: number, wy: number): void {
  if (!casting) return;
  const r = casting;
  const ctx = castContext();
  const cost = manaCost(r);
  const p = { x: wx, y: wy };
  if (resources.mana < cost) { flashHint(`Not enough mana (${resources.mana | 0}/${cost})`); audio.error(); return; }
  if (!validTarget(r, ctx, p)) { flashHint('Invalid target'); audio.error(); return; }
  resources.mana -= cost;
  if (mission) mission.stats.casts[r.name] = (mission.stats.casts[r.name] ?? 0) + 1;
  const msg = castRitual(r, ctx, p);
  flashHint(msg);
  audio.cast();
  audio.playEvent(`SOUND_RITUAL_${r.name.toUpperCase().replace(/[^A-Z]+/g, '_')}`);
  casting = null;
  magicEl.value = '';
}

// ================= breeding =================

function inheritStats(a: Stats, b: Stats): Stats {
  const roll = (x: number, y: number) => x + Math.floor(birthRng() * (Math.abs(y - x) + 1)) * Math.sign(y - x || 1);
  return {
    str: roll(a.str, b.str), spd: roll(a.spd, b.spd),
    smarts: roll(a.smarts, b.smarts), spirit: roll(a.spirit, b.spirit),
    armor: roll(a.armor, b.armor),
  };
}

function childKind(faction: FactionId, sex: 'male' | 'female'): string {
  const f = (data.factions.factions as Record<string, { maleUnit: string; femaleUnit: string }>)[faction];
  return sex === 'male' ? f.maleUnit : f.femaleUnit;
}

function spawnChild(a: Unit, b: Unit, at: { x: number; y: number }): Unit {
  const sex = birthRng() < 0.5 ? 'male' : 'female';
  const kind = childKind(a.faction, sex);
  const stats = inheritStats(a.stats, b.stats);
  const child = makeUnit(kind, a.faction,
    { x: at.x + (birthRng() - 0.5) * 24, y: at.y + (birthRng() - 0.5) * 24 },
    (stats.spd || 5) * 18, 4, stats);
  assignJob(child, 'thinker');
  units.push(child);
  audio.birth();
  return child;
}

/** Egg delivered to a nest → schedule hatch (saurian egg-capture, M8).
 *  T-Rex eggs only produce a T-Rex once Dinosaur Breeding research completes
 *  (research.json unlockUnit:trex — stated gating per wiki/06). */
function onEggDeliver(carrier: Unit, nest: Building): void {
  const rng = castRng;
  const rs = researchByFaction[carrier.faction];
  const trexUnlocked = !!rs.unlocks['unlockUnit:trex'];
  const raptorUnlocked = !!rs.unlocks['unlockUnit:raptor'];
  const pteroUnlocked = !!rs.unlocks['unlockUnit:pterodactyl'];
  const roll = rng();
  let kind = 'raptor';
  if (trexUnlocked && roll < 0.25) kind = 'trex';
  else if (pteroUnlocked && roll < 0.6) kind = 'pterodactyl';
  else if (!raptorUnlocked && !pteroUnlocked && !trexUnlocked) kind = 'raptor'; // base stock
  const c = buildingCenter(nest);
  pendingHatches.push({ kind, faction: carrier.faction, pos: { x: c.x, y: c.y + 20 }, timer: EGG_HATCH_TIME });
  if (carrier.faction === playerFaction) {
    if (mission) mission.stats.eggsDelivered++;
    flashHint(`Egg delivered — a ${kind} will hatch soon`);
    audio.playEvent('SOUND_EGGHATCH');
  }
}

function makeParents(sel: Unit[]): void {
  for (const u of sel) {
    if (u.state.job === 'parent' && u.state.partnerId != null) continue;
    assignJob(u, 'parent');
    const sex = unitSex(u);
    if (sex === 'na') continue;
    const candidates = units.filter(x => x.alive && x.id !== u.id && x.faction === u.faction &&
      unitSex(x) !== 'na' && unitSex(x) !== sex);
    const partner = candidates.find(x => selected.has(x.id)) ??
      candidates.sort((p, q) =>
        (p.pos.x - u.pos.x) ** 2 + (p.pos.y - u.pos.y) ** 2 -
        (q.pos.x - u.pos.x) ** 2 - (q.pos.y - u.pos.y) ** 2)[0];
    if (!partner) continue;
    u.state.partnerId = partner.id;
    if (partner.state.job !== 'parent') assignJob(partner, 'parent');
    partner.state.partnerId = u.id;
  }
}

// ================= input =================

const keys = new Set<string>();
const PAN_SPEED = 600;
let panning = false, lastMX = 0, lastMY = 0;
let dragStart: { x: number; y: number } | null = null;
let dragRect: { x0: number; y0: number; x1: number; y1: number } | null = null;

function canvasPos(e: MouseEvent | WheelEvent): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function toWorld(p: { x: number; y: number }) { return renderer.camera.screenToWorld(p.x, p.y); }

canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  const p = canvasPos(e);
  if (e.button === 1 || e.button === 2) { panning = true; lastMX = e.clientX; lastMY = e.clientY; return; }
  if (e.button === 0) { dragStart = p; dragRect = { x0: p.x, y0: p.y, x1: p.x, y1: p.y }; }
});
window.addEventListener('mouseup', e => {
  if (panning) { panning = false; return; }
  if (e.button !== 0 || !dragStart || !dragRect) return;
  const p = canvasPos(e as MouseEvent);
  dragRect.x1 = p.x; dragRect.y1 = p.y;
  const w0 = toWorld({ x: dragRect.x0, y: dragRect.y0 });
  const w1 = toWorld({ x: dragRect.x1, y: dragRect.y1 });
  const minX = Math.min(w0.x, w1.x), maxX = Math.max(w0.x, w1.x);
  const minY = Math.min(w0.y, w1.y), maxY = Math.max(w0.y, w1.y);
  const isClick = Math.hypot(p.x - dragStart.x, p.y - dragStart.y) < 6;

  if (isClick && casting) {
    tryCast(w0.x, w0.y);
  } else if (isClick && placing) {
    confirmPlacement(w0.x, w0.y);
  } else if (isClick) {
    handleClick(w0, e.shiftKey);
  } else {
    selected.clear();
    for (const u of units) {
      if (u.alive && u.faction === playerFaction &&
          u.pos.x >= minX && u.pos.x <= maxX && u.pos.y >= minY && u.pos.y <= maxY) {
        selected.add(u.id);
      }
    }
  }
  dragStart = null;
});
window.addEventListener('mousemove', e => {
  lastMouse = canvasPos(e);
  if (panning) {
    const dx = e.clientX - lastMX, dy = e.clientY - lastMY;
    lastMX = e.clientX; lastMY = e.clientY;
    renderer.camera.pan(dx, dy);
    return;
  }
  if (dragStart && dragRect) {
    const p = canvasPos(e);
    dragRect.x1 = p.x; dragRect.y1 = p.y;
    const r = canvas.getBoundingClientRect();
    const x = Math.min(dragRect.x0, dragRect.x1), y = Math.min(dragRect.y0, dragRect.y1);
    const w = Math.abs(dragRect.x1 - dragRect.x0), h = Math.abs(dragRect.y1 - dragRect.y0);
    selboxEl.style.display = 'block';
    selboxEl.style.left = `${x + r.left}px`; selboxEl.style.top = `${y + r.top}px`;
    selboxEl.style.width = `${w}px`; selboxEl.style.height = `${h}px`;
  }
});
window.addEventListener('mouseup', () => { selboxEl.style.display = 'none'; });

function handleClick(w: { x: number; y: number }, additive: boolean): void {
  const u = unitAtWorld(w.x, w.y);
  if (u && u.faction === playerFaction) {
    if (!additive) selected.clear();
    selected.add(u.id);
    audio.select();
    audio.startMusic();
    return;
  }
  const node = nodeAtWorld(w.x, w.y);
  if (node && !additive) {
    const gatherers = selectedUnits().filter(x => x.state.job === 'gatherer');
    if (gatherers.length) {
      const kind = node.kind === 'tree' ? 'wood' : node.kind === 'rock' ? 'stone' : node.kind;
      issueGatherOrder(kind);
      return;
    }
  }
  if (!additive) selected.clear();
}

canvas.addEventListener('click', e => {
  if (e.button === 2 && (placing || casting)) {
    placing = null; casting = null;
    flashHint('Cancelled');
    return;
  }
  if (e.button !== 2) return;
  const p = canvasPos(e);
  const w = toWorld(p);
  const targets = selectedUnits();
  if (!targets.length) return;
  for (const u of targets) orderMove(u, world, w);
  audio.move();
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const p = canvasPos(e);
  renderer.camera.zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y, world);
}, { passive: false });
window.addEventListener('keydown', e => {
  keys.add(e.key.toLowerCase());
  if (e.key === ' ') { engine.togglePause(); e.preventDefault(); }
  if (e.key === '+' || e.key === '=') engine.setSpeed(2);
  if (e.key === '-') engine.setSpeed(0.5);
  if (e.key === 'Escape') { selected.clear(); placing = null; casting = null; }
  if (e.key === 'F1') { e.preventDefault(); toggleHelp(); }
  if (e.key === 'F6') { e.preventDefault(); saveGame('quick'); }
  if (e.key === 'F7') { e.preventDefault(); loadGame('quick'); }
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('resize', () => renderer.resize(window.innerWidth, window.innerHeight));
window.addEventListener('dow:volume', (e) => audio.setVolume(((e as CustomEvent).detail as number) / 100));
window.addEventListener('dow:speedcycle', () => {
  engine.setSpeed(engine.speed === 1 ? 2 : engine.speed === 2 ? 0.5 : 1);
});
window.addEventListener('dow:effects', (e) => setEffectsOn((e as CustomEvent).detail as boolean));

function setEffectsOn(on: boolean): void {
  effectsOn = on;
  const b = document.getElementById('fxbtn');
  if (b) { b.textContent = on ? '✨' : '✖'; b.title = on ? 'Effects: on' : 'Effects: off'; }
}

// quick-save/load buttons + keys (F6/F7)
document.getElementById('savebtn')!.onclick = () => saveGame('quick');
document.getElementById('loadbtn')!.onclick = () => loadGame('quick');
document.getElementById('fxbtn')!.onclick = () => setEffectsOn(!effectsOn);

// ambient music starts on the first real gesture
canvas.addEventListener('mousedown', () => audio.startMusic(), { once: true });

// ---- selection helpers ----
function unitAtWorld(wx: number, wy: number): Unit | null {
  let best: Unit | null = null, bd = 18 * 18;
  for (const u of units) {
    if (!u.alive) continue;
    const d = (u.pos.x - wx) ** 2 + (u.pos.y - wy) ** 2;
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}
function nodeAtWorld(wx: number, wy: number) {
  const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
  return world.nodes.find(n => n.x === tx && n.y === ty && n.amount > 0) ?? null;
}
function selectedUnits(): Unit[] {
  return units.filter(u => u.alive && selected.has(u.id));
}
function issueGatherOrder(kind: ResourceKind): void {
  for (const u of selectedUnits()) {
    if (u.state.job === 'gatherer') u.state.gatherKind = kind;
  }
  audio.gather();
}

// ================= UI wiring =================

const JOB_BUTTONS: { job: Job; label: string; hint: string }[] = [
  { job: 'gatherer', label: '⛏ Gatherer', hint: 'Harvests wood/stone/food/gold — pick a resource below, then click a node' },
  { job: 'builder', label: '🔨 Builder', hint: 'Constructs signposted buildings' },
  { job: 'warrior', label: '⚔ Warrior', hint: 'Fights enemies' },
  { job: 'thinker', label: '📜 Thinker', hint: 'Researches at the Campfire' },
  { job: 'worshipper', label: '🙏 Worshipper', hint: 'Prays at religious buildings for mana' },
  { job: 'parent', label: '👶 Parent', hint: 'Breeds new tribesfolk at huts' },
];
const GATHER_BUTTONS: { kind: ResourceKind; label: string }[] = [
  { kind: 'wood', label: '🪵 Wood' }, { kind: 'stone', label: '🪨 Stone' }, { kind: 'food', label: '🍖 Food' },
  { kind: 'gold', label: '🪙 Gold' }, { kind: 'silver', label: '🥈 Silver' }, { kind: 'bone', label: '🦴 Bone' },
  { kind: 'egg', label: '🥚 Egg' },
];

const jobsEl = document.getElementById('jobs') as HTMLDivElement;
const gatherEl = document.getElementById('gather') as HTMLDivElement;
const hintEl = document.getElementById('hint') as HTMLDivElement;
const buildEl = document.getElementById('buildmenu') as HTMLSelectElement;
const magicEl = document.getElementById('magicmenu') as HTMLSelectElement;
const researchMenuEl = document.getElementById('researchmenu') as HTMLSelectElement;

buildEl.addEventListener('change', () => {
  placing = buildEl.value || null;
  if (placing) flashHint(`Placing ${buildingDefOf(placing)?.name} — click terrain to drop a signpost (right-click/Esc cancels)`);
});
magicEl.addEventListener('change', () => {
  const r = rituals().find(x => x.id === Number(magicEl.value));
  if (!r) return;
  casting = r;
  placing = null;
  flashHint(`Casting ${r.name} — click a target (right-click/Esc cancels)`);
});
researchMenuEl.addEventListener('change', () => {
  setFocusTrack(research, researchMenuEl.value || null);
  flashHint(researchMenuEl.value ? `Research focus: ${researchMenuEl.selectedOptions[0]?.textContent}` : 'Research: auto (next in branch)');
});

for (const { job, label, hint } of JOB_BUTTONS) {
  const b = document.createElement('button');
  b.textContent = label; b.title = hint; b.dataset.job = job;
  b.onclick = () => {
    const targets = selectedUnits();
    if (job === 'parent') makeParents(targets);
    else for (const u of targets) assignJob(u, job);
    flashHint(hint);
  };
  jobsEl.appendChild(b);
}
for (const { kind, label } of GATHER_BUTTONS) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => { issueGatherOrder(kind); flashHint(`Gather ${kind}: gatherers head to the nearest ${kind} node`); };
  gatherEl.appendChild(b);
}

let hintTimer = 0;
function flashHint(text: string): void {
  hintEl.textContent = text;
  hintTimer = performance.now() + 6000;
}
function toggleHelp(): void {
  showScreen('help', { handlers });
}

// ================= audio (M9 synth — wired now for events) =================
import { GameAudio } from './audio/sfx';
const audio = new GameAudio();

// ================= screen flow =================

let skirmishFaction: FactionId = 'cromagnon';
let skirmishEnemy: FactionId = 'neanderthal';
let skirmishSeed = 1;
let pendingCampaign = '';
let pendingMissionId = '';
let endScreenShown = false;

const handlers: ScreenHandlers = {
  onNewGame: () => showScreen('campaign', { handlers, campaigns: campaignList() }),
  onSkirmish: () => {
    // faction/enemy pick via prompt-free cycle: use selects injected quickly
    showScreen('campaign', { handlers, campaigns: [
      { id: 'sk_cromagnon', title: 'Skirmish — Cro-Magnon', faction: 'cromagnon', difficulty: 'medium', count: 1 },
      { id: 'sk_neanderthal', title: 'Skirmish — Neanderthal', faction: 'neanderthal', difficulty: 'medium', count: 1 },
      { id: 'sk_saurian', title: 'Skirmish — Saurian', faction: 'saurian', difficulty: 'medium', count: 1 },
    ] });
  },
  onContinue: () => {
    // resume last sandbox scenario
    startScenario(sandboxSpec(playerFaction, querySeed));
  },
  onCampaign: (id) => {
    if (id.startsWith('sk_')) {
      skirmishFaction = id.slice(3) as FactionId;
      skirmishEnemy = skirmishFaction === 'cromagnon' ? 'neanderthal' : 'cromagnon';
      pendingCampaign = 'skirmish';
      showScreen('missions', { handlers, missions: [{
        campaignId: 'skirmish', missionId: `vs_${skirmishEnemy}`, title: 'Skirmish', name: `vs ${skirmishEnemy} (seed ${skirmishSeed})`, done: false,
      }] });
      return;
    }
    pendingCampaign = id;
    showScreen('missions', {
      handlers,
      missions: campaignMissions(id).map(m => ({
        campaignId: id, missionId: m.id, title: m.name, name: '', done: !!progress[`${id}/${m.id}`],
      })),
    });
  },
  onMission: (campaignId, missionId) => {
    const spec = campaignId === 'skirmish'
      ? skirmishSpec(skirmishFaction, skirmishSeed, skirmishEnemy)
      : scenarioForMission(campaignId, missionId);
    if (!spec) return;
    pendingCampaign = campaignId; pendingMissionId = missionId;
    showScreen('briefing', {
      handlers, missions: campaignMissions(campaignId === 'skirmish' ? pendingCampaign : campaignId).map(m => ({
        campaignId, missionId: m.id, title: m.name, name: '', done: false,
      })),
      briefing: {
        title: spec.title, name: spec.name, objective: spec.objective,
        synopsis: spec.synopsis, playerFaction: spec.playerFaction,
      },
      objectiveLines: spec.objectives.map(o => o.label),
    });
    // stash spec on the button handler via closure
    pendingSpec = spec;
  },
  onStartMission: () => { if (pendingSpec) startScenario(pendingSpec); },
  onEndAction: (action) => {
    if (action === 'gloat') {
      // "Gloat — keep playing": mission stays won; only a wipe ends it.
      if (mission) mission.gloated = true;
      endScreenShown = false;
      showScreen('hud', { handlers });
      return;
    }
    if (action === 'retry' && pendingSpec) { startScenario(pendingSpec); return; }
    if (action === 'next' && pendingCampaign && pendingMissionId) {
      const ms = campaignMissions(pendingCampaign);
      const i = ms.findIndex(m => m.id === pendingMissionId);
      if (i >= 0 && i + 1 < ms.length) {
        const spec = scenarioForMission(pendingCampaign, ms[i + 1].id);
        if (spec) { pendingMissionId = ms[i + 1].id; pendingSpec = spec; startScenario(spec); return; }
      }
    }
    showScreen('campaign', { handlers, campaigns: campaignList() });
  },
  onHelp: () => showScreen('help', { handlers }),
  onOptions: () => showScreen('options', { handlers }),
  onCredits: () => showScreen('credits', { handlers }),
  onSave: () => saveGame('quick'),
  onLoad: () => loadGame('quick'),
};
let pendingSpec: MissionSpec | null = null;

// ================= save / load (M9) =================

const SAVE_PREFIX = 'dow_save_';

function saveGame(slot: string): void {
  try {
    const data = serialize(world, units, buildings, factionRes, researchByFaction,
      missionSpec, mission, simTime, playerFaction);
    localStorage.setItem(SAVE_PREFIX + slot, JSON.stringify(data));
    flashHint(`Game saved (${slot})`);
  } catch (e) {
    flashHint(`Save failed: ${(e as Error).message}`);
  }
}

function loadGame(slot: string): void {
  try {
    const raw = localStorage.getItem(SAVE_PREFIX + slot);
    if (!raw) { flashHint('No save found'); return; }
    const save = deserialize(raw);
    world = restoreWorld(save, events);
    units = restoreUnits(save);
    buildings = restoreBuildings(save);
    for (const f of Object.keys(factionRes) as FactionId[]) {
      Object.assign(factionRes[f], save.factionRes[f]);
      Object.assign(researchByFaction[f], save.research[f]);
    }
    const { spec, state } = restoreMission(save);
    missionSpec = spec; mission = state;
    playerFaction = save.playerFaction;
    playerReligion = (data.factions.factions as Record<string, { religion: Religion }>)[playerFaction].religion;
    research = researchByFaction[playerFaction];
    resources = factionRes[playerFaction];
    simTime = save.simTime;
    particles.length = 0; zones.length = 0; pendingHatches.length = 0;
    selected.clear(); casting = null; placing = null;
    endScreenShown = false; completedAnnounced.clear();
    // re-derive hint script + AI brains for the loaded mission
    const scripts = data.helpScripts as unknown as Record<string, { steps: { turn: number; text: string }[] }>;
    hintScript = missionSpec?.helpScript ? scripts[missionSpec.helpScript] ?? null : null;
    nextHintIdx = 0;
    for (const f of Object.keys(aiBrains) as FactionId[]) aiBrains[f] = makeAiBrain();
    rebuildMenus();
    const home = units.find(u => u.faction === playerFaction);
    if (home) { renderer.camera.x = home.pos.x; renderer.camera.y = home.pos.y; }
    showScreen('hud', { handlers });
    flashHint('Game loaded');
  } catch (e) {
    flashHint(`Load failed: ${(e as Error).message}`);
  }
}

// ================= sim step =================

function step(dt: number): void {
  simTime += dt;
  const pan = PAN_SPEED * dt / renderer.camera.zoom;
  if (keys.has('w') || keys.has('arrowup')) renderer.camera.y -= pan;
  if (keys.has('s') || keys.has('arrowdown')) renderer.camera.y += pan;
  if (keys.has('a') || keys.has('arrowleft')) renderer.camera.x -= pan;
  if (keys.has('d') || keys.has('arrowright')) renderer.camera.x += pan;
  renderer.camera.clamp(world);

  // hint script: show next step when its turn-time arrives
  if (hintScript && nextHintIdx < hintScript.steps.length) {
    const step_ = hintScript.steps[nextHintIdx];
    if (simTime >= step_.turn * HINT_TURN_SECONDS) {
      flashHint(step_.text);
      nextHintIdx++;
    }
  }

  // Economy per tribe faction (wildlife excluded — no economy).
  const FOOD_BONUS: Record<string, string> = {
    wheat_field: 'wheatFoodBonus', yak_corral: 'yakFoodBonus', bee_hive: 'beehiveFoodBonus',
  };
  for (const fac of ['cromagnon', 'neanderthal', 'saurian'] as FactionId[]) {
    const res = factionRes[fac];
    const pop = units.reduce((n, u) => n + (u.alive && u.faction === fac ? 1 : 0), 0);
    res.food = Math.max(0, res.food - pop * FOOD_PER_UNIT_PER_SEC * dt);
    for (const b of buildings) {
      if (b.faction === fac && b.complete && b.def.foodProduced) {
        const bonusKey = FOOD_BONUS[b.kind];
        const mult = bonusKey ? 1 + (researchByFaction[fac].bonuses[bonusKey] ?? 0) : 1;
        res.food += b.def.foodProduced * 0.05 * mult * dt;
      }
    }
  }

  // Tribe AI for every non-player faction with units on the map.
  for (const fac of ['cromagnon', 'neanderthal', 'saurian'] as FactionId[]) {
    if (fac === playerFaction) continue;
    if (!units.some(u => u.alive && u.faction === fac)) continue;
    aiTick(fac, world, units, buildings, factionRes[fac], researchByFaction[fac], aiBrains[fac], simTime);
  }

  // Research per faction.
  for (const fac of ['cromagnon', 'neanderthal', 'saurian'] as FactionId[]) {
    let thinkersAtFire = 0;
    for (const u of units) {
      if (!u.alive || u.faction !== fac || u.state.job !== 'thinker' || u.state.targetBuildingId == null) continue;
      const site = buildings.find(b => b.id === u.state.targetBuildingId && b.kind === 'campfire' && b.faction === fac);
      if (!site) continue;
      const c = buildingCenter(site);
      if (Math.hypot(u.pos.x - c.x, u.pos.y - c.y) < 60) thinkersAtFire++;
    }
    const rs = researchByFaction[fac];
    const completed = researchTick(rs, data, dt, thinkersAtFire, factionRes[fac]);
    if (completed && fac === playerFaction) { flashHint(`Research complete: ${completed}`); audio.research(); }
  }

  for (const u of units) worshipTick(u, buildings, factionRes[u.faction], dt);
  tickZones(zones, units, buildings, dt, simTime);

  const combat = updateCombat(units, buildings, dt, simTime,
    (fac, key) => researchByFaction[fac]?.bonuses[key] ?? 0);
  for (const dead of combat.deaths) {
    burstAt(dead.pos.x, dead.pos.y, '#a02828', 24);
    audio.death();
    audio.playEvent(dead.kind.startsWith('trex') || dead.kind.startsWith('raptor') || dead.kind.startsWith('pterodactyl')
      ? 'SOUND_REX_DEATH' : dead.faction === 'saurian' ? 'SOUND_SF_DEATH' : 'SOUND_NM_DEATH');
    if (mission && dead.faction !== playerFaction && dead.faction !== 'wildlife') mission.stats.kills++;
    if (mission && dead.faction === playerFaction) mission.stats.unitsLost++;
    world.addNode('bone', Math.floor(dead.pos.x / TILE), Math.floor(dead.pos.y / TILE),
      6 + Math.floor(castRng() * 8));
  }
  for (const bd of combat.buildingDeaths) {
    burstAt(buildingCenter(bd).x, buildingCenter(bd).y, '#8a6a4a', 40);
    audio.hit();
    if (mission && bd.faction === playerFaction) mission.stats.buildingsLost++;
  }

  // build-finish chime the first time each building reports complete
  for (const b of buildings) {
    if (b.complete && !completedAnnounced.has(b.id)) {
      completedAnnounced.add(b.id);
      audio.playEvent('SOUND_BUILD_FINISH');
    }
  }

  for (let i = buildings.length - 1; i >= 0; i--) {
    if (buildings[i].hp <= 0) buildings.splice(i, 1);
  }
  for (let i = units.length - 1; i >= 0; i--) {
    if (!units[i].alive) units.splice(i, 1);
  }

  // egg hatches
  for (let i = pendingHatches.length - 1; i >= 0; i--) {
    const h = pendingHatches[i];
    h.timer -= dt;
    if (h.timer <= 0) {
      pendingHatches.splice(i, 1);
      const d = spawnUnitAt(h.kind, h.faction, h.pos);
      assignJob(d, 'warrior');
      burstAt(h.pos.x, h.pos.y, '#c8a038', 30);
      audio.playEvent('SOUND_EGGHATCH');
      if (h.faction === playerFaction) flashHint(`A ${h.kind} has hatched!`);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt;
  }

  for (const u of units) {
    const ctx: JobContext = {
      units, research: researchByFaction[u.faction], onBirth: spawnChild, onEggDeliver,
    };
    updateJobs(u, world, buildings, factionRes[u.faction], dt, null, ctx);
    const slow = zoneSpeedMult(zones, u.pos.x, u.pos.y, simTime);
    updateUnit(u, world, dt * slow, events, simTime);
  }
  world.endTick();

  // mission objectives
  if (mission && !endScreenShown) {
    const result = missionTick(mission, {
      world, units, buildings, factionRes, research: researchByFaction,
    }, dt);
    if (result) onMissionEnd(result);
  }
}

function onMissionEnd(result: 'won' | 'lost'): void {
  endScreenShown = true;
  if (!mission || !missionSpec) return;
  const won = result === 'won';
  if (won && !missionSpec.sandbox) {
    progress[`${missionSpec.campaignId}/${missionSpec.id}`] = true;
    saveProgress();
  }
  const stats: EndStats = {
    won, missionName: `${missionSpec.title} — ${missionSpec.name}`,
    timeSec: mission.elapsed,
    kills: mission.stats.kills, unitsLost: mission.stats.unitsLost,
    eggsDelivered: mission.stats.eggsDelivered, casts: mission.stats.casts,
    hasNext: false, canGloat: won,
  };
  if (won && !missionSpec.sandbox && pendingCampaign && pendingMissionId) {
    const ms = campaignMissions(pendingCampaign);
    stats.hasNext = ms.findIndex(m => m.id === pendingMissionId) >= 0 &&
      ms.findIndex(m => m.id === pendingMissionId) + 1 < ms.length;
  }
  audio.fanfare(won);
  showScreen(won ? 'victory' : 'defeat', { handlers, end: stats });
}

// ================= HUD =================

let hudTick = 0;
function hud(): void {
  if (++hudTick % 15 !== 0) return;
  const sel = selectedUnits();
  const rp = researchProgress(research, data);
  const manaCap = manaCapacity(buildings);
  const res = factionRes[playerFaction];
  hudEl.textContent =
    `${missionSpec ? `${missionSpec.name} · ` : ''}food ${res.food | 0} · wood ${res.wood | 0} · stone ${res.stone | 0} · bone ${res.bone | 0} · gold ${res.gold | 0} · silver ${res.silver | 0}\n` +
    `☁ mana ${res.mana | 0}/${manaCap} · units ${units.filter(u => u.alive && u.faction !== 'wildlife').length} · selected ${sel.length} · ${engine.speed}x · ${engine.paused ? 'PAUSED' : 'running'}` +
    (rp ? `\nresearch: ${rp.name} ${Math.round(rp.frac * 100)}%` + (currentNodeCost(research, data) > 0 ? ` (${currentNodeCost(research, data)} wood)` : '') : '');

  // objective checklist
  if (mission && missionSpec && !missionSpec.sandbox) {
    const lines = missionSpec.objectives.map((o, i) =>
      `${mission!.done[i] ? '☑' : '☐'} ${o.label}`).join('\n');
    hudEl.textContent += `\n--- objective ---\n${lines}`;
  } else if (missionSpec?.sandbox) {
    hudEl.textContent += '\n--- skirmish: wipe the enemy ---';
  }

  const u = sel[0];
  if (u) {
    const s = u.stats, st = u.state;
    unitCardEl.innerHTML =
      `<b>${u.kind.replace(/_/g, ' ')}</b> — job: <b>${st.job}</b> (${st.phase})<br>` +
      `STR ${s.str} · SPD ${s.spd} · INT ${s.smarts} · SPI ${s.spirit} · ARM ${s.armor} · HP ${u.hp | 0}/${u.maxHp}` +
      (st.carryAmount ? `<br>carrying ${st.carryAmount} ${st.carryKind}` : '');
    unitCardEl.style.display = 'block';
  } else {
    unitCardEl.style.display = 'none';
  }

  if (hintTimer && performance.now() > hintTimer) {
    hintTimer = 0;
    hintEl.textContent = 'LMB select/box · RMB move/gather · Space pause · +/- speed · F1 help';
  }
}

const engine = new Engine(step, alpha => {
  renderer.render(world, units, buildings, selected, alpha, performance.now(), ghostForMouse(), {
    particles: effectsOn ? particles : [], zones: effectsOn ? zones : [], spell: spellGhost(),
  });
  hud();
});

(window as any).__dow = {
  get world() { return world; }, get units() { return units; }, get buildings() { return buildings; },
  get resources() { return resources; }, selected, engine, renderer,
  get mission() { return mission; }, get missionSpec() { return missionSpec; },
  get playerFaction() { return playerFaction; }, get simTime() { return simTime; },
  data, startScenario, scenarioForMission, skirmishSpec, sandboxSpec, campaignList,
};

// ================= boot =================
// Default: title screen; ?seed=N&sandbox=1 jumps straight into sandbox (dev).
const params = new URLSearchParams(location.search);
if (params.get('sandbox') === '1' || params.get('dev') === '1') {
  startScenario(sandboxSpec('cromagnon', querySeed));
} else {
  showScreen('title', { handlers });
}

function frame(now: number): void { engine.frame(now); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
