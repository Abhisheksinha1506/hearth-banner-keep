// Building entity — placed structures. Full construction/signpost flow is M4;
// this milestone needs completed buildings as gather dropoffs, research
// (campfire), worship (religious), and breeding (hut) sites.

import { TILE, type World } from './world';
import type { BuildingDef, FactionId } from '../core/types';

let nextBuildingId = 1;

/** Advance the id counter past restored ids (save/load, M9). */
export function reserveBuildingIds(maxId: number): void {
  if (maxId >= nextBuildingId) nextBuildingId = maxId + 1;
}

export interface Building {
  id: number;
  kind: string;            // entities.json buildings key
  def: BuildingDef;
  faction: FactionId;
  /** footprint in tiles */
  w: number; h: number;
  /** top-left tile */
  tx: number; ty: number;
  hp: number;
  maxHp: number;
  complete: boolean;
  /** Signpost state: marker_post awaiting a Builder (M4). */
  pendingKind: string | null;
  pendingDef: BuildingDef | null;
  claimedBy: number | null;   // builder unit id working this site
  buildTimer: number;         // seconds remaining (0 = done/idle)
}

export function buildingSize(kind: string): { w: number; h: number } {
  // Original footprint sizes unknown (wiki/12) — original design: 2x2 default,
  // 3x3 for armories/temples, 1x1 for fields/cisterns.
  if (kind.includes('temple') || kind.includes('armory') || kind === 'rock_idol') return { w: 3, h: 3 };
  if (kind.includes('field') || kind.includes('corral') || kind.includes('hive') || kind === 'road' || kind === 'trench') return { w: 2, h: 2 };
  return { w: 2, h: 2 };
}

export function makeBuilding(kind: string, def: BuildingDef, faction: FactionId, tx: number, ty: number): Building {
  const { w, h } = buildingSize(kind);
  const maxHp = Math.max(20, def.str * 4 + def.armor * 4);
  return {
    id: nextBuildingId++, kind, def, faction, w, h, tx, ty,
    hp: maxHp, maxHp, complete: true,
    pendingKind: null, pendingDef: null, claimedBy: null, buildTimer: 0,
  };
}

/** Create a signpost (marker_post) for a pending construction.
 *  `def` = target building def (stored as pendingDef); `markerDef` = the
 *  marker_post entity's own def used for the signpost's stats. */
export function makeSignpost(kind: string, def: BuildingDef, markerDef: BuildingDef, faction: FactionId, tx: number, ty: number): Building {
  const marker = makeBuilding('marker_post', markerDef, faction, tx, ty);
  marker.pendingKind = kind;
  marker.pendingDef = def;
  return marker;
}

/** Build duration in seconds — original design (sources give no build times). */
export function constructionTime(def: BuildingDef): number {
  return 5 + (def.wood + def.stone) * 0.4;
}

/** Center of building in px. */
export function buildingCenter(b: Building): { x: number; y: number } {
  return { x: (b.tx + b.w / 2) * TILE, y: (b.ty + b.h / 2) * TILE };
}

/** Can a building footprint be placed at tile (tx,ty)? Terrain + occupancy checks. */
export function canPlace(world: World, buildings: Building[], kind: string, tx: number, ty: number): boolean {
  const { w, h } = buildingSize(kind);
  for (let y = ty; y < ty + h; y++) {
    for (let x = tx; x < tx + w; x++) {
      if (!world.inBounds(x, y)) return false;
      const t = world.terrainAt(x, y);
      // Terrain constraints from wiki/08:
      if (kind === 'wheat_field' && !(t === 'grass' || t === 'dirt')) return false;
      if (kind === 'raft' && t !== 'water') return false;
      if ((t === 'water' || t === 'rock') && kind !== 'raft') return false;
      // occupancy
      for (const b of buildings) {
        if (x >= b.tx && x < b.tx + b.w && y >= b.ty && y < b.ty + b.h) return false;
      }
    }
  }
  return true;
}
