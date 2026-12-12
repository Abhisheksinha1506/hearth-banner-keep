// Research — Thinkers at the Campfire advance the current node in a track.
// Track/node names come from data/research.json (text.ini); costs/durations
// are original-design placeholders (wiki/06, wiki/12).
// "Next In Branch" auto-advance is documented (wiki/06): completing a node
// keeps research inside the same track until it is exhausted.
// Node costs are paid in wood — original design (currency unknown, wiki/12).

import type { GameData } from '../core/data';
import type { Resources } from '../core/types';

export interface ResearchState {
  /** node id currently being researched, null = between nodes */
  currentNode: string | null;
  /** seconds accumulated on currentNode */
  progress: number;
  /** completed node ids */
  completed: string[];
  /** aggregated numeric effects, e.g. { woodGatherMultiplier: 2 } */
  bonuses: Record<string, number>;
  /** unlock flags from effects.unlockBuilding / unlockUnit / unlockVehicle */
  unlocks: Record<string, boolean>;
  /** track the thinker is working; null = auto (first incomplete overall) */
  focusTrack: string | null;
}

export function makeResearch(): ResearchState {
  return { currentNode: null, progress: 0, completed: [], bonuses: {}, unlocks: {}, focusTrack: null };
}

interface ResearchNode {
  id: string; name: string; cost?: number; duration?: number;
  effects?: Record<string, number | string | boolean>;
}
interface ResearchTrack { name: string; nodes: ResearchNode[] }

function allNodes(data: GameData): { trackId: string; track: ResearchTrack; node: ResearchNode; index: number }[] {
  const out: { trackId: string; track: ResearchTrack; node: ResearchNode; index: number }[] = [];
  for (const [trackId, track] of Object.entries(data.research.tracks as unknown as Record<string, ResearchTrack>)) {
    track.nodes.forEach((node, index) => out.push({ trackId, track, node, index }));
  }
  return out;
}

/**
 * Next node to research: the focus track's first incomplete node if set,
 * otherwise the first incomplete node overall (auto "Next In Branch").
 */
function nextNode(rs: ResearchState, data: GameData) {
  const entries = allNodes(data);
  if (rs.focusTrack) {
    const inTrack = entries.find(e => e.trackId === rs.focusTrack && !rs.completed.includes(e.node.id));
    if (inTrack) return inTrack;
  }
  return entries.find(e => !rs.completed.includes(e.node.id)) ?? null;
}

export function currentNodeInfo(rs: ResearchState, data: GameData) {
  if (!rs.currentNode) return null;
  for (const entry of allNodes(data)) {
    if (entry.node.id === rs.currentNode) return entry;
  }
  return null;
}

/** Player-facing track picker (M7 UI). */
export function setFocusTrack(rs: ResearchState, trackId: string | null): void {
  rs.focusTrack = trackId;
  // Restart node selection so the new track takes effect promptly.
  if (rs.currentNode) { rs.currentNode = null; rs.progress = 0; }
}

/** Wood cost of the node currently being researched (0 if none/free). */
export function currentNodeCost(rs: ResearchState, data: GameData): number {
  return currentNodeInfo(rs, data)?.node.cost ?? 0;
}

/**
 * Advance research. `activeThinkers` = thinkers physically at a campfire.
 * `resources` (optional) gates node start on the node's wood cost.
 * Returns name of node completed this tick, or null.
 */
export function researchTick(
  rs: ResearchState, data: GameData, dt: number, activeThinkers: number,
  resources?: Resources,
): string | null {
  if (activeThinkers <= 0) return null;
  if (!rs.currentNode) {
    const nxt = nextNode(rs, data);
    if (!nxt) return null; // tree exhausted
    const cost = nxt.node.cost ?? 0;
    if (resources && cost > 0) {
      if (resources.wood < cost) return null; // can't afford — stall at 0%
      resources.wood -= cost;
    }
    rs.currentNode = nxt.node.id;
    rs.progress = 0;
  }
  const info = currentNodeInfo(rs, data);
  if (!info) { rs.currentNode = null; return null; }
  const duration = info.node.duration ?? 30;
  rs.progress += dt;
  if (rs.progress < duration) return null;

  // Complete: apply effects, mark done, stay in-branch (Next In Branch).
  rs.completed.push(info.node.id);
  const doneName = info.node.name;
  rs.focusTrack = info.trackId;
  for (const [k, v] of Object.entries(info.node.effects ?? {})) {
    if (k.startsWith('unlock')) {
      rs.unlocks[`${k}:${String(v)}`] = true;
    } else if (typeof v === 'number') {
      rs.bonuses[k] = (rs.bonuses[k] ?? 0) + v;
    }
  }
  rs.currentNode = null;
  rs.progress = 0;
  return doneName;
}

export function researchProgress(rs: ResearchState, data: GameData): { name: string; frac: number } | null {
  const info = currentNodeInfo(rs, data);
  if (!info) return null;
  const duration = info.node.duration ?? 30;
  return { name: info.node.name, frac: Math.min(1, rs.progress / duration) };
}

/** Aggregated bonus lookup used by sim systems. */
export function bonus(rs: ResearchState, key: string): number {
  return rs.bonuses[key] ?? 0;
}

/** Is an unlock flag set, e.g. isUnlocked(rs, 'unlockUnit', 'trex'). */
export function isUnlocked(rs: ResearchState, prefix: 'unlockBuilding' | 'unlockUnit' | 'unlockVehicle', value: string): boolean {
  return !!rs.unlocks[`${prefix}:${value}`];
}
