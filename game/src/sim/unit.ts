// Unit entity — minimal for M1 (scout marker that reveals fog).
// Full job/stat/combat systems land in M2–M6 per BUILD_PLAN.
// Movement is tile-agnostic steering toward a target point.

import { TILE, type World } from './world';
import type { FactionId, Job, ResourceKind, Stats, Vec2 } from '../core/types';

let nextUnitId = 1;

/** Advance the id counter past restored ids (save/load, M9). */
export function reserveUnitIds(maxId: number): void {
  if (maxId >= nextUnitId) nextUnitId = maxId + 1;
}

export type GatherPhase = 'idle' | 'toNode' | 'working' | 'toDropoff' | 'depositing' | 'gestating' | 'constructing';

/** Per-unit job/behavior state (jobs.ts drives the FSM). */
export interface UnitState {
  job: Job;
  phase: GatherPhase;
  gatherKind: ResourceKind | null;
  gatherNodeId: number | null;
  carryKind: ResourceKind | null;
  carryAmount: number;
  workTimer: number;
  targetBuildingId: number | null;
  /** id of unit this one is attacking (combat, M6); null = none */
  attackTargetId: number | null;
  /** breeding partner (Parent job) */
  partnerId: number | null;
  /** mission objective tag ('rescued', 'target') — M8 */
  tag?: string;
}

export function makeUnitState(): UnitState {
  return {
    job: 'none', phase: 'idle',
    gatherKind: null, gatherNodeId: null,
    carryKind: null, carryAmount: 0,
    workTimer: 0, targetBuildingId: null, partnerId: null, attackTargetId: null,
  };
}

export interface Buff {
  /** effect key: 'armor' | 'str' | 'spd' | 'smarts' | 'sight' | 'waterwalk' | 'petrified' */
  kind: string;
  amount: number;
  /** sim-time seconds when the buff expires (Infinity = permanent) */
  until: number;
}

export interface Unit {
  id: number;
  kind: string;            // entity key, e.g. 'cromagnon_male'
  faction: FactionId;
  pos: Vec2;               // px
  target: Vec2 | null;     // px move destination
  speed: number;           // px per second
  sightRadius: number;     // tiles
  stats: Stats;
  state: UnitState;
  /** timed status effects from rituals (M5) */
  buffs: Buff[];
  hp: number;
  maxHp: number;
  /** seconds until next attack is allowed (combat, M6) */
  attackCd: number;
  alive: boolean;
}

export function makeUnit(
  kind: string, faction: FactionId, pos: Vec2,
  speed = 90, sightRadius = 4,
  stats: Stats = { str: 4, spd: 5, smarts: 5, spirit: 4, armor: 0 },
): Unit {
  return {
    id: nextUnitId++,
    kind, faction,
    pos: { ...pos },
    target: null,
    speed,
    sightRadius,
    stats,
    state: makeUnitState(),
    buffs: [],
    // HP formula is original design — sources give no unit HP (wiki/12).
    hp: 30 + stats.str * 10 + stats.armor * 5,
    maxHp: 30 + stats.str * 10 + stats.armor * 5,
    attackCd: 0,
    alive: true,
  };
}

// ---- buffs (M5 rituals) ----

export function pruneBuffs(u: Unit, now: number): void {
  if (u.buffs.length) u.buffs = u.buffs.filter(b => b.until > now);
}

export function hasBuff(u: Unit, kind: string, now: number): boolean {
  return u.buffs.some(b => b.kind === kind && b.until > now);
}

/** Sum of amounts for a stat-kind buff (armor/str/spd/smarts/sight). */
export function buffAmount(u: Unit, kind: string, now: number): number {
  let n = 0;
  for (const b of u.buffs) if (b.kind === kind && b.until > now) n += b.amount;
  return n;
}

export function addBuff(u: Unit, kind: string, amount: number, until: number): void {
  u.buffs.push({ kind, amount, until });
}

/** Effective stat = base + active buffs (combat in M6 uses these). */
export function effectiveStat(u: Unit, stat: keyof Stats, now: number): number {
  return u.stats[stat] + buffAmount(u, stat, now);
}

/** Advance a unit toward its target; reveals fog. Returns true if arrived. */
export function updateUnit(u: Unit, world: World, dt: number, events?: { emit: (e: 'fog.revealed', p: { x: number; y: number }) => void }, now = 0): boolean {
  if (!u.alive) return false;
  pruneBuffs(u, now);
  // Units always reveal fog around themselves, moving or not.
  const sight = u.sightRadius + buffAmount(u, 'sight', now);
  world.reveal(u.pos.x, u.pos.y, sight, events as never);
  if (!u.target || hasBuff(u, 'petrified', now)) return false;
  const dx = u.target.x - u.pos.x, dy = u.target.y - u.pos.y;
  const dist = Math.hypot(dx, dy);
  const step = u.speed * dt;
  if (dist <= step) {
    u.pos.x = u.target.x; u.pos.y = u.target.y;
    u.target = null;
  } else {
    u.pos.x += (dx / dist) * step;
    u.pos.y += (dy / dist) * step;
  }
  // Continuous collision-ish clamp: don't enter water/rock tiles.
  // Water Walking ritual grants temporary water traversal (wiki/05).
  const tx = Math.floor(u.pos.x / TILE), ty = Math.floor(u.pos.y / TILE);
  const walkable = world.isWalkable(tx, ty) ||
    (hasBuff(u, 'waterwalk', now) && world.terrainAt(tx, ty) === 'water');
  if (!walkable) {
    // slide: revert to tile center of previous walkable neighbor — simple push-out
    u.pos.x -= (dx / dist) * step * 0.5;
    u.pos.y -= (dy / dist) * step * 0.5;
  }
  return u.target === null;
}

/** Right-click style order: set destination if tile walkable. */
export function orderMove(u: Unit, world: World, destPx: Vec2): boolean {
  const tx = Math.floor(destPx.x / TILE), ty = Math.floor(destPx.y / TILE);
  if (!world.isWalkable(tx, ty)) return false;
  u.target = { x: destPx.x, y: destPx.y };
  return true;
}
