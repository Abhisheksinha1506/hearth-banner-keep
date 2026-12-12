// Save restoration — rebuild world/units/buildings/meta from SaveData.
// Pure sim (no DOM) so save round-trips are headless-testable.

import { World } from './world';
import { makeUnit, reserveUnitIds, type Unit } from './unit';
import { makeBuilding, reserveBuildingIds, type Building } from './building';
import { makeResearch, type ResearchState } from './research';
import type { SaveData } from '../core/save';
import type { FactionId, Resources } from '../core/types';
import { ZERO_RESOURCES } from '../core/types';
import type { EventBus } from '../core/events';
import type { MissionSpec, MissionState } from './mission';

/** Fresh world from the save's map seed, with node amounts restored. */
export function restoreWorld(save: SaveData, events?: EventBus): World {
  const world = new World(save.world.width, save.world.height, save.mapSeed ?? save.seed, events);
  const byId = new Map(save.nodes.map(n => [n.id, n.amount]));
  for (const n of world.nodes) {
    const amt = byId.get(n.id);
    if (amt !== undefined) { n.amount = amt; n.maxAmount = Math.max(n.maxAmount, amt); }
  }
  return world;
}

export function restoreUnits(save: SaveData): Unit[] {
  const out: Unit[] = [];
  let maxId = 0;
  for (const s of save.units) {
    const u = makeUnit(s.kind, s.faction, { ...s.pos }, s.speed, s.sightRadius, { ...s.stats });
    u.id = s.id; u.alive = s.alive; u.hp = s.hp; u.maxHp = s.maxHp;
    u.buffs = s.buffs.map(b => ({ ...b }));
    u.state = { ...s.state };
    u.attackCd = s.attackCd;
    u.target = null;
    out.push(u);
    if (s.id > maxId) maxId = s.id;
  }
  reserveUnitIds(maxId);
  return out;
}

export function restoreBuildings(save: SaveData): Building[] {
  const out: Building[] = [];
  let maxId = 0;
  for (const s of save.buildings) {
    const b = makeBuilding(s.kind, s.def, s.faction, s.tx, s.ty);
    b.id = s.id; b.w = s.w; b.h = s.h;
    b.hp = s.hp; b.maxHp = s.maxHp; b.complete = s.complete;
    b.pendingKind = s.pendingKind; b.pendingDef = s.pendingDef;
    b.claimedBy = s.claimedBy; b.buildTimer = s.buildTimer;
    out.push(b);
    if (s.id > maxId) maxId = s.id;
  }
  reserveBuildingIds(maxId);
  return out;
}

export function restoreFactionRes(save: SaveData): Record<FactionId, Resources> {
  const out = {
    cromagnon: { ...ZERO_RESOURCES }, neanderthal: { ...ZERO_RESOURCES },
    saurian: { ...ZERO_RESOURCES }, wildlife: { ...ZERO_RESOURCES },
  } as Record<FactionId, Resources>;
  for (const f of Object.keys(out) as FactionId[]) {
    Object.assign(out[f], save.factionRes?.[f] ?? {});
  }
  return out;
}

export function restoreResearch(save: SaveData): Record<FactionId, ResearchState> {
  const base = {
    cromagnon: makeResearch(), neanderthal: makeResearch(),
    saurian: makeResearch(), wildlife: makeResearch(),
  } as Record<FactionId, ResearchState>;
  for (const f of Object.keys(base) as FactionId[]) {
    const r = save.research?.[f];
    if (r) Object.assign(base[f], r);
  }
  return base;
}

/** Reattach the spec object to a restored MissionState (spec was stripped for JSON). */
export function restoreMission(save: SaveData): { spec: MissionSpec | null; state: MissionState | null } {
  const m = save.mission;
  if (!m) return { spec: null, state: null };
  if (!m.state) return { spec: m.spec, state: null };
  return { spec: m.spec, state: { ...m.state, spec: m.spec! } as MissionState };
}
