// Combat — melee/ranged resolution, weapon loadouts per culture, aggro AI.
// Damage/armor formulas are approximations: exact combat math is unknown
// (wiki/12). Weapon data comes from entities.json units[].weapons +
// factions.json loadout keys (maleWeapon/femaleWeapon).

import { TILE } from './world';
import type { Unit } from './unit';
import { effectiveStat, hasBuff } from './unit';
import type { Building } from './building';
import { buildingCenter } from './building';
import { loadData } from '../core/data';
import type { FactionId } from '../core/types';

export interface Weapon {
  name: string;
  damage: number;
  /** attack range in px */
  range: number;
  /** seconds between attacks */
  cooldown: number;
  ranged: boolean;
}

const RANGED_WEAPONS = new Set(['bow', 'boomerang', 'thrown_axe', 'javelin']);
const MELEE_RANGE = 1.4 * TILE;
const RANGED_RANGE = 6 * TILE;
const ATTACK_COOLDOWN = 1.1; // seconds — original design
const AGGRO_MULT = 1.5;      // warriors aggro at sightRadius * this — original design

interface WeaponEntry { damage?: number; practice?: number }
type WeaponMap = Record<string, number | WeaponEntry>;

function weaponDamage(entry: number | WeaponEntry | undefined): number {
  if (entry == null) return 0;
  return typeof entry === 'number' ? entry : (entry.damage ?? 0);
}

/** Resolve a unit's weapon from its culture loadout (factions.json). */
export function weaponOf(u: Unit): Weapon {
  const data = loadData();
  const factions = data.factions.factions as Record<string, { maleWeapon: string; femaleWeapon: string }>;
  const units = data.entities.units as Record<string, { weapons?: WeaponMap }>;
  const f = factions[u.faction];

  let wname = 'club';
  let damage = 8;
  if (u.kind === 'hero') { wname = 'sword'; damage = 14; }
  else if (u.kind === 'zombie') { wname = 'claws'; damage = 8; }
  else if (u.kind.includes('shaman')) { wname = 'torch'; }
  else if (u.kind.endsWith('_male') && f) wname = f.maleWeapon;
  else if (u.kind.endsWith('_female') && f) wname = f.femaleWeapon;
  else if (u.kind.includes('saurian')) wname = 'sword_shield';

  const wmap = units[u.kind]?.weapons;
  const entry = wmap?.[wname];
  const dmg = weaponDamage(entry);
  if (dmg > 0) damage = dmg;
  // flat-number weapons (pickaxe 4, torch 6) count as melee damage
  const ranged = RANGED_WEAPONS.has(wname);
  return { name: wname, damage, range: ranged ? RANGED_RANGE : MELEE_RANGE, cooldown: ATTACK_COOLDOWN, ranged };
}

/** Jobs that initiate combat (guard/sentry/warrior per wiki/06). */
function isWarriorJob(job: string): boolean {
  return job === 'warrior' || job === 'guard' || job === 'sentry';
}

function isHostile(a: FactionId, b: FactionId): boolean {
  // Wildlife hazards fight every tribe but ignore each other.
  if (a === 'wildlife' || b === 'wildlife') return a !== b;
  return a !== b;
}

function nearestEnemy(u: Unit, units: Unit[], maxDist: number): Unit | null {
  let best: Unit | null = null, bd = maxDist * maxDist;
  for (const e of units) {
    if (!e.alive || !isHostile(u.faction, e.faction)) continue;
    const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.y - u.pos.y) ** 2;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function nearestEnemyBuilding(u: Unit, buildings: Building[], maxDist: number): Building | null {
  if (u.faction === 'wildlife') return null; // hazards don't siege structures
  let best: Building | null = null, bd = maxDist * maxDist;
  for (const b of buildings) {
    if (b.faction === u.faction || !b.complete || b.hp <= 0) continue;
    const c = buildingCenter(b);
    const d = (c.x - u.pos.x) ** 2 + (c.y - u.pos.y) ** 2;
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

export interface CombatResult {
  /** units that died this tick */
  deaths: Unit[];
  /** buildings reduced to 0 hp this tick */
  buildingDeaths: Building[];
}

/**
 * One combat tick: acquisition, movement-into-range orders, attacks.
 * Actual position integration happens in updateUnit (main loop) — this
 * only sets targets and resolves hits. `now` = sim-time for buffs.
 */
export function updateCombat(
  units: Unit[], buildings: Building[], dt: number, now: number,
  /** per-faction research bonus lookup (weaponDamageBonus / refillRateBonus) */
  getBonus?: (faction: FactionId, key: string) => number,
): CombatResult {
  const result: CombatResult = { deaths: [], buildingDeaths: [] };
  const aggroTiles = (u: Unit) => u.sightRadius * AGGRO_MULT;

  for (const u of units) {
    if (!u.alive || hasBuff(u, 'petrified', now)) continue;
    u.attackCd = Math.max(0, u.attackCd - dt);

    // resolve current target
    let target = units.find(x => x.id === u.state.attackTargetId && x.alive) ?? null;
    let targetBuilding: Building | null = null;

    // acquisition
    if (!target && !targetBuilding) {
      if (isWarriorJob(u.state.job)) {
        const range = aggroTiles(u) * TILE;
        target = nearestEnemy(u, units, range);
        if (!target) targetBuilding = nearestEnemyBuilding(u, buildings, range);
      }
      // non-warriors only fight via retaliation (attackTargetId set on hit)
    }
    if (target) u.state.attackTargetId = target.id;

    const w = weaponOf(u);
    const strBonus = Math.max(0, effectiveStat(u, 'str', now) - 4);
    // Military research (original-design scaling: +20% dmg / -15% cooldown per point)
    const dmgMult = 1 + 0.2 * (getBonus?.(u.faction, 'weaponDamageBonus') ?? 0);
    const cdMult = Math.max(0.5, 1 - 0.15 * (getBonus?.(u.faction, 'refillRateBonus') ?? 0));

    if (target) {
      const d = Math.hypot(target.pos.x - u.pos.x, target.pos.y - u.pos.y);
      if (d <= w.range) {
        u.target = null;
        if (u.attackCd <= 0) {
          u.attackCd = w.cooldown * cdMult;
          const armor = effectiveStat(target, 'armor', now);
          const dmg = Math.max(1, Math.round((w.damage + strBonus - armor * 0.4) * dmgMult));
          target.hp -= dmg;
          // retaliation: victim fights back if able
          if (target.alive && !isWarriorJob(target.state.job)) {
            target.state.attackTargetId = u.id;
          }
          if (target.hp <= 0) {
            target.hp = 0; target.alive = false;
            result.deaths.push(target);
          }
        }
      } else {
        // chase — warriors pursue; others only close to melee range
        const chase = isWarriorJob(u.state.job) || d <= MELEE_RANGE * 2;
        if (chase) u.target = { x: target.pos.x, y: target.pos.y };
      }
    } else if (targetBuilding) {
      const c = buildingCenter(targetBuilding);
      const reach = Math.max(w.range, (targetBuilding.w + targetBuilding.h) * TILE * 0.4);
      const d = Math.hypot(c.x - u.pos.x, c.y - u.pos.y);
      if (d <= reach) {
        u.target = null;
        if (u.attackCd <= 0) {
          u.attackCd = w.cooldown * cdMult;
          const dmg = Math.max(1, Math.round((w.damage + strBonus - targetBuilding.def.armor * 0.4) * dmgMult));
          targetBuilding.hp -= dmg;
          if (targetBuilding.hp <= 0) {
            targetBuilding.hp = 0;
            result.buildingDeaths.push(targetBuilding);
          }
        }
      } else {
        u.target = { x: c.x, y: c.y };
      }
      // warriors remember building target via attackTargetId=-buildingId? keep simple: re-acquire next tick
      u.state.attackTargetId = null;
    } else {
      u.state.attackTargetId = null;
    }
  }

  return result;
}
