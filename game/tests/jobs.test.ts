// Job/gather-loop tests — headless sim, no DOM.
import { describe, it, expect } from 'vitest';
import { World, TILE, centerOf } from '../src/sim/world';
import { makeUnit, updateUnit } from '../src/sim/unit';
import { makeBuilding } from '../src/sim/building';
import { assignJob, updateJobs, CARRY_CAPACITY } from '../src/sim/jobs';
import { ZERO_RESOURCES } from '../src/core/types';
import type { BuildingDef } from '../src/core/types';

const HUT_DEF: BuildingDef = {
  name: 'Cro-Magnon Hut', str: 16, smarts: 2, spirit: 0, armor: 4,
  wood: 10, stone: 6, foodProduced: 0,
};

describe('Gatherer job', () => {
  it('gathers wood from a tree and deposits it at a hut', () => {
    const w = new World(64, 64, 7);
    const c = centerOf(w);
    const hut = makeBuilding('cromagnon_hut', HUT_DEF, 'cromagnon',
      Math.floor(c.x / TILE) - 3, Math.floor(c.y / TILE) - 3);
    const buildings = [hut];
    const res = { ...ZERO_RESOURCES };

    const tree = w.nodes.find(n => n.kind === 'tree');
    expect(tree).toBeTruthy();

    const u = makeUnit('cromagnon_male', 'cromagnon',
      { x: c.x, y: c.y }, 95, 4);
    assignJob(u, 'gatherer');

    // Run enough ticks for: walk to tree (~200px @95px/s), gather 10 wood,
    // walk back, deposit. 20Hz → generous budget.
    for (let i = 0; i < 20 * 120 && res.wood < 5; i++) {
      // Simulate unit movement + job FSM (updateUnit not needed: jobs set targets;
      // moveToward assigns u.target — apply movement manually via updateUnit).
      updateJobs(u, w, buildings, res, 1 / 20, 'wood');
      updateUnit(u, w, 1 / 20);
    }

    expect(res.wood).toBeGreaterThanOrEqual(5);
    expect(u.state.carryAmount).toBeLessThan(CARRY_CAPACITY);
  });

  it('idle gatherer auto-acquires the nearest gatherable node (wood default)', () => {
    const w = new World(64, 64, 7);
    const c = centerOf(w);
    const u = makeUnit('scout', 'cromagnon', c, 95, 4);
    assignJob(u, 'gatherer');
    const res = { ...ZERO_RESOURCES };
    for (let i = 0; i < 100 && !u.target; i++) {
      updateJobs(u, w, [], res, 1 / 20);
      updateUnit(u, w, 1 / 20);
    }
    // auto-acquire: it should head for a node even with no explicit order
    expect(u.target).not.toBeNull();
    expect(['wood', 'stone', 'food', 'bone', 'gold', 'silver', 'egg']).toContain(u.state.gatherKind);
  });

  it('reassigning a job resets gather state', () => {
    const w = new World(64, 64, 7);
    const c = centerOf(w);
    const u = makeUnit('scout', 'cromagnon', c, 95, 4);
    assignJob(u, 'gatherer');
    updateJobs(u, w, [], { ...ZERO_RESOURCES }, 1 / 20, 'wood');
    expect(u.state.phase).toBe('toNode');
    assignJob(u, 'warrior');
    expect(u.state.job).toBe('warrior');
    expect(u.state.phase).toBe('idle');
    expect(u.state.gatherNodeId).toBeNull();
  });
});
