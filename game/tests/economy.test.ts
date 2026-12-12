// M3 tests: breeding (parent pair → gestation → birth) and research tree.
import { describe, it, expect } from 'vitest';
import { World, TILE, centerOf } from '../src/sim/world';
import { makeUnit, updateUnit } from '../src/sim/unit';
import { makeBuilding, buildingCenter } from '../src/sim/building';
import { assignJob, updateJobs, BREED_FOOD_COST, GESTATION_TIME } from '../src/sim/jobs';
import { makeResearch, researchTick, researchProgress } from '../src/sim/research';
import { loadData } from '../src/core/data';
import { ZERO_RESOURCES } from '../src/core/types';
import type { BuildingDef } from '../src/core/types';

const HUT_DEF: BuildingDef = {
  name: 'Cro-Magnon Hut', str: 16, spd: null, smarts: 2, spirit: 0, armor: 4,
  wood: 10, stone: 6, foodProduced: 0,
};
const data = loadData();

function hutAt(w: World, buildings: ReturnType<typeof makeBuilding>[], dx = 0, dy = 0) {
  const c = centerOf(w);
  const b = makeBuilding('cromagnon_hut', HUT_DEF, 'cromagnon',
    Math.floor(c.x / TILE) + dx, Math.floor(c.y / TILE) + dy);
  buildings.push(b);
  return b;
}

function stats(s: number) {
  return { str: s, spd: s, smarts: s, spirit: s, armor: 0 };
}

describe('Breeding', () => {
  it('parents at a hut with food produce a child after gestation', () => {
    const w = new World(64, 64, 11);
    const buildings: ReturnType<typeof makeBuilding>[] = [];
    const hut = hutAt(w, buildings);
    const res = { ...ZERO_RESOURCES, food: BREED_FOOD_COST + 5 };
    const c = buildingCenter(hut);

    const male = makeUnit('cromagnon_male', 'cromagnon', { x: c.x - 10, y: c.y }, 95, 4, stats(4));
    const female = makeUnit('cromagnon_female', 'cromagnon', { x: c.x + 10, y: c.y }, 95, 4, stats(6));
    const units = [male, female];
    male.state.partnerId = female.id;
    female.state.partnerId = male.id;
    assignJob(male, 'parent');
    assignJob(female, 'parent');
    // partnerId reset by assignJob — restore (main.ts pairs after assign)
    male.state.partnerId = female.id;
    female.state.partnerId = male.id;
    male.state.targetBuildingId = hut.id;
    female.state.targetBuildingId = hut.id;

    let born = 0;
    const ctx = { units, onBirth: () => { born++; return makeUnit('cromagnon_male', 'cromagnon', c, 95, 4); } };
    const foodBefore = res.food;

    // gestation is GESTATION_TIME seconds at 20Hz
    for (let i = 0; i < Math.ceil(GESTATION_TIME * 20) + 40; i++) {
      for (const u of units) { updateJobs(u, w, buildings, res, 1 / 20, null, ctx); updateUnit(u, w, 1 / 20); }
    }

    expect(born).toBe(1);
    expect(res.food).toBeLessThanOrEqual(foodBefore - BREED_FOOD_COST + 1);
    // only one gestation per pair per cycle: second birth needs another 30s
    expect(res.food).toBeLessThan(foodBefore);
  });

  it('parents do not breed without food', () => {
    const w = new World(64, 64, 11);
    const buildings: ReturnType<typeof makeBuilding>[] = [];
    const hut = hutAt(w, buildings);
    const res = { ...ZERO_RESOURCES, food: 0 };
    const c = buildingCenter(hut);
    const male = makeUnit('cromagnon_male', 'cromagnon', c, 95, 4, stats(4));
    const female = makeUnit('cromagnon_female', 'cromagnon', c, 95, 4, stats(4));
    const units = [male, female];
    assignJob(male, 'parent'); assignJob(female, 'parent');
    male.state.partnerId = female.id; female.state.partnerId = male.id;
    male.state.targetBuildingId = hut.id; female.state.targetBuildingId = hut.id;
    let born = 0;
    const ctx = { units, onBirth: () => { born++; return male; } };
    for (let i = 0; i < 400; i++) {
      for (const u of units) { updateJobs(u, w, buildings, res, 1 / 20, null, ctx); updateUnit(u, w, 1 / 20); }
    }
    expect(born).toBe(0);
  });
});

describe('Research', () => {
  it('advances only while a thinker is present; auto-advances on completion', () => {
    const rs = makeResearch();
    // first node: roads_1 duration 30s
    expect(researchTick(rs, data, 1, 0)).toBeNull();
    expect(rs.currentNode).toBeNull();
    researchTick(rs, data, 1, 1);
    expect(rs.currentNode).toBe('roads_1');
    let done: string | null = null;
    for (let i = 0; i < 30 * 20; i++) {
      const d = researchTick(rs, data, 1 / 20, 1);
      if (d) done = d;
    }
    expect(done).toBe('Roads');
    expect(rs.completed).toContain('roads_1');
    expect(rs.unlocks['unlockBuilding:road']).toBe(true);
    // auto-advance: next tick picks roads_2 (next in branch)
    researchTick(rs, data, 1 / 20, 1);
    expect(rs.currentNode).toBe('roads_2');
    const p = researchProgress(rs, data);
    expect(p?.name).toBe('Improved Stone Gathering');
  });
});
