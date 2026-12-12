// Shared enums & interfaces. Values mirror wiki-documented game concepts;
// numeric IDs match entities.json / research.json where applicable.

export type FactionId = 'cromagnon' | 'neanderthal' | 'saurian' | 'wildlife';
export type Religion = 'EARTH' | 'SKY' | 'DEATH';
export type GodType = Religion | 'ALL';

/** Unit roles documented in text.ini / wiki/06. */
export type Job =
  | 'guard' | 'sentry' | 'warrior'
  | 'gatherer' | 'builder' | 'thinker'
  | 'worshipper' | 'parent'
  | 'hero' | 'shaman' | 'zombie' | 'none';

export type ResourceKind = 'food' | 'wood' | 'stone' | 'bone' | 'gold' | 'silver' | 'mana' | 'egg';

export type Resources = Record<ResourceKind, number>;

export const ZERO_RESOURCES: Resources = {
  food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0,
};

/** Base stat block — fields transcribed from Definitions.ini. */
export interface Stats {
  str: number;
  spd: number;
  smarts: number;
  spirit: number;
  armor: number;
}

/** A tribesperson / creature / vehicle stat block. */
export interface EntityDef {
  name: string;
  str: number; spd?: number | null; smarts: number; spirit: number; armor: number;
  food?: number;
  wood?: number; stone?: number; foodProduced?: number;
  weapons?: Record<string, number | { damage: number; practice: number }>;
  note?: string;
}

export interface RitualDef {
  id: number;
  name: string;
  type: GodType;
  cost: number; // mana — retail Release 1.2 values; per-mode scaling TBD
}

export interface BuildingDef extends EntityDef {
  wood: number;
  stone: number;
  foodProduced: number;
}

/** Terrain types — constraints per wiki/08 (wheat=grass/dirt etc.). */
export type Terrain =
  | 'water' | 'sand' | 'grass' | 'dirt' | 'forest'
  | 'rock' | 'snow' | 'swamp';

/** Resource nodes gatherers harvest. 'egg' = saurian egg-capture (M8). */
export type NodeKind = 'tree' | 'rock' | 'food' | 'bone' | 'gold' | 'silver' | 'egg';

export interface Vec2 { x: number; y: number }

/** Fog-of-war cell states. */
export const FOG_HIDDEN = 0;
export const FOG_EXPLORED = 1;
export const FOG_VISIBLE = 2;

export type FogCell = typeof FOG_HIDDEN | typeof FOG_EXPLORED | typeof FOG_VISIBLE;
