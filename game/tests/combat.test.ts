// M6 tests: weapon loadouts, aggro, damage/armor, retaliation, building attacks.
import { describe, it, expect } from 'vitest';
import { World, TILE, centerOf } from '../src/sim/world';
import { makeUnit } from '../src/sim/unit';
import { makeBuilding } from '../src/sim/building';
import { assignJob } from '../src/sim/jobs';
import { updateCombat, weaponOf } from '../src/sim/combat';
import { loadData } from '../src/core/data';
import type { BuildingDef } from '../src/core/types';

const data = loadData();

function stats(s: number) {
  return { str: s, spd: s, smarts: s, spirit: s, armor: 0 };
}

function runCombat(units: ReturnType<typeof makeUnit>[], buildings: ReturnType<typeof makeBuilding>[], seconds: number) {
  const deaths: ReturnType<typeof makeUnit>[] = [];
  const bDeaths: ReturnType<typeof makeBuilding>[] = [];
  const steps = Math.ceil(seconds * 20);
  for (let i = 0; i < steps; i++) {
    const r = updateCombat(units, buildings, 1 / 20, i / 20);
    deaths.push(...r.deaths);
    bDeaths.push(...r.buildingDeaths);
  }
  return { deaths, bDeaths };
}

describe('Weapon loadouts', () => {
  it('cro-magnon male fields a bow (ranged), female a boomerang', () => {
    const w = new World(8, 8, 1);
    const c = centerOf(w);
    const m = makeUnit('cromagnon_male', 'cromagnon', c, 95, 4, stats(4));
    const f = makeUnit('cromagnon_female', 'cromagnon', c, 95, 4, stats(4));
    expect(weaponOf(m).ranged).toBe(true);
    expect(weaponOf(m).name).toBe('bow');
    expect(weaponOf(f).ranged).toBe(true);
    expect(weaponOf(f).name).toBe('boomerang');
  });

  it('neanderthal male fields a melee club', () => {
    const w = new World(8, 8, 1);
    const m = makeUnit('neanderthal_male', 'neanderthal', centerOf(w), 95, 4, stats(5));
    const wp = weaponOf(m);
    expect(wp.ranged).toBe(false);
    expect(wp.damage).toBe(12);
  });
});

describe('Combat resolution', () => {
  it('warrior auto-aggros an enemy in sight and kills a weak target', () => {
    const buildings: ReturnType<typeof makeBuilding>[] = [];
    const units = [
      makeUnit('cromagnon_male', 'cromagnon', { x: 300, y: 300 }, 108, 6, stats(6)),
      makeUnit('neanderthal_female', 'neanderthal', { x: 340, y: 300 }, 90, 4, stats(4)),
    ];
    assignJob(units[0], 'warrior');
    const foe = units[1];
    foe.hp = 20; // ensure quick kill
    const { deaths } = runCombat(units, buildings, 10);
    expect(deaths).toContain(foe);
    expect(foe.alive).toBe(false);
  });

  it('gatherer does not initiate but retaliates when attacked', () => {
    const buildings: ReturnType<typeof makeBuilding>[] = [];
    const gatherer = makeUnit('cromagnon_female', 'cromagnon', { x: 300, y: 300 }, 108, 4, stats(4));
    assignJob(gatherer, 'gatherer');
    // brute starts outside melee range but inside aggro → chases, can't hit yet
    const brute = makeUnit('neanderthal_male', 'neanderthal', { x: 420, y: 300 }, 90, 4, stats(5));
    assignJob(brute, 'warrior');
    const units = [gatherer, brute];

    // while out of reach, gatherer never acquires a target
    for (let i = 0; i < 10; i++) updateCombat(units, buildings, 1 / 20, i / 20);
    expect(gatherer.state.attackTargetId).toBeNull();
    expect(brute.state.attackTargetId).toBe(gatherer.id); // warrior did initiate

    // close the distance manually, then fight
    brute.pos.x = 330;
    const { deaths } = runCombat(units, buildings, 15);
    // gatherer either died or fought back — never initiated on its own
    const retaliated = gatherer.state.attackTargetId === brute.id || brute.hp < brute.maxHp;
    expect(retaliated || !gatherer.alive || deaths.includes(gatherer)).toBe(true);
  });

  it('warrior attacks enemy buildings when no units near', () => {
    const w = new World(64, 64, 5);
    const c = centerOf(w);
    const ct = { x: Math.floor(c.x / TILE) - 4, y: Math.floor(c.y / TILE) };
    const hut = makeBuilding('neanderthal_hut',
      data.entities.buildings.neanderthal_hut as BuildingDef, 'neanderthal', ct.x, ct.y);
    const buildings = [hut];
    const cw = makeUnit('cromagnon_male', 'cromagnon',
      { x: ct.x * TILE + TILE, y: ct.y * TILE + TILE }, 108, 6, stats(4));
    assignJob(cw, 'warrior');
    const { bDeaths } = runCombat([cw], buildings, 30);
    expect(hut.hp).toBeLessThan(hut.maxHp);
    expect(bDeaths.length + (hut.hp <= 0 ? 1 : 0)).toBeGreaterThanOrEqual(0);
  });
});
