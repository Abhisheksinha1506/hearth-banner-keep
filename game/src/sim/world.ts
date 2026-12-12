// World: tile map, seeded terrain generation, resource nodes,
// fog-of-war grid. Pure sim — no DOM/canvas so vitest can run it headless.
// Terrain constraints honored here (wiki/08):
//   wheat field → grass/dirt only; yak corral → most land; beehive → small footprint.
// Map format of the original (.scn) is unknown (wiki/12) — generation is
// original design: value-noise island with beaches, forest, rock, water.

import { FOG_HIDDEN, FOG_VISIBLE, FOG_EXPLORED, type FogCell, type NodeKind, type Terrain, type Vec2 } from '../core/types';
import { mulberry32, randInt, type Rng } from '../core/rng';
import type { EventBus } from '../core/events';

export const TILE = 32; // px per tile — original tile size unknown; original design

export interface ResourceNode {
  id: number;
  kind: NodeKind;
  x: number; y: number;      // tile coords
  amount: number;            // remaining yield
  maxAmount: number;
}

export class World {
  readonly width: number;
  readonly height: number;
  readonly seed: number;

  /** terrain[y * width + x] */
  readonly terrain: Terrain[];
  /** walkable for ground units (not water/rock) */
  readonly walkable: Uint8Array;
  readonly nodes: ResourceNode[] = [];

  /** fog[y * width + x]: FOG_HIDDEN | FOG_EXPLORED | FOG_VISIBLE */
  readonly fog: FogCell[];

  private nextNodeId = 1;

  constructor(width: number, height: number, seed: number, events?: EventBus) {
    this.width = width;
    this.height = height;
    this.seed = seed;
    this.terrain = new Array<Terrain>(width * height);
    this.walkable = new Uint8Array(width * height);
    this.fog = new Array<FogCell>(width * height).fill(FOG_HIDDEN);
    this.generate(seed);
    events?.emit('world.generated', { seed, width, height });
  }

  idx(x: number, y: number): number { return y * this.width + x; }
  inBounds(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.width && y < this.height; }

  terrainAt(x: number, y: number): Terrain {
    return this.inBounds(x, y) ? this.terrain[this.idx(x, y)] : 'water';
  }
  isWalkable(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.walkable[this.idx(x, y)] === 1;
  }
  nodeAt(x: number, y: number): ResourceNode | undefined {
    return this.nodes.find(n => n.x === x && n.y === y);
  }

  /** Add a resource node dynamically (e.g. corpse→bone drops, M6). */
  addNode(kind: NodeKind, tx: number, ty: number, amount: number): ResourceNode {
    const node: ResourceNode = {
      id: this.nextNodeId++, kind, x: tx, y: ty,
      amount, maxAmount: amount,
    };
    this.nodes.push(node);
    return node;
  }

  /** Reveal tiles within `radius` tiles of a world position (px → tile). */
  reveal(px: number, py: number, radiusTiles: number, events?: EventBus): void {
    const cx = Math.floor(px / TILE), cy = Math.floor(py / TILE);
    const r = Math.ceil(radiusTiles);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > radiusTiles * radiusTiles) continue;
        const x = cx + dx, y = cy + dy;
        if (!this.inBounds(x, y)) continue;
        const i = this.idx(x, y);
        if (this.fog[i] !== FOG_VISIBLE) {
          this.fog[i] = FOG_VISIBLE;
          events?.emit('fog.revealed', { x, y });
        }
      }
    }
  }

  /** Called once per sim tick after all reveals: VISIBLE → EXPLORED. */
  endTick(): void {
    for (let i = 0; i < this.fog.length; i++) {
      if (this.fog[i] === FOG_VISIBLE) this.fog[i] = FOG_EXPLORED;
    }
  }

  beginTick(): void {
    // visible cells were set EXPLORED last tick; reveal() marks them VISIBLE again.
    // No-op here — kept for symmetry/future per-tick state.
  }

  // ---- generation ----

  private generate(seed: number): void {
    const rng = mulberry32(seed);
    const { width: w, height: h } = this;

    // Value noise via layered random grids, bilinear-sampled.
    const noise = makeNoise(rng, 6);
    const moisture = makeNoise(rng, 7);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = this.idx(x, y);
        const nx = x / w, ny = y / h;
        // island falloff: higher noise near center
        const dx = nx - 0.5, dy = ny - 0.5;
        const falloff = 1 - Math.min(1, Math.sqrt(dx * dx + dy * dy) * 1.9);
        const elev = noise(nx * 3, ny * 3) * 0.65 + falloff * 0.55;
        const moist = moisture(nx * 4, ny * 4);

        let t: Terrain;
        if (elev < 0.34) t = 'water';
        else if (elev < 0.40) t = 'sand';
        else if (elev > 0.78 && moist < 0.45) t = 'rock';
        else if (elev > 0.72) t = 'snow';
        else if (moist > 0.62) t = 'forest';
        else if (moist < 0.30) t = 'dirt';
        else t = 'grass';
        // swamp pockets in low-lying moist grass
        if (t === 'grass' && moist > 0.55 && elev < 0.5) t = 'swamp';

        this.terrain[i] = t;
        this.walkable[i] = (t !== 'water' && t !== 'rock') ? 1 : 0;
      }
    }

    // Guarantee a landmass near center so a starting village always fits.
    this.ensureLandCenter(rng);

    // Scatter resource nodes on appropriate terrain.
    this.scatterNodes(rng);
  }

  /** Carve a guaranteed grass/dirt clearing near map center. */
  private ensureLandCenter(rng: Rng): void {
    const cx = Math.floor(this.width / 2), cy = Math.floor(this.height / 2);
    const r = randInt(rng, 4, 6);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const x = cx + dx, y = cy + dy;
        if (!this.inBounds(x, y)) continue;
        const i = this.idx(x, y);
        if (this.terrain[i] === 'water' || this.terrain[i] === 'rock') {
          this.terrain[i] = 'grass';
        }
        // After the carve above, terrain here is never water/rock → walkable.
        this.walkable[i] = 1;
      }
    }
  }

  private scatterNodes(rng: Rng): void {
    const density = 0.03; // nodes per tile — original design
    for (let y = 1; y < this.height - 1; y++) {
      for (let x = 1; x < this.width - 1; x++) {
        if (rng() > density) continue;
        const t = this.terrain[this.idx(x, y)];
        let kind: NodeKind | null = null;
        let amount = 0;
        if ((t === 'forest' || t === 'grass') && rng() < 0.7) { kind = 'tree'; amount = randInt(rng, 20, 60); }
        else if ((t === 'dirt' || t === 'sand' || t === 'grass') && rng() < 0.6) { kind = 'rock'; amount = randInt(rng, 20, 60); }
        else if (t === 'grass' && rng() < 0.4) { kind = 'food'; amount = randInt(rng, 15, 40); }
        // Precious-metal nodes (original-design placement — sources give none).
        // Both on walkable tiles so gatherers can reach them.
        else if (t === 'dirt' && rng() < 0.12) { kind = 'gold'; amount = randInt(rng, 10, 30); }
        else if ((t === 'sand' || t === 'snow') && rng() < 0.15) { kind = 'silver'; amount = randInt(rng, 10, 25); }
        if (!kind) continue;
        this.nodes.push({ id: this.nextNodeId++, kind, x, y, amount, maxAmount: amount });
      }
    }
  }
}

/** Smooth value-noise field on [0,1]², deterministic per seed. */
function makeNoise(rng: Rng, seedOffset: number): (x: number, y: number) => number {
  const r = mulberry32((rng() * 0xffffffff) ^ seedOffset);
  const G = 16;
  const grid = new Float32Array(G * G);
  for (let i = 0; i < grid.length; i++) grid[i] = r();
  const at = (ix: number, iy: number) => grid[((iy % G) + G) % G * G + ((ix % G) + G) % G];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const gx = x * G, gy = y * G;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = smooth(gx - x0), fy = smooth(gy - y0);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/** Parse ?seed=N from a query string; default 1. */
export function seedFromQuery(search: string): number {
  const m = /[?&]seed=(\d+)/.exec(search);
  return m ? parseInt(m[1], 10) : 1;
}

export function centerOf(world: World): Vec2 {
  return { x: (world.width * TILE) / 2, y: (world.height * TILE) / 2 };
}
