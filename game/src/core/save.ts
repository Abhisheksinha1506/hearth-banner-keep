// Save/load — versioned JSON snapshot of full game state (v5).
// v5 adds: per-faction resources/research, depleted node amounts, mission
// state, sim time, and stable entity ids so mid-mission saves round-trip.

import type { World } from '../sim/world';
import type { Unit, UnitState } from '../sim/unit';
import type { Building } from '../sim/building';
import type { ResearchState } from '../sim/research';
import type { MissionSpec, MissionState } from '../sim/mission';
import type { FactionId, Resources } from './types';

export const SAVE_VERSION = 5;

export interface SaveData {
  saveVersion: number;
  seed: number;
  world: { width: number; height: number };
  /** world gen seed for the map (world.seed may differ from ?seed) */
  mapSeed: number;
  units: Array<{
    id: number; kind: string; faction: FactionId;
    pos: { x: number; y: number }; speed: number; sightRadius: number;
    stats: Unit['stats']; alive: boolean; hp: number; maxHp: number;
    buffs: Unit['buffs']; state: UnitState; attackCd: number;
  }>;
  buildings: Array<{
    id: number; kind: string; def: Building['def']; faction: FactionId;
    w: number; h: number; tx: number; ty: number;
    hp: number; maxHp: number; complete: boolean;
    pendingKind: string | null; pendingDef: Building['pendingDef'];
    claimedBy: number | null; buildTimer: number;
  }>;
  /** depleted node amounts keyed by node id (world regen restores full) */
  nodes: Array<{ id: number; amount: number }>;
  factionRes: Record<FactionId, Resources>;
  research: Record<FactionId, ResearchState>;
  mission: { spec: MissionSpec | null; state: MissionState | null } | null;
  simTime: number;
  playerFaction: FactionId;
}

export function serialize(
  world: World, units: Unit[], buildings: Building[],
  factionRes: Record<FactionId, Resources>,
  research: Record<FactionId, ResearchState>,
  missionSpec: MissionSpec | null, mission: MissionState | null,
  simTime: number, playerFaction: FactionId,
): SaveData {
  return {
    saveVersion: SAVE_VERSION,
    seed: world.seed,
    world: { width: world.width, height: world.height },
    mapSeed: world.seed,
    units: units.map(u => ({
      id: u.id, kind: u.kind, faction: u.faction,
      pos: { ...u.pos }, speed: u.speed, sightRadius: u.sightRadius,
      stats: { ...u.stats }, alive: u.alive,
      hp: u.hp, maxHp: u.maxHp, buffs: u.buffs.map(b => ({ ...b })),
      state: { ...u.state }, attackCd: u.attackCd,
    })),
    buildings: buildings.map(b => ({
      id: b.id, kind: b.kind, def: b.def, faction: b.faction,
      w: b.w, h: b.h, tx: b.tx, ty: b.ty,
      hp: b.hp, maxHp: b.maxHp, complete: b.complete,
      pendingKind: b.pendingKind, pendingDef: b.pendingDef,
      claimedBy: b.claimedBy, buildTimer: b.buildTimer,
    })),
    nodes: world.nodes.map(n => ({ id: n.id, amount: n.amount })),
    factionRes: JSON.parse(JSON.stringify(factionRes)),
    research: JSON.parse(JSON.stringify(research)),
    mission: missionSpec || mission
      ? {
          spec: missionSpec,
          state: mission
            ? JSON.parse(JSON.stringify({ ...mission, spec: undefined }))
            : null,
        }
      : null,
    simTime,
    playerFaction,
  };
}

export function deserialize(raw: string): SaveData {
  const data = JSON.parse(raw) as SaveData;
  if (data.saveVersion !== SAVE_VERSION) {
    throw new Error(`Unsupported save version ${data.saveVersion} (expected ${SAVE_VERSION})`);
  }
  return data;
}
