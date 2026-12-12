// Magic — mana economy, worship generation, and all 26 rituals.
// Ritual names/types/costs from entities.json rituals[] (Release 1.2 values).
// Retail costs are campaign-scale (10k–100k mana); we rescale by
// MANA_DIVISOR for playable pacing — Open Decision #1, original design.
// Effect details beyond the tutorial's stated notes are original design
// approximations (exact spell mechanics unknown, wiki/12).

import { TILE, type World } from './world';
import type { Unit } from './unit';
import { addBuff, effectiveStat } from './unit';
import type { Building } from './building';
import { buildingCenter, buildingSize, canPlace } from './building';
import { makeBuilding } from './building';
import type { FactionId, Religion, Resources, Vec2 } from '../core/types';
import { loadData } from '../core/data';

export const MANA_DIVISOR = 600; // 60,000 retail → 100 mana (one totem cap)

export interface Ritual {
  id: number; name: string; type: 'ALL' | Religion; cost: number;
}

export interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; color: string; size: number;
}

export interface Zone {
  kind: 'tarpit' | 'plague' | 'tornado' | 'geyser';
  x: number; y: number; radius: number; // px
  until: number;   // sim-time
  dps?: number;    // damage per second to units inside
  slow?: number;   // speed multiplier while inside
}

export interface CastContext {
  world: World;
  units: Unit[];
  buildings: Building[];
  resources: Resources;
  simTime: number;
  rng: () => number;
  playerFaction: FactionId;
  playerReligion: Religion;
  particles: Particle[];
  zones: Zone[];
  /** spawn a unit (Raise Dead) — injected by main to keep sim decoupled */
  spawnUnit?: (kind: string, faction: FactionId, pos: Vec2) => Unit;
  /** remove a building (Reclaim) */
  removeBuilding?: (b: Building) => void;
}

export function rituals(): Ritual[] {
  return (loadData().entities.rituals as Ritual[]);
}

/** Rituals a faction may cast: ALL + own religion (god-gating per wiki/05). */
export function availableRituals(religion: Religion): Ritual[] {
  return rituals().filter(r => r.type === 'ALL' || r.type === religion);
}

/** Effective mana cost after rescaling. Sacrifice/Reclaim are free (cost 0). */
export function manaCost(r: Ritual): number {
  return r.cost === 0 ? 0 : Math.max(1, Math.ceil(r.cost / MANA_DIVISOR));
}

// ---- mana capacity ----

const TIER_CAPACITY: Record<string, number> = { totem: 100, altar: 200, temple: 1000 };
const TIER_RATE: Record<string, number> = { totem: 2, altar: 4, temple: 8 }; // mana/s — original design

export function manaCapacity(buildings: Building[]): number {
  let cap = 0;
  for (const b of buildings) {
    if (!b.complete) continue;
    for (const [k, v] of Object.entries(TIER_CAPACITY)) {
      if (b.kind.endsWith(`_${k}`)) cap += v;
    }
  }
  return cap;
}

/** Worship generation for one tick — returns mana generated. */
export function worshipTick(u: Unit, buildings: Building[], resources: Resources, dt: number): number {
  const s = u.state;
  if (s.job !== 'worshipper' && s.job !== 'shaman') return 0;
  const site = buildings.find(b => b.id === s.targetBuildingId);
  if (!site || !site.complete) return 0;
  const tier = site.kind.endsWith('_temple') ? 'temple' : site.kind.endsWith('_altar') ? 'altar' : site.kind.endsWith('_totem') ? 'totem' : null;
  if (!tier) return 0;
  // Stated rule (wiki/05): only shamans pray at temples.
  if (tier === 'temple' && !u.kind.includes('shaman')) return 0;
  const c = buildingCenter(site);
  if (Math.hypot(u.pos.x - c.x, u.pos.y - c.y) > 60) return 0;
  const cap = manaCapacity(buildings);
  const gain = Math.min(TIER_RATE[tier] * dt, Math.max(0, cap - resources.mana));
  resources.mana += gain;
  return gain;
}

// ---- targeting ----

export type TargetKind = 'unit' | 'allyUnit' | 'building' | 'ground' | 'area';

/** What a ritual needs aimed at. */
export function targetKind(r: Ritual): TargetKind {
  switch (r.name) {
    case 'Create Shaman': case 'Create Hero': case 'Disenchant':
    case 'Sacrifice': case 'Stoneskin': case 'Enrage':
    case 'Eagle Sight': case 'Water Walking':
      return 'allyUnit';
    case 'Immolate': case 'Petrify':
      return 'unit';
    case 'Reclaim':
      return 'building';
    case 'Heal Land': case 'Earthquake': case 'Volcano':
    case 'Plague': case 'Lightning Bolt': case 'Meteor': case 'Geyser': case 'Tornado':
      return 'area';
    default: // Create Totem/Altar/Temple, Land Bridge, Create Tarpit, Raise Dead
      return 'ground';
  }
}

function unitAt(ctx: CastContext, p: Vec2, faction?: FactionId): Unit | null {
  let best: Unit | null = null, bd = 20 * 20;
  for (const u of ctx.units) {
    if (!u.alive) continue;
    if (faction && u.faction !== faction) continue;
    const d = (u.pos.x - p.x) ** 2 + (u.pos.y - p.y) ** 2;
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}

function buildingAt(ctx: CastContext, p: Vec2, faction?: FactionId): Building | null {
  const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
  for (const b of ctx.buildings) {
    if (faction && b.faction !== faction) continue;
    if (tx >= b.tx && tx < b.tx + b.w && ty >= b.ty && ty < b.ty + b.h) return b;
  }
  return null;
}

/** Preview validity for the targeting ghost (red X equivalent). */
export function validTarget(r: Ritual, ctx: CastContext, p: Vec2): boolean {
  const kind = targetKind(r);
  switch (kind) {
    case 'allyUnit': {
      const u = unitAt(ctx, p, ctx.playerFaction);
      if (!u) return false;
      if (r.name === 'Create Shaman') return !u.kind.includes('shaman');
      if (r.name === 'Create Hero') return u.kind.endsWith('_male') && !u.kind.includes('shaman');
      return true;
    }
    case 'unit': return !!unitAt(ctx, p); // any living unit (enemies in M6)
    case 'building': {
      const b = buildingAt(ctx, p, ctx.playerFaction);
      return !!b && b.complete && b.kind !== 'marker_post';
    }
    case 'ground': {
      if (r.name.startsWith('Create ') && r.name !== 'Create Tarpit' && r.name !== 'Create Shaman' && r.name !== 'Create Hero') {
        // Create Totem/Altar/Temple → religious building of player's god, on valid terrain
        const tier = r.name.replace('Create ', '').toLowerCase();
        const kind = `${ctx.playerReligion.toLowerCase()}_${tier}`;
        const def = (loadData().entities.buildings as Record<string, Parameters<typeof makeBuilding>[1]>)[kind];
        if (!def) return false;
        const { w, h } = buildingSize(kind);
        const tx = Math.floor(p.x / TILE) - Math.floor(w / 2);
        const ty = Math.floor(p.y / TILE) - Math.floor(h / 2);
        return canPlace(ctx.world, ctx.buildings, kind, tx, ty);
      }
      if (r.name === 'Raise Dead') return ctx.world.isWalkable(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
      if (r.name === 'Create Tarpit') return ctx.world.isWalkable(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
      if (r.name === 'Land Bridge') {
        // needs water near target
        const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
          if (ctx.world.terrainAt(tx + dx, ty + dy) === 'water') return true;
        return false;
      }
      return true;
    }
    case 'area': return true;
  }
}

// ---- effects ----

function damageUnit(u: Unit, amount: number): void {
  if (!u.alive) return;
  u.hp -= amount;
  if (u.hp <= 0) { u.hp = 0; u.alive = false; }
}

function damageBuilding(b: Building, amount: number): void {
  b.hp -= amount;
  if (b.hp <= 0) b.hp = 0; // swept by main loop
}

function burst(ctx: CastContext, x: number, y: number, color: string, n: number, speed = 120): void {
  for (let i = 0; i < n; i++) {
    const a = ctx.rng() * Math.PI * 2, v = speed * (0.3 + ctx.rng() * 0.7);
    ctx.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0, maxLife: 0.6 + ctx.rng() * 0.5, color, size: 2 + ctx.rng() * 3,
    });
  }
}

function unitsInRadius(ctx: CastContext, p: Vec2, radiusPx: number, faction?: FactionId): Unit[] {
  return ctx.units.filter(u => u.alive && (!faction || u.faction === faction) &&
    Math.hypot(u.pos.x - p.x, u.pos.y - p.y) <= radiusPx);
}

function buildingsInRadius(ctx: CastContext, p: Vec2, radiusPx: number, faction?: FactionId): Building[] {
  return ctx.buildings.filter(b => {
    if (faction && b.faction !== faction) return false;
    const c = buildingCenter(b);
    return Math.hypot(c.x - p.x, c.y - p.y) <= radiusPx + Math.max(b.w, b.h) * TILE / 2;
  });
}

/** Cast a ritual. Caller must check mana + validity first. Returns flavor msg. */
export function castRitual(r: Ritual, ctx: CastContext, p: Vec2): string {
  const now = ctx.simTime;
  const enemy = (u: Unit) => u.faction !== ctx.playerFaction;

  switch (r.name) {
    // ---- ALL ----
    case 'Create Shaman': {
      const u = unitAt(ctx, p, ctx.playerFaction)!;
      const f = (loadData().factions.factions as Record<string, { shamanUnit: string; name: string }>)[u.faction];
      u.kind = f.shamanUnit;
      return `${f.name} shaman created`;
    }
    case 'Create Hero': {
      const u = unitAt(ctx, p, ctx.playerFaction)!;
      u.kind = 'hero';
      u.stats.str += 2; u.stats.armor += 2;
      u.maxHp += 20; u.hp += 20;
      burst(ctx, u.pos.x, u.pos.y, '#f0d060', 24);
      return 'Hero empowered';
    }
    case 'Disenchant': {
      const u = unitAt(ctx, p) ?? unitAt(ctx, p, ctx.playerFaction);
      if (u) u.buffs = [];
      return 'Magic dispelled';
    }
    case 'Sacrifice': {
      const u = unitAt(ctx, p, ctx.playerFaction)!;
      u.alive = false;
      // Sacrifice yields mana = Spirit (stated); rescaled ×10 for pacing — original design
      ctx.resources.mana = Math.min(manaCapacity(ctx.buildings), ctx.resources.mana + effectiveStat(u, 'spirit', now) * 10);
      burst(ctx, u.pos.x, u.pos.y, '#a040c0', 20);
      return 'Tribestalker sacrificed';
    }
    case 'Reclaim': {
      const b = buildingAt(ctx, p, ctx.playerFaction)!;
      const refundW = Math.floor(b.def.wood / 4), refundS = Math.floor(b.def.stone / 4);
      ctx.resources.wood += refundW; ctx.resources.stone += refundS;
      ctx.removeBuilding?.(b);
      return `Reclaimed (${refundW}w ${refundS}s recovered)`;
    }
    case 'Create Totem': case 'Create Altar': case 'Create Temple': {
      const tier = r.name.replace('Create ', '').toLowerCase();
      const kind = `${ctx.playerReligion.toLowerCase()}_${tier}`;
      const def = (loadData().entities.buildings as Record<string, Parameters<typeof makeBuilding>[1]>)[kind];
      const { w, h } = buildingSize(kind);
      const tx = Math.floor(p.x / TILE) - Math.floor(w / 2);
      const ty = Math.floor(p.y / TILE) - Math.floor(h / 2);
      ctx.buildings.push(makeBuilding(kind, def, ctx.playerFaction, tx, ty));
      burst(ctx, p.x, p.y, '#8a6ac0', 30);
      return `${def.name} raised`;
    }

    // ---- EARTH ----
    case 'Stoneskin': {
      const u = unitAt(ctx, p, ctx.playerFaction)!;
      addBuff(u, 'armor', 4, now + 90);
      burst(ctx, u.pos.x, u.pos.y, '#8a8a9a', 16);
      return 'Stoneskin cast';
    }
    case 'Heal Land': {
      let healed = 0;
      for (const b of buildingsInRadius(ctx, p, 4 * TILE, ctx.playerFaction)) {
        if (b.hp < b.maxHp) { b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.5); healed++; }
      }
      burst(ctx, p.x, p.y, '#60c080', 30);
      return healed ? `Land healed (${healed} structures)` : 'Nothing to heal';
    }
    case 'Petrify': {
      const target = unitsInRadius(ctx, p, 24).find(enemy) ?? unitAt(ctx, p);
      if (target) { addBuff(target, 'petrified', 0, now + 60); burst(ctx, target.pos.x, target.pos.y, '#9a9ab0', 20); }
      return 'Petrify cast';
    }
    case 'Land Bridge': {
      const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
      let n = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const x = tx + dx, y = ty + dy;
        if (ctx.world.inBounds(x, y) && ctx.world.terrainAt(x, y) === 'water') {
          ctx.world.terrain[ctx.world.idx(x, y)] = 'sand';
          ctx.world.walkable[ctx.world.idx(x, y)] = 1;
          n++;
        }
      }
      burst(ctx, p.x, p.y, '#c0a060', 40);
      return `Land bridge raised (${n} tiles)`;
    }
    case 'Earthquake': {
      for (const u of unitsInRadius(ctx, p, 4 * TILE)) if (enemy(u)) damageUnit(u, 60);
      for (const b of buildingsInRadius(ctx, p, 4 * TILE)) if (b.faction !== ctx.playerFaction) damageBuilding(b, 40);
      burst(ctx, p.x, p.y, '#a08050', 60, 200);
      return 'Earthquake!';
    }
    case 'Volcano': {
      for (const u of unitsInRadius(ctx, p, 4 * TILE)) damageUnit(u, 80);
      for (const b of buildingsInRadius(ctx, p, 4 * TILE)) damageBuilding(b, 60);
      const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
      if (ctx.world.inBounds(tx, ty)) {
        ctx.world.terrain[ctx.world.idx(tx, ty)] = 'rock';
        ctx.world.walkable[ctx.world.idx(tx, ty)] = 0;
      }
      burst(ctx, p.x, p.y, '#e06020', 80, 240);
      return 'Volcano erupts!';
    }

    // ---- DEATH ----
    case 'Enrage': {
      const u = unitAt(ctx, p, ctx.playerFaction)!;
      addBuff(u, 'str', 3, now + 60); addBuff(u, 'spd', 2, now + 60);
      burst(ctx, u.pos.x, u.pos.y, '#c03030', 18);
      return 'Enraged';
    }
    case 'Immolate': {
      const u = unitsInRadius(ctx, p, 24).find(enemy) ?? unitAt(ctx, p);
      if (u) { damageUnit(u, 60); burst(ctx, u.pos.x, u.pos.y, '#e08020', 30); }
      return 'Immolated';
    }
    case 'Inferno': {
      for (const u of unitsInRadius(ctx, p, 3 * TILE)) if (enemy(u)) damageUnit(u, 70);
      for (const b of buildingsInRadius(ctx, p, 3 * TILE)) if (b.faction !== ctx.playerFaction) damageBuilding(b, 40);
      burst(ctx, p.x, p.y, '#e04020', 70, 220);
      return 'Inferno!';
    }
    case 'Create Tarpit': {
      ctx.zones.push({ kind: 'tarpit', x: p.x, y: p.y, radius: 3 * TILE, until: now + 60, slow: 0.5 });
      burst(ctx, p.x, p.y, '#3a2a1a', 30);
      return 'Tarpit created';
    }
    case 'Raise Dead': {
      if (ctx.spawnUnit) {
        const z = ctx.spawnUnit('zombie', ctx.playerFaction, p);
        z.state.job = 'zombie';
        burst(ctx, p.x, p.y, '#70a050', 30);
        return `Zombie raised (${z.id})`;
      }
      return 'Raise Dead failed';
    }
    case 'Plague': {
      ctx.zones.push({ kind: 'plague', x: p.x, y: p.y, radius: 4 * TILE, until: now + 30, dps: 3 });
      burst(ctx, p.x, p.y, '#60a040', 40);
      return 'Plague spreads';
    }

    // ---- SKY ----
    case 'Eagle Sight': {
      const u = unitAt(ctx, p, ctx.playerFaction)!;
      const boost = effectiveStat(u, 'spirit', now);
      addBuff(u, 'smarts', boost, now + 120);
      addBuff(u, 'sight', 2, now + 120);
      burst(ctx, u.pos.x, u.pos.y, '#7ab0e0', 24);
      return `Eagle Sight (+${boost} Smarts)`;
    }
    case 'Water Walking': {
      const u = unitAt(ctx, p, ctx.playerFaction)!;
      addBuff(u, 'waterwalk', 0, now + 300);
      burst(ctx, u.pos.x, u.pos.y, '#50b0d0', 20);
      return 'Water Walking';
    }
    case 'Lightning Bolt': {
      // accurate, weak vs armor (stated) — flat 30 in small radius
      for (const u of unitsInRadius(ctx, p, 1.5 * TILE)) if (enemy(u)) damageUnit(u, 30);
      burst(ctx, p.x, p.y, '#a0e0ff', 40, 260);
      return 'Lightning Bolt!';
    }
    case 'Meteor': {
      // "usually destroys the unit it hits, less accurate" (stated)
      const hit = ctx.rng() < 0.8;
      const tx = hit ? p.x : p.x + (ctx.rng() - 0.5) * 3 * TILE;
      const ty = hit ? p.y : p.y + (ctx.rng() - 0.5) * 3 * TILE;
      for (const u of unitsInRadius(ctx, { x: tx, y: ty }, 2 * TILE)) if (enemy(u)) damageUnit(u, 100);
      for (const b of buildingsInRadius(ctx, { x: tx, y: ty }, 2 * TILE)) if (b.faction !== ctx.playerFaction) damageBuilding(b, 60);
      burst(ctx, tx, ty, '#ff8030', 80, 280);
      return hit ? 'Meteor impact!' : 'Meteor goes astray!';
    }
    case 'Geyser': {
      for (const u of unitsInRadius(ctx, p, 3 * TILE)) if (enemy(u)) damageUnit(u, 40);
      ctx.zones.push({ kind: 'geyser', x: p.x, y: p.y, radius: 2 * TILE, until: now + 3 });
      burst(ctx, p.x, p.y, '#40c0e0', 60, 240);
      return 'Geyser erupts!';
    }
    case 'Tornado': {
      ctx.zones.push({ kind: 'tornado', x: p.x, y: p.y, radius: 3 * TILE, until: now + 12, dps: 5 });
      burst(ctx, p.x, p.y, '#c0c8d0', 50);
      return 'Tornado forms';
    }
    default:
      return `${r.name} — effect not yet implemented`;
  }
}

// ---- zone lifecycle (called once per sim tick by main) ----

/** Damage-over-time zones (plague/tornado) + expiry. Tarpit/geyser are
 *  movement/visual only. Plague hits ALL units in radius — original design
 *  (friendly-fire ambiguity unresolved in sources, wiki/12). */
export function tickZones(zones: Zone[], units: Unit[], buildings: Building[], dt: number, now: number): void {
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i];
    if (now >= z.until) { zones.splice(i, 1); continue; }
    if (!z.dps) continue;
    for (const u of units) {
      if (!u.alive) continue;
      if (Math.hypot(u.pos.x - z.x, u.pos.y - z.y) <= z.radius) damageUnit(u, z.dps * dt);
    }
    for (const b of buildings) {
      if (b.hp > 0 && Math.hypot(buildingCenter(b).x - z.x, buildingCenter(b).y - z.y) <= z.radius) {
        damageBuilding(b, z.dps * dt * 0.5);
      }
    }
  }
}

/** Speed multiplier at a point (tarpit slows). */
export function zoneSpeedMult(zones: Zone[], x: number, y: number, now: number): number {
  let mult = 1;
  for (const z of zones) {
    if (z.slow && now < z.until && Math.hypot(x - z.x, y - z.y) <= z.radius) mult *= z.slow;
  }
  return mult;
}
