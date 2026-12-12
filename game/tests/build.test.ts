// M4 tests: signpost → builder construction flow.
import { describe, it, expect } from 'vitest';
import { World, TILE, centerOf } from '../src/sim/world';
import { makeUnit, updateUnit } from '../src/sim/unit';
import { makeBuilding, makeSignpost, canPlace } from '../src/sim/building';
import { assignJob, updateJobs } from '../src/sim/jobs';
import { ZERO_RESOURCES } from '../src/core/types';
import type { BuildingDef, Resources } from '../src/core/types';

const MARKER_DEF: BuildingDef = {
  name: 'Marker Post', str: 1, spd: null, smarts: 2, spirit: 0, armor: 0,
  wood: 0, stone: 0, foodProduced: 0,
};
const HUT_DEF: BuildingDef = {
  name: 'Cro-Magnon Hut', str: 16, spd: null, smarts: 2, spirit: 0, armor: 4,
  wood: 10, stone: 6, foodProduced: 0,
};
const CORRAL_DEF: BuildingDef = {
  name: 'Yak Corral', str: 8, spd: null, smarts: 2, spirit: 0, armor: 2,
  wood: 8, stone: 0, foodProduced: 4,
};

function grassTileNear(w: World, cx: number, cy: number) {
  // find a walkable, non-forest tile near center for the signpost
  for (let r = 0; r < 15; r++) {
    for (let a = 0; a < 24; a++) {
      const x = cx + Math.round(Math.cos(a / 24 * Math.PI * 2) * r);
      const y = cy + Math.round(Math.sin(a / 24 * Math.PI * 2) * r);
      const t = w.terrainAt(x, y);
      if (w.isWalkable(x, y) && t !== 'forest') return { x, y };
    }
  }
  throw new Error('no tile');
}

function runTicks(units: ReturnType<typeof makeUnit>[], w: World, buildings: ReturnType<typeof makeBuilding>[], res: Resources, n: number) {
  for (let i = 0; i < n; i++) {
    for (const u of units) { updateJobs(u, w, buildings, res, 1 / 20); updateUnit(u, w, 1 / 20); }
  }
}

describe('Construction', () => {
  it('canPlace rejects water/rock and overlapping footprints', () => {
    const w = new World(64, 64, 5);
    const buildings: ReturnType<typeof makeBuilding>[] = [];
    // find water tile
    let water = { x: -1, y: -1 };
    outer: for (let y = 0; y < w.height; y++) for (let x = 0; x < w.width; x++)
      if (w.terrainAt(x, y) === 'water') { water = { x, y }; break outer; }
    expect(canPlace(w, buildings, 'cromagnon_hut', water.x, water.y)).toBe(false);
    const c = centerOf(w);
    const t = { x: Math.floor(c.x / TILE), y: Math.floor(c.y / TILE) };
    expect(canPlace(w, buildings, 'cromagnon_hut', t.x, t.y)).toBe(true);
    buildings.push(makeBuilding('cromagnon_hut', HUT_DEF, 'cromagnon', t.x, t.y));
    expect(canPlace(w, buildings, 'cromagnon_hut', t.x, t.y)).toBe(false); // overlap
  });

  it('builder converts a signpost into a completed building and pays costs', () => {
    const w = new World(64, 64, 5);
    const c = centerOf(w);
    const ct = { x: Math.floor(c.x / TILE), y: Math.floor(c.y / TILE) };
    const site = grassTileNear(w, ct.x, ct.y);
    const buildings: ReturnType<typeof makeBuilding>[] = [];
    const signpost = makeSignpost('yak_corral', CORRAL_DEF, MARKER_DEF, 'cromagnon', site.x, site.y);
    buildings.push(signpost);
    const res: Resources = { ...ZERO_RESOURCES, wood: 20, stone: 5 };

    const builder = makeUnit('cromagnon_male', 'cromagnon',
      { x: site.x * TILE + 16, y: (site.y + 4) * TILE }, 108, 4);
    assignJob(builder, 'builder');
    const units = [builder];

    runTicks(units, w, buildings, res, 20 * 120); // 2 minutes sim

    expect(signpost.kind).toBe('yak_corral');
    expect(signpost.complete).toBe(true);
    expect(signpost.pendingKind).toBeNull();
    expect(res.wood).toBe(20 - 8); // corral costs 8 wood, 0 stone
    expect(res.stone).toBe(5);
  });

  it('builder waits at signpost when resources are insufficient', () => {
    const w = new World(64, 64, 5);
    const c = centerOf(w);
    const ct = { x: Math.floor(c.x / TILE), y: Math.floor(c.y / TILE) };
    const site = grassTileNear(w, ct.x, ct.y);
    const buildings: ReturnType<typeof makeBuilding>[] = [];
    const signpost = makeSignpost('cromagnon_hut', HUT_DEF, MARKER_DEF, 'cromagnon', site.x, site.y);
    buildings.push(signpost);
    const res: Resources = { ...ZERO_RESOURCES, wood: 3, stone: 0 }; // hut needs 10w 6s

    const builder = makeUnit('cromagnon_male', 'cromagnon',
      { x: site.x * TILE + 16, y: (site.y + 4) * TILE }, 108, 4);
    assignJob(builder, 'builder');

    runTicks([builder], w, buildings, res, 20 * 30);

    expect(signpost.kind).toBe('marker_post'); // still a signpost
    expect(signpost.pendingKind).toBe('cromagnon_hut');
    expect(res.wood).toBe(3); // nothing spent
  });
});
