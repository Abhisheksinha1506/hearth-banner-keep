// Tribe AI — job auto-assignment, build orders, research picks, raids.
// Exact AI logic is unknown (wiki/12) — this is a documented approximation:
// idle units are assigned by need ratios, signposts queued for missing
// infrastructure, thinkers rotate research tracks, and warbands raid.

import { TILE } from './world';
import type { World } from './world';
import type { Unit } from './unit';
import type { Building } from './building';
import { makeSignpost, buildingCenter, canPlace } from './building';
import { assignJob, unitSex, BREED_FOOD_COST } from './jobs';
import { setFocusTrack, type ResearchState } from './research';
import { loadData } from '../core/data';
import type { FactionId, Job, Resources, Vec2 } from '../core/types';

const THINK_INTERVAL = 4;    // seconds between AI decisions — original design
const RAID_INTERVAL = 150;   // seconds between warband raids — original design
const RAID_FIRST_MIN = 120;  // first raid no earlier than this — build-up grace
const RAID_FIRST_RAND = 60;  // + up to this much jitter
const WARBAND_SIZE = 4;

export interface AiBrain {
  nextThink: number;
  nextRaid: number;
  /** index into track list for research rotation */
  trackIdx: number;
}

export function makeAiBrain(): AiBrain {
  return { nextThink: 0, nextRaid: RAID_FIRST_MIN + Math.random() * RAID_FIRST_RAND, trackIdx: 0 };
}

export function makeAiBrains(): Record<FactionId, AiBrain> {
  return { cromagnon: makeAiBrain(), neanderthal: makeAiBrain(), saurian: makeAiBrain(), wildlife: makeAiBrain() };
}

function countJob(units: Unit[], faction: FactionId, job: Job): number {
  return units.reduce((n, u) => n + (u.alive && u.faction === faction && u.state.job === job ? 1 : 0), 0);
}

function idleUnits(units: Unit[], faction: FactionId): Unit[] {
  return units.filter(u => u.alive && u.faction === faction && u.state.job === 'none');
}

/** Can a building footprint be placed near a center? Returns tile pos or null. */
function spotNear(world: World, buildings: Building[], cx: number, cy: number, kind: string): { tx: number; ty: number } | null {
  for (let r = 0; r < 14; r++) {
    for (let a = 0; a < 12; a++) {
      const tx = Math.floor(cx / TILE) - 1 + Math.round(Math.cos(a / 12 * Math.PI * 2) * r);
      const ty = Math.floor(cy / TILE) - 1 + Math.round(Math.sin(a / 12 * Math.PI * 2) * r);
      if (canPlace(world, buildings, kind, tx, ty)) return { tx, ty };
    }
  }
  return null;
}

/** Queue a signpost for `kind` near the faction's village center. */
function queueBuilding(world: World, buildings: Building[], faction: FactionId, kind: string, center: Vec2): boolean {
  const bdefs = loadData().entities.buildings as Record<string, import('../core/types').BuildingDef>;
  const def = bdefs[kind];
  const markerDef = bdefs['marker_post'];
  if (!def || !markerDef) return false;
  // don't double-queue
  if (buildings.some(b => b.faction === faction && b.kind === 'marker_post' && b.pendingKind === kind)) return true;
  const spot = spotNear(world, buildings, center.x, center.y, kind);
  if (!spot) return false;
  buildings.push(makeSignpost(kind, def, markerDef, faction, spot.tx, spot.ty));
  return true;
}

function villageCenter(units: Unit[], buildings: Building[], faction: FactionId): Vec2 {
  const homes = buildings.filter(b => b.faction === faction && b.complete && (b.kind.includes('hut') || b.kind.includes('nest')));
  if (homes.length) {
    const c = buildingCenter(homes[0]);
    return c;
  }
  const mine = units.filter(u => u.alive && u.faction === faction);
  if (!mine.length) return { x: 0, y: 0 };
  return { x: mine.reduce((s, u) => s + u.pos.x, 0) / mine.length, y: mine.reduce((s, u) => s + u.pos.y, 0) / mine.length };
}

/**
 * One AI decision tick for a faction. Called every frame; internally gated.
 * `enemies` = all units not of this faction and not wildlife (raid targets).
 */
export function aiTick(
  faction: FactionId, world: World, units: Unit[], buildings: Building[],
  resources: Resources, research: ResearchState, brain: AiBrain,
  now: number,
): void {
  if (faction === 'wildlife') return; // hazards have no economy
  if (now < brain.nextThink) return;
  brain.nextThink = now + THINK_INTERVAL;
  const data = loadData();

  const alive = units.filter(u => u.alive && u.faction === faction);
  if (!alive.length) return;
  const pop = alive.length;
  const center = villageCenter(units, buildings, faction);

  // ---- job census ----
  const gatherers = countJob(units, faction, 'gatherer');
  const warriors = countJob(units, faction, 'warrior') + countJob(units, faction, 'guard');
  const thinkers = countJob(units, faction, 'thinker');
  const worshippers = countJob(units, faction, 'worshipper');
  const parents = countJob(units, faction, 'parent');
  const builders = countJob(units, faction, 'builder');
  const idle = idleUnits(units, faction);

  // desired composition (original design ratios)
  const wantGatherers = Math.max(2, Math.round(pop * 0.5));
  const wantWarriors = Math.max(1, Math.round(pop * 0.3));
  const wantThinkers = 1;
  const wantWorshippers = buildings.some(b => b.faction === faction && b.complete &&
    (b.kind.includes('totem') || b.kind.includes('altar') || b.kind.includes('temple'))) ? 1 : 0;
  const wantBuilders = buildings.some(b => b.faction === faction && b.kind === 'marker_post' && b.pendingKind) ? 2 : 1;
  const wantParents = resources.food > BREED_FOOD_COST * 3 && pop < 30 ? 2 : 0;

  // ---- assign idle units by priority ----
  const need = (have: number, want: number) => Math.max(0, want - have);
  const slots: [Job, number][] = [
    ['gatherer', need(gatherers, wantGatherers)],
    ['warrior', need(warriors, wantWarriors)],
    ['thinker', need(thinkers, wantThinkers)],
    ['worshipper', need(worshippers, wantWorshippers)],
    ['builder', need(builders, wantBuilders)],
    ['parent', need(parents, wantParents)],
  ];
  let cursor = 0;
  for (const u of idle) {
    // gatherers pick the scarcest needed resource
    while (cursor < slots.length && slots[cursor][1] <= 0) cursor++;
    if (cursor >= slots.length) break;
    const [job] = slots[cursor];
    slots[cursor][1]--;
    assignJob(u, job);
    if (job === 'gatherer') {
      u.state.gatherKind = resources.wood < resources.stone ? 'wood'
        : resources.stone < 30 ? 'stone' : 'wood';
    }
    if (job === 'parent') {
      // pair with nearest opposite-sex idle/parent of same faction
      const sex = unitSex(u);
      const mate = units.find(x => x.alive && x.faction === faction && x.id !== u.id &&
        unitSex(x) !== 'na' && unitSex(x) !== sex &&
        (x.state.job === 'none' || x.state.job === 'parent'));
      if (mate) {
        assignJob(mate, 'parent');
        u.state.partnerId = mate.id; mate.state.partnerId = u.id;
      }
    }
  }

  // excess thinkers → gatherers (only 1-2 needed)
  if (thinkers > wantThinkers + 1) {
    let excess = thinkers - wantThinkers - 1;
    for (const u of units) {
      if (excess <= 0) break;
      if (u.alive && u.faction === faction && u.state.job === 'thinker' && !u.target) {
        assignJob(u, 'gatherer'); u.state.gatherKind = 'wood'; excess--;
      }
    }
  }

  // ---- build orders: ensure core infrastructure ----
  const hasKind = (k: string) => buildings.some(b => b.faction === faction && b.complete && b.kind === k);
  const fac = data.factions.factions[faction] as { hut: string; carver: string; armory?: string } | undefined;
  if (fac) {
    if (!hasKind(fac.hut) && pop >= 3) queueBuilding(world, buildings, faction, fac.hut, center);
    if (!hasKind('campfire')) queueBuilding(world, buildings, faction, 'campfire', center);
    const hasRel = buildings.some(b => b.faction === faction && b.complete &&
      (b.kind.includes('totem') || b.kind.includes('altar') || b.kind.includes('temple')));
    if (!hasRel) {
      const totem = faction === 'cromagnon' ? 'sky_totem' : faction === 'neanderthal' ? 'earth_totem' : 'death_totem';
      queueBuilding(world, buildings, faction, totem, center);
    }
    const foodProd = buildings.filter(b => b.faction === faction && b.complete && b.def.foodProduced).length;
    if (foodProd === 0) queueBuilding(world, buildings, faction, faction === 'cromagnon' ? 'wheat_field' : 'yak_corral', center);
    if (pop >= 8 && fac.armory && !hasKind(fac.armory)) queueBuilding(world, buildings, faction, fac.armory, center);
  }

  // ---- research: rotate tracks so the tree advances ----
  const tracks = Object.keys(data.research.tracks);
  if (thinkers >= 1 && tracks.length) {
    const rs = research;
    if (!rs.currentNode) {
      // pick next track with incomplete nodes, rotating
      for (let i = 0; i < tracks.length; i++) {
        const tid = tracks[(brain.trackIdx + i) % tracks.length];
        const t = data.research.tracks[tid as keyof typeof data.research.tracks];
        if (t.nodes.some(n => !rs.completed.includes(n.id))) {
          setFocusTrack(rs, tid);
          brain.trackIdx = (brain.trackIdx + i + 1) % tracks.length;
          break;
        }
      }
    }
  }

  // ---- raid: send a warband at the nearest enemy ----
  if (now >= brain.nextRaid) {
    brain.nextRaid = now + RAID_INTERVAL;
    const target = units
      .filter(u => u.alive && u.faction !== faction && u.faction !== 'wildlife')
      .sort((a, b) =>
        (a.pos.x - center.x) ** 2 + (a.pos.y - center.y) ** 2 -
        (b.pos.x - center.x) ** 2 - (b.pos.y - center.y) ** 2)[0];
    if (target) {
      const squad = alive.filter(u => ['warrior', 'guard', 'sentry'].includes(u.state.job))
        .sort((a, b) =>
          (a.pos.x - target.pos.x) ** 2 + (a.pos.y - target.pos.y) ** 2 -
          (b.pos.x - target.pos.x) ** 2 - (b.pos.y - target.pos.y) ** 2)
        .slice(0, WARBAND_SIZE);
      for (const u of squad) {
        // attackTargetId forces combat resolution + pursuit (combat.ts)
        u.state.attackTargetId = target.id;
        u.target = { x: target.pos.x, y: target.pos.y };
      }
    }
  }
}
