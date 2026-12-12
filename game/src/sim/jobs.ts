// Job behavior FSM — the five core jobs from wiki/06 + stubs for the rest.
// Gatherer is fully implemented (node → carry → dropoff). Builder /
// Worshipper / Parent / Thinker get their movement + site-seeking now;
// their productive behavior lands with buildings (M4), research (M7),
// magic (M5), and breeding (M3) respectively.

import { TILE, type World } from './world';
import { makeUnitState, type Unit, type UnitState } from './unit';
import type { Building } from './building';
import type { Job, ResourceKind, Resources, Vec2 } from '../core/types';
import { buildingCenter, buildingSize, constructionTime } from './building';
import type { ResearchState } from './research';

export { makeUnitState };
export type { UnitState };

export const CARRY_CAPACITY = 10;      // resource units per trip — original design
const GATHER_RATE = 2;                 // resource/sec while working — original design
const WORK_TICK = 0.5;                 // seconds per gather action
const DEPOSIT_RATE = 4;                // resource/sec while depositing

// Breeding constants — costs/durations are original design (wiki/12: genetics
// formula and timing unknown). FoodNeeded=1/unit is stated (wiki/06).
export const BREED_FOOD_COST = 10;
export const GESTATION_TIME = 30;      // seconds
export const FOOD_PER_UNIT_PER_SEC = 1 / 20; // each tribesman eats ~1 food / 20s — original design

/** Extra context for jobs that need the whole unit list or research state. */
export interface JobContext {
  units?: Unit[];
  research?: ResearchState;
  /** Called when gestation completes; returns the newborn (added to `units`). */
  onBirth?: (parentA: Unit, parentB: Unit, at: Vec2) => Unit | null;
  /** Called when an egg is delivered to a nest (saurian egg-capture, M8). */
  onEggDeliver?: (carrier: Unit, nest: Building) => void;
}

/** 'male' | 'female' | 'na' from the entity key (saurians are female-only). */
export function unitSex(u: Unit): 'male' | 'female' | 'na' {
  if (u.kind.endsWith('_male')) return 'male';
  if (u.kind.endsWith('_female')) return 'female';
  return 'na';
}

export function assignJob(u: Unit, job: Job): void {
  u.state.job = job;
  // Reset phase on job change; keep position.
  u.state.phase = 'idle';
  u.state.gatherKind = null; u.state.gatherNodeId = null;
  u.state.carryKind = null; u.state.carryAmount = 0;
  u.state.workTimer = 0; u.state.targetBuildingId = null;
  u.state.partnerId = null;
  u.state.attackTargetId = null;
  u.target = null;
}

/** Which building kinds satisfy each job's site requirement. */
function siteKindsFor(job: Job): string[] {
  switch (job) {
    case 'thinker': return ['campfire'];
    case 'worshipper': return ['earth_totem', 'death_totem', 'sky_totem', 'earth_altar', 'death_altar', 'sky_altar', 'earth_temple', 'death_temple', 'sky_temple'];
    case 'parent': return ['cromagnon_hut', 'neanderthal_hut', 'dinosaur_nest'];
    case 'builder': return []; // builders go to signposts — M4
    case 'warrior': case 'guard': case 'sentry': return [];
    default: return [];
  }
}

function nearestSite(u: Unit, buildings: Building[], kinds: string[]): Building | null {
  let best: Building | null = null, bd = Infinity;
  for (const b of buildings) {
    if (b.faction !== u.faction) continue; // factions use own buildings only
    if (!kinds.includes(b.kind)) continue;
    const c = buildingCenter(b);
    const d = (c.x - u.pos.x) ** 2 + (c.y - u.pos.y) ** 2;
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function nearestDropoff(u: Unit, buildings: Building[]): Building | null {
  const dropoffs = buildings.filter(b => b.faction === u.faction && b.complete && (
    b.kind.includes('hut') || b.kind.includes('nest') || b.kind.includes('carver') || b.kind === 'campfire'
  ));
  return nearestSite(u, dropoffs, dropoffs.map(b => b.kind));
}

function nearestNode(u: Unit, world: World, kind: ResourceKind): { id: number; x: number; y: number } | null {
  const map: Partial<Record<ResourceKind, string>> = { wood: 'tree', stone: 'rock', food: 'food', bone: 'bone', gold: 'gold', silver: 'silver', egg: 'egg' };
  const want = map[kind];
  let best: { id: number; x: number; y: number } | null = null, bd = Infinity;
  for (const n of world.nodes) {
    if (n.kind !== want || n.amount <= 0) continue;
    const px = (n.x + 0.5) * TILE, py = (n.y + 0.5) * TILE;
    const d = (px - u.pos.x) ** 2 + (py - u.pos.y) ** 2;
    if (d < bd) { bd = d; best = { id: n.id, x: px, y: py }; }
  }
  return best;
}

function moveToward(u: Unit, x: number, y: number): boolean {
  const dx = x - u.pos.x, dy = y - u.pos.y;
  const d = Math.hypot(dx, dy);
  if (d < 6) { u.target = null; return true; }
  u.target = { x, y };
  return false;
}

/**
 * Advance job behavior one tick. `gatherOrder` = player/AI command:
 * assign a gatherer to a node kind ('wood'|'stone'|'food'|...).
 */
export function updateJobs(
  u: Unit, world: World, buildings: Building[],
  resources: Resources, dt: number,
  gatherOrder?: ResourceKind | null,
  ctx?: JobContext,
): void {
  const s = u.state;
  if (!u.alive) return;

  // Site-seeking jobs (thinker/worshipper/parent/builder placeholder):
  // walk to nearest valid site once, then idle there.
  const siteKinds = siteKindsFor(s.job);
  if (siteKinds.length && s.phase === 'idle' && !s.targetBuildingId) {
    // Only shamans may pray at temples (stated, wiki/05) — others skip them.
    const eligible = s.job === 'worshipper' && !u.kind.includes('shaman')
      ? buildings.filter(b => !b.kind.includes('temple'))
      : buildings;
    const site = nearestSite(u, eligible, siteKinds);
    if (site) {
      s.targetBuildingId = site.id;
      const c = buildingCenter(site);
      moveToward(u, c.x, c.y);
      if (!u.target) s.phase = 'idle'; // arrived → idle at site
      return;
    }
    // No site: idle in place (documented behavior: parents wait outside hut
    // when food is zero — analogous "wait" state here).
  }

  if (s.job === 'builder') {
    updateBuilder(u, buildings, resources, dt);
    return;
  }

  if (s.job === 'parent') {
    updateParent(u, buildings, resources, dt, ctx);
    return;
  }

  if (s.job !== 'gatherer') {
    // warrior/guard/sentry/thinker/builder/hero/shaman/zombie:
    // combat & production behaviors land in later milestones; units hold position.
    // (Thinkers "work" by physical presence at the campfire — research.ts counts them.)
    return;
  }

  // ---- Gatherer FSM ----
  switch (s.phase) {
    case 'idle': {
      // Preferred kind first, then fall back across gatherable kinds so a
      // gatherer never permanently idles just because its last node type
      // ran out (nodes deplete/regrow; AI re-tasks only job==='none' units).
      const pref = gatherOrder ?? s.gatherKind;
      const fallbacks: ResourceKind[] = ['wood', 'stone', 'food', 'bone', 'gold', 'silver', 'egg'];
      const kinds = pref ? [pref, ...fallbacks.filter(k => k !== pref)] : fallbacks;
      let node = null;
      for (const k of kinds) {
        node = nearestNode(u, world, k);
        if (node) { s.gatherKind = k; break; }
      }
      if (!node) return; // nothing gatherable anywhere on the map
      s.gatherNodeId = node.id;
      s.phase = 'toNode';
      break;
    }
    case 'toNode': {
      const node = world.nodes.find(n => n.id === s.gatherNodeId);
      if (!node || node.amount <= 0) { s.phase = 'idle'; s.gatherNodeId = null; break; }
      const px = (node.x + 0.5) * TILE, py = (node.y + 0.5) * TILE;
      if (moveToward(u, px, py)) { s.phase = 'working'; s.workTimer = 0; }
      break;
    }
    case 'working': {
      const node = world.nodes.find(n => n.id === s.gatherNodeId);
      if (!node || node.amount <= 0) {
        // Node depleted → head home if carrying, else re-acquire.
        s.phase = s.carryAmount > 0 ? 'toDropoff' : 'idle';
        s.gatherNodeId = null;
        break;
      }
      s.workTimer += dt;
      if (s.workTimer >= WORK_TICK) {
        s.workTimer -= WORK_TICK;
        const resKind: ResourceKind = node.kind === 'tree' ? 'wood' : node.kind === 'rock' ? 'stone' : node.kind;
        // Research bonuses (research.json effects; values are original design).
        const b = ctx?.research?.bonuses ?? {};
        const mult = resKind === 'wood' ? (b.woodGatherMultiplier ?? 0)
          : resKind === 'stone' ? (b.stoneGatherMultiplier ?? 0) : 0;
        const flat = resKind === 'wood' ? (b.woodGatherBonus ?? 0)
          : resKind === 'stone' ? (b.stoneGatherBonus ?? 0)
          : resKind === 'gold' ? (b.goldYieldBonus ?? 0) : 0;
        const take = Math.min(
          GATHER_RATE * WORK_TICK * Math.max(1, mult) + flat,
          node.amount, CARRY_CAPACITY - s.carryAmount);
        if (take > 0) {
          node.amount -= take;
          s.carryAmount += take;
          s.carryKind = resKind;
          if (s.carryAmount >= CARRY_CAPACITY) s.phase = 'toDropoff';
        }
      }
      break;
    }
    case 'toDropoff': {
      const drop = nearestDropoff(u, buildings);
      if (!drop) { s.phase = 'idle'; break; } // nowhere to deposit yet
      const c = buildingCenter(drop);
      if (moveToward(u, c.x, c.y)) { s.phase = 'depositing'; s.workTimer = 0; }
      break;
    }
    case 'depositing': {
      const drop = nearestDropoff(u, buildings);
      if (!drop || !s.carryKind) { s.phase = 'idle'; break; }
      // Egg delivery: hand off to the nest → hatch callback (saurian, M8).
      if (s.carryKind === 'egg') {
        if (drop.kind.includes('nest')) {
          s.carryAmount = 0; s.carryKind = null; s.phase = 'idle';
          ctx?.onEggDeliver?.(u, drop);
        } else {
          s.phase = 'idle'; // no nest: drop the order
        }
        break;
      }
      s.workTimer += dt;
      if (s.workTimer >= WORK_TICK) {
        s.workTimer -= WORK_TICK;
        const give = Math.min(DEPOSIT_RATE * WORK_TICK, s.carryAmount);
        resources[s.carryKind] = (resources[s.carryKind] ?? 0) + give;
        s.carryAmount -= give;
        if (s.carryAmount <= 0) {
          s.carryAmount = 0; s.carryKind = null;
          // Return to gathering if a node of the same kind still exists.
          s.phase = 'idle';
        }
      }
      break;
    }
  }
}

// ---- Parent job: pair bonding at a hut → gestation → birth ----
// Wiki/06: male+female highlighted → Parents → newborn inside hut; parents
// wait outside when food runs out; newborns default to Thinker role.

const NEAR_SITE_PX = 40;

function updateParent(
  u: Unit, buildings: Building[], resources: Resources, dt: number, ctx?: JobContext,
): void {
  const s = u.state;
  const hut = buildings.find(b => b.id === s.targetBuildingId)
    ?? buildings.filter(b => siteKindsFor('parent').includes(b.kind) && b.faction === u.faction)
        .sort((a, b) => {
          const ca = buildingCenter(a), cb = buildingCenter(b);
          return (ca.x - u.pos.x) ** 2 + (ca.y - u.pos.y) ** 2
               - (cb.x - u.pos.x) ** 2 - (cb.y - u.pos.y) ** 2;
        })[0];
  if (!hut) return; // no hut: wait in place (parents idle without housing)

  const c = buildingCenter(hut);
  const distToHut = Math.hypot(u.pos.x - c.x, u.pos.y - c.y);
  const partner = ctx?.units?.find(x => x.id === s.partnerId && x.alive);
  const partnerNear = !!partner &&
    Math.hypot(partner.pos.x - c.x, partner.pos.y - c.y) < NEAR_SITE_PX * 2;

  if (s.phase === 'gestating') {
    s.workTimer -= dt;
    if (s.workTimer <= 0) {
      if (partner && ctx?.onBirth) ctx.onBirth(u, partner, c);
      s.phase = 'idle';
      s.workTimer = 0;
    }
    return;
  }

  // Arrived at hut with partner, food available → start gestation.
  // (Food < cost → parents wait; matches "Parents idle at zero food".)
  if (distToHut < NEAR_SITE_PX && partner && partnerNear && partner.state.phase !== 'gestating' &&
      resources.food >= BREED_FOOD_COST && unitSex(u) !== 'na' && unitSex(partner) !== unitSex(u)) {
    resources.food -= BREED_FOOD_COST;
    s.phase = 'gestating';
    s.workTimer = GESTATION_TIME;
  }
}

// ---- Builder job: claim signposts → deduct costs → timed construction ----
// Tutorial flow (wiki/08): Construction tab → placement → signpost →
// Builder constructs. Costs are deducted when construction starts;
// a builder waits at the site if resources are insufficient.

const BUILD_SITE_PX = 48;

function updateBuilder(
  u: Unit, buildings: Building[], resources: Resources, dt: number,
): void {
  const s = u.state;

  const site = buildings.find(b => b.id === s.targetBuildingId &&
      b.kind === 'marker_post' && b.pendingKind && (b.claimedBy === u.id || b.claimedBy == null))
    ?? buildings.filter(b => b.kind === 'marker_post' && b.pendingKind &&
        b.faction === u.faction && (b.claimedBy === u.id || b.claimedBy == null))
        .sort((a, b) => {
          const ca = buildingCenter(a), cb = buildingCenter(b);
          return (ca.x - u.pos.x) ** 2 + (ca.y - u.pos.y) ** 2
               - (cb.x - u.pos.x) ** 2 - (cb.y - u.pos.y) ** 2;
        })[0];
  if (!site) { s.phase = 'idle'; s.targetBuildingId = null; return; }

  const c = buildingCenter(site);
  const dist = Math.hypot(u.pos.x - c.x, u.pos.y - c.y);

  if (s.phase !== 'constructing') {
    if (dist > BUILD_SITE_PX) {
      // claim + walk over
      if (site.claimedBy == null) site.claimedBy = u.id;
      s.targetBuildingId = site.id;
      moveToward(u, c.x, c.y);
      return;
    }
    // arrived: start construction if affordable
    const def = site.pendingDef;
    if (!def) { site.pendingKind = null; return; }
    if (resources.wood < def.wood || resources.stone < def.stone) {
      s.phase = 'idle'; // wait for resources — signpost stays
      return;
    }
    resources.wood -= def.wood;
    resources.stone -= def.stone;
    site.buildTimer = constructionTime(def);
    s.phase = 'constructing';
    u.target = null;
    return;
  }

  // constructing: tick the build timer
  site.buildTimer -= dt;
  if (site.buildTimer <= 0 && site.pendingKind && site.pendingDef) {
    // convert signpost → finished building
    const { w, h } = buildingSize(site.pendingKind);
    site.kind = site.pendingKind;
    site.def = site.pendingDef;
    site.w = w; site.h = h;
    site.pendingKind = null; site.pendingDef = null;
    site.claimedBy = null;
    const maxHp = Math.max(20, site.def.str * 4 + site.def.armor * 4);
    site.maxHp = maxHp; site.hp = maxHp;
    site.complete = true;
    site.buildTimer = 0;
    s.phase = 'idle';
    s.targetBuildingId = null;
  }
}
