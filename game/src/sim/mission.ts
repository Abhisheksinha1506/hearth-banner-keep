// Mission runtime — scenario specs, objective conditions, win/lose, scoring.
// No .scn map files survive (wiki/11/12), so every layout is procedurally
// generated from the mission id; compositions/objective types are derived
// from missions.json text with explicit overrides where the text is specific.
// All layout/tuning values are ORIGINAL DESIGN.

import type { FactionId, Resources, Vec2, Stats, Job } from '../core/types';
import { makeUnit, type Unit } from './unit';
import { makeBuilding, canPlace, buildingCenter, type Building } from './building';
import type { World } from './world';
import { TILE } from './world';
import type { ResearchState } from './research';
import { makeResearch } from './research';
import { assignJob } from './jobs';
import { mulberry32 } from '../core/rng';
import { loadData } from '../core/data';

// ---------- objective model ----------

export type ObjectiveType =
  | 'defeat'          // destroy all units of spec.enemyFactions
  | 'population'      // player tribe reaches N members
  | 'survive'         // stay alive for N seconds
  | 'escort'          // tagged unit reaches target point
  | 'activateTemple'  // own a completed temple + have cast ≥1 ritual
  | 'assassinate'     // tagged target unit dies
  | 'spellDefeat'     // cast ritual R at least once AND defeat enemies
  | 'captureEggs'     // deliver N eggs to nests
  | 'researchDefeat'  // complete research node AND defeat enemies
  | 'buildDefeat'     // have completed building kind AND defeat enemies
  | 'protect'         // defeat enemies while listed buildings stay alive
  | 'mineGold';       // stockpile ≥N gold AND defeat enemies

export interface ObjectiveCond {
  type: ObjectiveType;
  /** player-facing label */
  label: string;
  faction?: FactionId;      // defeat/protect scoping
  count?: number;           // population/eggs/gold targets
  seconds?: number;         // survive
  ritual?: string;          // spellDefeat ritual name
  nodeId?: string;          // researchDefeat
  buildingKind?: string;    // buildDefeat / protect
  buildingKinds?: string[]; // protect list
  escortTag?: string;       // unit tag to escort
  targetPos?: Vec2;         // escort destination (world px)
  radius?: number;          // escort arrival radius (px)
}

export interface MissionSpec {
  id: string;
  campaignId: string;
  missionIndex: number;    // 1-based within campaign
  title: string;
  name: string;
  objective: string;       // source text (paraphrased in missions.json)
  synopsis: string;
  playerFaction: FactionId;
  difficulty: 'demo' | 'low' | 'medium' | 'high';
  seed: number;
  helpScript?: string;
  lockedSpells?: number[];
  /** scenario composition (original design) */
  startUnits: number;
  startResources: Partial<Resources>;
  startBuildings: string[];
  enemies: { faction: Exclude<FactionId, 'wildlife'>; warriors: number; gatherers: number; shamans?: number; heroes?: number }[];
  wildlifeCount: number;
  eggCount: number;        // saurian egg-capture scenarios
  objectives: ObjectiveCond[];
  /** skirmish sandbox: no objectives, wipe = end */
  sandbox?: boolean;
}

// ---------- runtime state ----------

export interface MissionStats {
  kills: number;        // enemy units killed by anyone hostile to them
  unitsLost: number;    // player-faction deaths
  eggsDelivered: number;
  casts: Record<string, number>; // ritual name → times cast
  buildingsLost: number;
}

export interface MissionState {
  spec: MissionSpec;
  elapsed: number;
  stats: MissionStats;
  done: boolean[];       // per-condition completion
  lost: boolean;
  lostReason: string;
  /** set after victory "Gloat" — mission continues as free play */
  gloated?: boolean;
  /** resolved escort unit id / target (filled at scenario setup) */
  escortUnitId: number | null;
  /** ids of protected buildings (filled at setup for 'protect') */
  protectIds: number[];
  /** assassinate target unit id (filled at setup) */
  assassinateId: number | null;
}

export function makeMissionState(spec: MissionSpec): MissionState {
  return {
    spec, elapsed: 0,
    stats: { kills: 0, unitsLost: 0, eggsDelivered: 0, casts: {}, buildingsLost: 0 },
    done: spec.objectives.map(() => false), lost: false, lostReason: '',
    escortUnitId: null, protectIds: [], assassinateId: null,
  };
}

export interface MissionContext {
  world: World;
  units: Unit[];
  buildings: Building[];
  factionRes: Record<FactionId, Resources>;
  research: Record<FactionId, ResearchState>;
}

// ---------- scenario population ----------

function entityStats(kind: string): Stats | undefined {
  const e = loadData().entities as unknown as Record<string, Record<string, { str: number; spd?: number | null; smarts: number; spirit: number; armor: number }>>;
  const def = e.units?.[kind] ?? e.dinosaurs?.[kind] ?? e.wildlife?.[kind] ?? e.vehicles?.[kind];
  return def ? { str: def.str, spd: def.spd ?? 5, smarts: def.smarts, spirit: def.spirit, armor: def.armor } : undefined;
}

function walkableCenter(world: World, tx: number, ty: number): Vec2 {
  // spiral outward until a walkable tile is found
  for (let r = 0; r < 20; r++) {
    for (let a = 0; a < 12; a++) {
      const x = tx + Math.round(Math.cos(a / 12 * Math.PI * 2) * r);
      const y = ty + Math.round(Math.sin(a / 12 * Math.PI * 2) * r);
      if (world.isWalkable(x, y)) return { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE };
    }
  }
  return { x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE };
}

function placeBuilding(world: World, buildingsArr: Building[], kind: string, faction: FactionId, cx: number, cy: number): Building | null {
  const ctx = (loadData().entities.buildings as Record<string, import('../core/types').BuildingDef>)[kind];
  if (!ctx) return null;
  for (let r = 0; r < 16; r++) {
    for (let a = 0; a < 16; a++) {
      const tx = Math.floor(cx / TILE) - 1 + Math.round(Math.cos(a / 16 * Math.PI * 2) * r);
      const ty = Math.floor(cy / TILE) - 1 + Math.round(Math.sin(a / 16 * Math.PI * 2) * r);
      if (canPlace(world, buildingsArr, kind, tx, ty)) {
        const b = makeBuilding(kind, ctx, faction, tx, ty);
        buildingsArr.push(b);
        return b;
      }
    }
  }
  return null;
}

function spawnTribesfolk(units: Unit[], kind: string, faction: FactionId, pos: Vec2, job: Job | null, tag?: string): Unit {
  const stats = entityStats(kind) ?? { str: 4, spd: 5, smarts: 5, spirit: 4, armor: 0 };
  const u = makeUnit(kind, faction, pos, (stats.spd || 5) * 18, 4, stats);
  if (tag) u.state.tag = tag;
  if (job) assignJob(u, job);
  units.push(u);
  return u;
}

/** Faction unit kind by sex (saurians are female-only). */
function kindFor(faction: FactionId, sex: 'male' | 'female', role?: 'shaman'): string {
  const f = (loadData().factions.factions as Record<string, { maleUnit: string; femaleUnit: string; shamanUnit: string }>)[faction];
  if (role === 'shaman') return f.shamanUnit;
  return sex === 'male' ? f.maleUnit : f.femaleUnit;
}

/**
 * Populate world/units/buildings/resources/research for a MissionSpec.
 * Returns the player village center (px) for camera placement.
 * Fills ms.protectIds / ms.assassinateId / ms.escortUnitId where relevant.
 */
export function populateScenario(
  spec: MissionSpec, ms: MissionState | null,
  world: World, units: Unit[], buildingsArr: Building[],
  factionRes: Record<FactionId, Resources>,
  research: Record<FactionId, ResearchState>,
): Vec2 {
  const rng = mulberry32(spec.seed);
  const data_ = loadData();
  const center = { x: (world.width * TILE) / 2, y: (world.height * TILE) / 2 };
  const playerPos = walkableCenter(world, Math.floor(center.x / TILE), Math.floor(center.y / TILE));

  // reset per-faction research trees
  for (const f of Object.keys(research) as FactionId[]) research[f] = makeResearch();

  // ---- player village ----
  const pf = spec.playerFaction;
  const fdata = (data_.factions.factions as Record<string, { religion: string }>)[pf];
  void fdata;
  const religionTotem = pf === 'cromagnon' ? 'sky_totem' : pf === 'neanderthal' ? 'earth_totem' : 'death_totem';
  const startKinds = spec.startBuildings.length
    ? spec.startBuildings
    : [`${pf}_hut`, `${pf}_carver`, 'campfire', religionTotem];
  let bi = 0;
  for (const kind of startKinds) {
    placeBuilding(world, buildingsArr, kind, pf, playerPos.x + ((bi % 3) - 1) * 3 * TILE, playerPos.y + Math.floor(bi / 3) * 3 * TILE - TILE);
    bi++;
  }
  // starting resources
  for (const [k, v] of Object.entries(spec.startResources)) {
    (factionRes[pf] as Record<string, number>)[k] = ((factionRes[pf] as Record<string, number>)[k] ?? 0) + (v ?? 0);
  }

  // ---- player starting units ----
  const f = (data_.factions.factions as Record<string, { maleUnit: string; femaleUnit: string }>)[pf];
  for (let i = 0; i < spec.startUnits; i++) {
    const kind = i % 2 === 0 ? f.maleUnit : f.femaleUnit;
    spawnTribesfolk(units, kind, pf,
      { x: playerPos.x + ((i % 3) - 1) * 30, y: playerPos.y + Math.floor(i / 3) * 26 - 13 }, null);
  }

  // ---- enemy tribes at compass offsets ----
  const offsets: Vec2[] = [
    { x: 0, y: -16 }, { x: 16, y: 0 }, { x: 0, y: 16 }, { x: -16, y: 0 },
  ];
  spec.enemies.forEach((e, ei) => {
    const off = offsets[ei % offsets.length];
    const ep = walkableCenter(world,
      Math.floor((playerPos.x + off.x * TILE) / TILE),
      Math.floor((playerPos.y + off.y * TILE) / TILE));
    const ef = (data_.factions.factions as Record<string, { hut: string; carver: string; armory: string; religion: string }>)[e.faction];
    const etotem = e.faction === 'cromagnon' ? 'sky_totem' : e.faction === 'neanderthal' ? 'earth_totem' : 'death_totem';
    placeBuilding(world, buildingsArr, ef.hut, e.faction, ep.x, ep.y);
    placeBuilding(world, buildingsArr, ef.carver, e.faction, ep.x + 3 * TILE, ep.y);
    placeBuilding(world, buildingsArr, etotem, e.faction, ep.x - 3 * TILE, ep.y + TILE);
    if (e.warriors >= 4) placeBuilding(world, buildingsArr, ef.armory, e.faction, ep.x, ep.y + 3 * TILE);
    // resource bonus per difficulty
    const bonus = (data_.factions as { difficultyAi?: Record<string, { aiResourceBonus?: number }> }).difficultyAi?.[spec.difficulty]?.aiResourceBonus ?? 1;
    for (const k of ['food', 'wood', 'stone'] as const) {
      (factionRes[e.faction] as Record<string, number>)[k] =
        ((factionRes[e.faction] as Record<string, number>)[k] ?? 0) + Math.round(20 * bonus);
    }
    // units: warriors first, then gatherers, shamans, heroes
    let ui = 0;
    const total = e.warriors + e.gatherers + (e.shamans ?? 0) + (e.heroes ?? 0);
    for (let i = 0; i < total; i++) {
      let kind: string; let job: Job | null = null;
      if (i < e.warriors) { kind = kindFor(e.faction, i % 2 ? 'female' : 'male'); job = 'warrior'; }
      else if (i < e.warriors + e.gatherers) { kind = kindFor(e.faction, i % 2 ? 'female' : 'male'); job = 'gatherer'; }
      else if (e.heroes && i >= total - e.heroes) { kind = 'hero'; job = 'warrior'; }
      else { kind = kindFor(e.faction, 'female', 'shaman'); job = 'worshipper'; }
      const u = spawnTribesfolk(units, kind, e.faction,
        { x: ep.x + ((ui % 4) - 1.5) * 26, y: ep.y + Math.floor(ui / 4) * 24 }, job);
      // heroes get a tag for the assassination objective
      if (kind === 'hero' && ms?.spec.objectives.some(o => o.type === 'assassinate')) {
        u.state.tag = 'target';
        if (ms) ms.assassinateId = u.id;
      }
      ui++;
    }
  });

  // ---- wildlife hazards ----
  const wildlifeKinds = ['shark', 'bee_swarm'];
  for (let i = 0; i < spec.wildlifeCount; i++) {
    const wx = Math.floor(rng() * world.width), wy = Math.floor(rng() * world.height);
    if (!world.isWalkable(wx, wy)) continue;
    spawnTribesfolk(units, wildlifeKinds[i % wildlifeKinds.length], 'wildlife',
      { x: (wx + 0.5) * TILE, y: (wy + 0.5) * TILE }, 'warrior');
  }

  // ---- saurian eggs ----
  if (spec.eggCount > 0) {
    // player eggs near nests (saurian) or scattered wild eggs (capture missions)
    const nest = buildingsArr.find(b => b.faction === pf && b.kind === 'dinosaur_nest');
    const nestPos = nest ? buildingCenter(nest) : playerPos;
    for (let i = 0; i < spec.eggCount; i++) {
      const ang = rng() * Math.PI * 2, dist = 3 + rng() * 10;
      const tx = Math.floor((nestPos.x + Math.cos(ang) * dist * TILE) / TILE);
      const ty = Math.floor((nestPos.y + Math.sin(ang) * dist * TILE) / TILE);
      if (world.inBounds(tx, ty)) world.addNode('egg', tx, ty, 1);
    }
  }

  // ---- escort captive (rescue missions) ----
  if (ms?.spec.objectives.some(o => o.type === 'escort')) {
    // captive spawns near the first enemy village
    const firstEnemy = spec.enemies[0];
    if (firstEnemy) {
      const ef = (data_.factions.factions as Record<string, { femaleUnit: string }>)[firstEnemy.faction];
      const captiveKind = pf === 'saurian' ? 'saurian_female' : ef.femaleUnit;
      // captive belongs to PLAYER faction (must be escorted home)
      const captive = spawnTribesfolk(units, captiveKind, pf,
        { x: playerPos.x + 14 * TILE, y: playerPos.y - 10 * TILE }, null, 'rescued');
      ms.escortUnitId = captive.id;
    }
  }

  // ---- protect: record protected building ids ----
  if (ms) {
    for (const c of ms.spec.objectives) {
      if (c.type === 'protect' && c.buildingKinds) {
        ms.protectIds = buildingsArr
          .filter(b => b.faction === pf && c.buildingKinds!.includes(b.kind))
          .map(b => b.id);
      }
    }
  }

  return playerPos;
}

function aliveOf(units: Unit[], f: FactionId): number {
  return units.reduce((n, u) => n + (u.alive && u.faction === f ? 1 : 0), 0);
}

function enemyFactions(spec: MissionSpec): FactionId[] {
  return [...new Set(spec.enemies.map(e => e.faction))];
}

function specHasEnemies(spec: MissionSpec): boolean {
  return spec.enemies.length > 0;
}

function defeatDone(spec: MissionSpec, units: Unit[]): boolean {
  return enemyFactions(spec).every(f => aliveOf(units, f) === 0);
}

function condMet(c: ObjectiveCond, ms: MissionState, ctx: MissionContext): boolean {
  const { units, buildings, factionRes, research } = ctx;
  const pf = ms.spec.playerFaction;
  switch (c.type) {
    case 'defeat':
      return defeatDone(ms.spec, units);
    case 'population':
      return aliveOf(units, pf) >= (c.count ?? 0);
    case 'survive':
      return ms.elapsed >= (c.seconds ?? 0);
    case 'escort': {
      if (ms.escortUnitId == null || !c.targetPos) return false;
      const u = units.find(x => x.id === ms.escortUnitId && x.alive);
      if (!u) return false;
      return Math.hypot(u.pos.x - c.targetPos.x, u.pos.y - c.targetPos.y) <= (c.radius ?? 120);
    }
    case 'activateTemple':
      return buildings.some(b => b.faction === pf && b.complete && b.kind.endsWith('_temple'))
        && Object.keys(ms.stats.casts).length > 0;
    case 'assassinate':
      return ms.assassinateId != null && !units.some(u => u.id === ms.assassinateId && u.alive);
    case 'spellDefeat':
      return (ms.stats.casts[c.ritual ?? ''] ?? 0) > 0 && defeatDone(ms.spec, units);
    case 'captureEggs':
      return ms.stats.eggsDelivered >= (c.count ?? 0);
    case 'researchDefeat':
      return !!c.nodeId && research[pf].completed.includes(c.nodeId) && defeatDone(ms.spec, units);
    case 'buildDefeat':
      return !!c.buildingKind && buildings.some(b => b.faction === pf && b.complete && b.kind === c.buildingKind)
        && defeatDone(ms.spec, units);
    case 'protect':
      return defeatDone(ms.spec, units)
        && ms.protectIds.every(id => buildings.some(b => b.id === id && b.hp > 0));
    case 'mineGold':
      return factionRes[pf].gold >= (c.count ?? 0) && defeatDone(ms.spec, units);
  }
}

/**
 * Advance mission state one tick. Returns 'won' | 'lost' | null.
 * Lose = player faction wiped (all non-sandbox missions).
 */
export function missionTick(ms: MissionState, ctx: MissionContext, dt: number): 'won' | 'lost' | null {
  if (ms.lost) return 'lost';
  // After Gloat the mission is won; only a player wipe can still end it.
  if (ms.gloated) {
    ms.elapsed += dt;
    if (aliveOf(ctx.units, ms.spec.playerFaction) === 0) {
      ms.lost = true; ms.lostReason = 'Your tribe has been wiped out.';
      return 'lost';
    }
    return null;
  }
  if (ms.spec.objectives.length > 0 && ms.done.every(Boolean)) return 'won';
  if (ms.spec.sandbox) {
    // Skirmish/sandbox: player wipe = lost; all enemies wiped = won.
    ms.elapsed += dt;
    if (aliveOf(ctx.units, ms.spec.playerFaction) === 0) {
      ms.lost = true; ms.lostReason = 'Your tribe has been wiped out.';
      return 'lost';
    }
    const enemiesLeft = enemyFactions(ms.spec).some(f => aliveOf(ctx.units, f) > 0);
    if (!enemiesLeft && specHasEnemies(ms.spec)) return 'won';
    return null;
  }
  ms.elapsed += dt;
  // Protect objectives: losing a protected building fails the mission.
  for (const c of ms.spec.objectives) {
    if (c.type === 'protect' && c.buildingKinds) {
      const gone = ms.protectIds.some(id => !ctx.buildings.some(b => b.id === id && b.hp > 0));
      if (gone) {
        ms.lost = true; ms.lostReason = 'A protected building was destroyed.';
        return 'lost';
      }
    }
  }
  ms.spec.objectives.forEach((c, i) => {
    if (!ms.done[i] && condMet(c, ms, ctx)) ms.done[i] = true;
  });
  // Lose: player tribe wiped.
  if (aliveOf(ctx.units, ms.spec.playerFaction) === 0) {
    ms.lost = true; ms.lostReason = 'Your tribe has been wiped out.';
    return 'lost';
  }
  if (ms.spec.objectives.length && ms.done.every(Boolean)) return 'won';
  return null;
}

// ---------- scenario construction ----------

/** Deterministic per-mission seed. */
export function missionSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

interface MissionRow {
  id: string; name: string; objective: string; synopsis: string;
  helpScript?: string; lockedSpells?: number[];
}

const CAMPAIGNS: Record<string, { title: string; faction: FactionId; difficulty: MissionSpec['difficulty']; missions: MissionRow[] }> = {
  demo: {
    title: 'Hearth Banner Keep — Demo', faction: 'cromagnon', difficulty: 'demo',
    missions: [{
      id: 'demo_1', name: 'Demo',
      objective: 'Learn to use the Meteor spell, and defeat the Neanderthals.',
      synopsis: 'The tribe has built a strong village and raised a totem pole, but there can be no peace while the Neanderthals threaten them.',
      helpScript: 'demoHelp',
    }],
  },
  cromagnon: {
    title: 'Cro-Magnon Campaign', faction: 'cromagnon', difficulty: 'low',
    missions: [
      { id: 'cm_1', name: 'Be Fruitful and Multiply', objective: 'Build up your village to twenty tribesmen.', synopsis: 'The tribe of Cro-Magnons settled on a small island that was green and inviting. The village elders ordered the tribe to expand their numbers to grow strong.', helpScript: 'croMag1Help' },
      { id: 'cm_2', name: 'Over the Water', objective: 'Build an Armory and rafts, then sail to the southern island to defeat the Neanderthals.', synopsis: 'The tribe settled on a new island, rich with resources and life. To the south lay a deadly menace: a Neanderthal tribe armed with powerful weapons.' },
      { id: 'cm_3', name: 'Siege the Day', objective: 'Use catapults and javelin throwers to defeat the Neanderthals to the east.', synopsis: 'The tribe expanded to a new island, but the Neanderthals kept this island as their own, defended by rock idols and walls.' },
      { id: 'cm_4', name: 'Charge of the Bucket Brigade', objective: 'Learn to use poison, medicine, tar, and water buckets. Rescue the shaman and escort her to the temple.', synopsis: 'A shaman has been taken by the enemy. The tribe must cross hostile territory to bring her home.' },
      { id: 'cm_5', name: 'Barbarians at the Gate', objective: 'Worship and gather bone to raise mana. Use basic spells, heroes, and shamans to defend against the Saurians.', synopsis: 'Saurian raiders descend on the village. The gods must be appeased if the tribe is to survive.' },
      { id: 'cm_6', name: 'Mars Needs Women', objective: 'Learn to use the Water Walking spell, rescue the tribe\'s women, and destroy the Saurians.', synopsis: 'Saurians have carried off the tribe\'s women. They must be rescued from across the water.' },
      { id: 'cm_7', name: 'Land of the Lost', objective: 'Learn to use the Lightning spell, and defeat the Neanderthals.', synopsis: 'A Neanderthal tribe holds the northern passes. Lightning will show them the wrath of the sky.' },
      { id: 'cm_8', name: 'Cramped Quarters', objective: 'Learn to use the Meteor spell, defeat both the Saurians and Neanderthals.', synopsis: 'Two enemies on one island. Only the sky can break the siege.' },
      { id: 'cm_9', name: 'The Gods Must Be Crazy', objective: 'Learn to use Geyser spell. Use Heroes, Shamans, and magic to defeat the Saurians and Neanderthals.', synopsis: 'The gods grow restless. Heroes and shamans must lead the tribe to victory.' },
      { id: 'cm_10', name: 'Extinction', objective: 'Learn to use new Tornado spell. Mine the gold and use it to help destroy the Saurians and Neanderthals for the final victory.', synopsis: 'The final campaign. Gold from the deep places will buy the tribe its revenge.' },
    ],
  },
  neanderthal: {
    title: 'Neanderthal Campaign', faction: 'neanderthal', difficulty: 'high',
    missions: [
      { id: 'nm_1', name: 'Tastes Like Chicken', objective: 'Build a strong village and an armory and defeat the Saurians.', synopsis: 'The Neanderthal tribe musters its strength against the saurians.' },
      { id: 'nm_2', name: 'Idol Threat', objective: 'Defend against the Cro-Magnon attacks.', synopsis: 'Cro-Magnon raiders test the idols\' protection. Hold the village.' },
      { id: 'nm_3', name: 'Golems in the Mist', objective: 'Find the Saurian village and destroy them completely.', synopsis: 'Saurian golems stir in the mist. The tribe marches to find them.' },
      { id: 'nm_4', name: 'Promised Land', objective: 'Locate the Shaman and activate the temple.', synopsis: 'A lost shaman holds the key to the temple\'s power.' },
      { id: 'nm_5', name: 'Venus Needs Men', objective: 'Liberate the men and defeat the Cro-Magnons.', synopsis: 'The tribe\'s men are held captive. Break them free and strike back.' },
      { id: 'nm_6', name: 'Gold Rush', objective: 'Build a strong and thriving village, and defeat the Saurians who lurk nearby.', synopsis: 'Gold in the hills, saurians in the woods. The tribe must have both.' },
      { id: 'nm_7', name: 'Stoned', objective: 'Wipe out the Cro-Magnon and Saurian enemies.', synopsis: 'The idols demand the enemy\'s extinction.' },
      { id: 'nm_8', name: 'Hot Time', objective: 'Kill all the Cro-Magnons.', synopsis: 'A single enemy remains. End it.' },
      { id: 'nm_9', name: 'Shaky Ground', objective: 'Defeat all enemies. The Earth has many powers to help you win.', synopsis: 'The earth itself will aid the faithful.' },
      { id: 'nm_10', name: 'Armageddon', objective: 'Exterminate all Cro-Magnons and Saurians from the face of the Earth.', synopsis: 'The last stand. Nothing shall remain.' },
    ],
  },
  saurian: {
    title: 'Saurian Campaign', faction: 'saurian', difficulty: 'medium',
    missions: [
      { id: 'sr_1', name: 'The Other White Meat', objective: 'Protect the nests and defeat the Cro-Magnons.', synopsis: 'Cro-Magnon hunters stalk the nesting grounds.' },
      { id: 'sr_2', name: 'Empty Nest', objective: 'Hatch a pterodactyl and a raptor by capturing the eggs and hatching them at the tribe\'s nests.', synopsis: 'The nests lie empty. Eggs must be found and brought home.' },
      { id: 'sr_3', name: 'Where \'Dactyls Dare', objective: 'Research T-Rex breeding and use the T-Rexes to destroy the Neanderthals living to the north.', synopsis: 'The greatest predator must be awakened.' },
      { id: 'sr_4', name: 'Might Against Magic', objective: 'Defeat both the Cro-Magnons and Neanderthals. Win the battle and the Death god will reward the tribe with magical powers.', synopsis: 'Two enemies, one battle. Death watches.' },
      { id: 'sr_5', name: 'Storming the Castle', objective: 'Invade the fort. Defeat the Neanderthals.', synopsis: 'The Neanderthal fort must fall.' },
      { id: 'sr_6', name: 'Assassination', objective: 'Find and assassinate the Cro-Magnon hero by using the Immolate spell.', synopsis: 'One death ends the war.' },
      { id: 'sr_7', name: 'Fire Fight', objective: 'Burn the Cro-Magnons out of their lairs with the Inferno spell.', synopsis: 'Fire cleanses.' },
      { id: 'sr_8', name: 'Sticky Situation', objective: 'Use the Tarpit spell to defeat the Neanderthals.', synopsis: 'The tar pits remember.' },
      { id: 'sr_9', name: 'Bring Out Your Dead', objective: 'Death is your friend. Defeat both Neanderthal and Cro-Magnon enemies.', synopsis: 'The dead fight beside the living.' },
      { id: 'sr_10', name: 'The Last Supper', objective: 'Defeat the Cro-Magnons and Neanderthals and the world belongs to you.', synopsis: 'The final feast.' },
    ],
  },
};

/** Campaign list for the select screen. */
export function campaignList(): { id: string; title: string; faction: FactionId; difficulty: string; count: number }[] {
  return Object.entries(CAMPAIGNS).map(([id, c]) => ({
    id, title: c.title, faction: c.faction, difficulty: c.difficulty, count: c.missions.length,
  }));
}

export function campaignMissions(campaignId: string): MissionRow[] {
  return CAMPAIGNS[campaignId]?.missions ?? [];
}

/**
 * Derive the objective list for a mission. Explicit rules first (the text is
 * specific), then keyword heuristics, then defeat-all fallback.
 */
function objectivesFor(m: MissionRow): ObjectiveCond[] {
  const t = m.objective.toLowerCase();
  const defeatAny: ObjectiveCond = { type: 'defeat', label: 'Destroy all enemies' };

  // --- explicit per-mission objectives (text is specific) ---
  if (m.id === 'cm_1') return [{ type: 'population', count: 20, label: 'Grow to 20 tribesmen' }];
  if (m.id === 'demo_1') return [
    { type: 'spellDefeat', ritual: 'Meteor', label: 'Cast Meteor, then destroy the Neanderthals' },
  ];
  if (m.id === 'cm_2') return [
    { type: 'buildDefeat', buildingKind: 'cromagnon_armory', label: 'Build an Armory' },
    { type: 'defeat', label: 'Defeat the Neanderthals' },
  ];
  if (m.id === 'cm_4' || m.id === 'cm_6' || m.id === 'nm_4' || m.id === 'nm_5') {
    return [
      { type: 'escort', escortTag: 'rescued', label: 'Escort the captive to safety', radius: 140 },
      ...(m.id === 'nm_4' ? [{ type: 'activateTemple', label: 'Activate the temple (cast a ritual)' } as ObjectiveCond] : []),
      { type: 'defeat', label: 'Defeat the enemy tribe' },
    ];
  }
  if (m.id === 'nm_2') return [{ type: 'survive', seconds: 300, label: 'Survive the Cro-Magnon attacks (5 min)' }];
  if (m.id === 'sr_1') return [
    { type: 'protect', buildingKinds: ['dinosaur_nest'], label: 'Protect the nests' },
    { type: 'defeat', label: 'Defeat the Cro-Magnons' },
  ];
  if (m.id === 'sr_2') return [
    { type: 'captureEggs', count: 2, label: 'Capture and hatch 2 eggs' },
  ];
  if (m.id === 'sr_3') return [
    { type: 'researchDefeat', nodeId: 'dn_3', label: 'Research T-Rex Breeding, then destroy the Neanderthals' },
  ];
  if (m.id === 'sr_6') return [
    { type: 'assassinate', label: 'Assassinate the Cro-Magnon hero' },
  ];
  if (m.id === 'cm_7') return [{ type: 'spellDefeat', ritual: 'Lightning Bolt', label: 'Cast Lightning Bolt, then defeat the Neanderthals' }];
  if (m.id === 'cm_8') return [{ type: 'spellDefeat', ritual: 'Meteor', label: 'Cast Meteor, then defeat Saurians and Neanderthals' }];
  if (m.id === 'cm_9') return [{ type: 'spellDefeat', ritual: 'Geyser', label: 'Cast Geyser, then defeat Saurians and Neanderthals' }];
  if (m.id === 'cm_10') return [
    { type: 'mineGold', count: 100, label: 'Mine 100 gold' },
    { type: 'spellDefeat', ritual: 'Tornado', label: 'Cast Tornado, then defeat Saurians and Neanderthals' },
  ];
  if (m.id === 'sr_7') return [{ type: 'spellDefeat', ritual: 'Inferno', label: 'Cast Inferno, then defeat the Cro-Magnons' }];
  if (m.id === 'sr_8') return [{ type: 'spellDefeat', ritual: 'Tarpit', label: 'Cast Tarpit, then defeat the Neanderthals' }];

  // --- keyword fallbacks ---
  if (/twenty tribesmen|build up your village/.test(t))
    return [{ type: 'population', count: 20, label: 'Grow to 20 tribesmen' }];
  if (/survive|defend/.test(t) && /attack|raid|assault/.test(t))
    return [{ type: 'survive', seconds: 300, label: 'Survive the attacks (5 min)' }];
  if (/activate the temple|promised land/.test(t))
    return [{ type: 'activateTemple', label: 'Activate the temple' }];
  if (/assassinat/.test(t))
    return [{ type: 'assassinate', label: 'Assassinate the target' }];
  if (/meteor/.test(t)) return [{ type: 'spellDefeat', ritual: 'Meteor', label: 'Cast Meteor, then defeat all enemies' }];
  if (/lightning/.test(t)) return [{ type: 'spellDefeat', ritual: 'Lightning Bolt', label: 'Cast Lightning Bolt, then defeat enemies' }];
  if (/geyser/.test(t)) return [{ type: 'spellDefeat', ritual: 'Geyser', label: 'Cast Geyser, then defeat enemies' }];
  if (/tornado/.test(t)) return [{ type: 'spellDefeat', ritual: 'Tornado', label: 'Cast Tornado, then defeat enemies' }];
  if (/inferno/.test(t)) return [{ type: 'spellDefeat', ritual: 'Inferno', label: 'Cast Inferno, then defeat enemies' }];
  if (/tarpit/.test(t)) return [{ type: 'spellDefeat', ritual: 'Tarpit', label: 'Cast Tarpit, then defeat enemies' }];
  if (/egg|hatch|capture/.test(t)) return [{ type: 'captureEggs', count: 2, label: 'Capture and hatch 2 eggs' }];
  if (/t-rex|trex/.test(t)) return [{ type: 'researchDefeat', nodeId: 'dn_3', label: 'Research T-Rex Breeding, then defeat enemies' }];
  if (/rescue|liberate|escort/.test(t))
    return [{ type: 'escort', escortTag: 'rescued', label: 'Escort the captive to safety', radius: 140 }, defeatAny];
  return [defeatAny];
}

/**
 * Build a MissionSpec for a campaign mission. Enemy composition scales with
 * mission index and campaign difficulty (factions.json ai scaling); enemy
 * factions follow the campaign's documented rivalries.
 */
export function scenarioForMission(campaignId: string, missionId: string): MissionSpec | null {
  const camp = CAMPAIGNS[campaignId];
  const idx = camp?.missions.findIndex(m => m.id === missionId) ?? -1;
  if (!camp || idx < 0) return null;
  const m = camp.missions[idx];
  const n = idx + 1;
  const playerFaction = camp.faction;

  // Rival pairing per campaign (from synopses): CM↔NE early, SA joins later.
  const rivalsFor = (f: FactionId, n: number): Exclude<FactionId, 'wildlife'>[] => {
    if (f === 'cromagnon') return n <= 4 ? ['neanderthal'] : n <= 7 ? ['neanderthal', 'saurian'] : ['neanderthal', 'saurian'];
    if (f === 'neanderthal') return n <= 5 ? ['cromagnon'] : ['cromagnon', 'saurian'];
    return n <= 3 ? ['cromagnon'] : ['cromagnon', 'neanderthal'];
  };
  const rivalFactions = rivalsFor(playerFaction, n);
  const diffScale = camp.difficulty === 'high' ? 1.3 : camp.difficulty === 'medium' ? 1.1 : camp.difficulty === 'low' ? 0.9 : 0.8;

  const enemies = rivalFactions.map((f, i) => ({
    faction: f,
    warriors: Math.round((2 + n * 0.8 + i) * diffScale),
    gatherers: Math.max(1, Math.round((2 + n * 0.4) * diffScale)),
    shamans: f === playerFaction ? 0 : (n >= 5 ? 1 : 0),
    heroes: m.id === 'sr_6' && f === 'cromagnon' ? 1 : 0,
  }));

  const startUnits = playerFaction === 'saurian' ? 5 : 4 + Math.min(3, Math.floor(n / 3));
  const startResources: Partial<Resources> = {
    food: 20, wood: 20 + n * 5, stone: 15 + n * 3,
  };
  const startBuildings = playerFaction === 'saurian'
    ? ['dinosaur_nest', 'saurian_carver', 'campfire', 'death_totem']
    : [`${playerFaction}_hut`, `${playerFaction}_carver`, 'campfire',
       playerFaction === 'cromagnon' ? 'sky_totem' : playerFaction === 'neanderthal' ? 'earth_totem' : 'death_totem'];

  const objectives = objectivesFor(m);
  // ensure a defeat condition exists for combat missions — but not for
  // population (cm_1), egg-capture (sr_2), or timed-defense (survive) wins.
  const hasCombat = objectives.some(o => ['defeat', 'spellDefeat', 'assassinate', 'protect', 'mineGold', 'researchDefeat', 'buildDefeat'].includes(o.type));
  const hasTimed = objectives.some(o => o.type === 'survive');
  if (!hasCombat && !hasTimed && m.id !== 'cm_1' && m.id !== 'sr_2') objectives.push({ type: 'defeat', label: 'Destroy all enemies' });

  return {
    id: m.id, campaignId, missionIndex: n,
    title: camp.title, name: m.name, objective: m.objective, synopsis: m.synopsis,
    playerFaction, difficulty: camp.difficulty,
    seed: missionSeed(m.id),
    helpScript: m.helpScript, lockedSpells: m.lockedSpells,
    startUnits, startResources, startBuildings,
    enemies, wildlifeCount: m.id === 'cm_2' ? 4 : 0,
    eggCount: m.id === 'sr_2' ? 6 : (playerFaction === 'saurian' ? 3 : 0),
    objectives,
  };
}

/** Skirmish: player faction vs one AI tribe on a seeded map. */
export function skirmishSpec(faction: FactionId, seed: number, enemyFaction: FactionId): MissionSpec {
  const enemies = enemyFaction === 'wildlife' ? [] : [{
    faction: enemyFaction as Exclude<FactionId, 'wildlife'>,
    warriors: 4, gatherers: 3, shamans: 1,
  }];
  const pf = faction === 'wildlife' ? 'cromagnon' : faction;
  return {
    id: `skirmish_${pf}_${enemyFaction}_${seed}`,
    campaignId: 'skirmish', missionIndex: 0,
    title: 'Skirmish', name: `Skirmish vs ${enemyFaction}`,
    objective: 'Destroy the enemy tribe.', synopsis: 'A free battle on generated ground.',
    playerFaction: pf, difficulty: 'medium', seed,
    startUnits: 6, startResources: { food: 30, wood: 40, stone: 30 },
    startBuildings: [`${pf}_hut`, `${pf}_carver`, 'campfire',
      pf === 'cromagnon' ? 'sky_totem' : pf === 'neanderthal' ? 'earth_totem' : 'death_totem'],
    enemies, wildlifeCount: 0, eggCount: pf === 'saurian' ? 3 : 0,
    objectives: [], sandbox: true,
  };
}

/** Sandbox (no mission) — the M6-style free play. */
export function sandboxSpec(faction: FactionId = 'cromagnon', seed = 1): MissionSpec {
  return {
    ...skirmishSpec(faction, seed, 'neanderthal'),
    id: 'sandbox', campaignId: 'sandbox', name: 'Sandbox',
    objective: 'Free play — wipe a faction to end.', synopsis: 'Sandbox mode.',
    objectives: [], sandbox: true,
  };
}
