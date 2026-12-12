// M5 tests: mana economy, ritual gating, casting effects.
import { describe, it, expect } from 'vitest';
import { World, TILE, centerOf } from '../src/sim/world';
import { makeUnit, updateUnit } from '../src/sim/unit';
import { makeBuilding, buildingCenter } from '../src/sim/building';
import { assignJob } from '../src/sim/jobs';
import {
  availableRituals, castRitual, manaCapacity, manaCost, rituals,
  tickZones, validTarget, worshipTick,
  type CastContext, type Zone,
} from '../src/sim/magic';
import { loadData } from '../src/core/data';
import { ZERO_RESOURCES } from '../src/core/types';
import type { BuildingDef } from '../src/core/types';

const data = loadData();
const TOTEM_DEF = data.entities.buildings.earth_totem as BuildingDef;
const HUT_DEF = data.entities.buildings.cromagnon_hut as BuildingDef;

function ctx(over: Partial<CastContext> = {}): CastContext {
  const w = new World(64, 64, 3);
  const c: CastContext = {
    world: w, units: [], buildings: [], resources: { ...ZERO_RESOURCES },
    simTime: 0, rng: () => 0.5, playerFaction: 'cromagnon',
    playerReligion: 'SKY', particles: [], zones: [],
    ...over,
  };
  c.removeBuilding = (b) => { const i = c.buildings.indexOf(b); if (i >= 0) c.buildings.splice(i, 1); };
  return c;
}

const ritual = (name: string) => rituals().find(r => r.name === name)!;

describe('Mana', () => {
  it('resales retail costs to playable values', () => {
    expect(manaCost(ritual('Meteor'))).toBe(100);       // 60,000 / 600
    expect(manaCost(ritual('Sacrifice'))).toBe(0);
    expect(manaCost(ritual('Create Totem'))).toBe(4);   // 2,000 / 600 → 4
  });

  it('god-gates rituals by faction religion', () => {
    const sky = availableRituals('SKY').map(r => r.name);
    expect(sky).toContain('Meteor');
    expect(sky).toContain('Create Totem');
    expect(sky).not.toContain('Inferno');   // DEATH
    expect(sky).not.toContain('Earthquake'); // EARTH
    expect(availableRituals('DEATH').map(r => r.name)).toContain('Inferno');
  });

  it('capacity sums religious tiers', () => {
    const c = ctx();
    const t = { x: 10, y: 10 };
    c.buildings.push(makeBuilding('sky_totem', TOTEM_DEF, 'cromagnon', t.x, t.y));
    c.buildings.push(makeBuilding('sky_altar', data.entities.buildings.sky_altar as BuildingDef, 'cromagnon', t.x + 4, t.y));
    c.buildings.push(makeBuilding('sky_temple', data.entities.buildings.sky_temple as BuildingDef, 'cromagnon', t.x + 8, t.y));
    expect(manaCapacity(c.buildings)).toBe(1300);
  });
});

describe('Worship', () => {
  it('worshippers generate mana at a totem, capped by capacity', () => {
    const w = new World(64, 64, 5);
    const c = centerOf(w);
    const ct = { x: Math.floor(c.x / TILE) - 4, y: Math.floor(c.y / TILE) };
    const buildings = [makeBuilding('sky_totem', TOTEM_DEF, 'cromagnon', ct.x, ct.y)];
    const res = { ...ZERO_RESOURCES };
    const u = makeUnit('cromagnon_male', 'cromagnon', buildingCenter(buildings[0]), 95, 4);
    assignJob(u, 'worshipper');
    u.state.targetBuildingId = buildings[0].id;
    const before = res.mana;
    for (let i = 0; i < 20; i++) { worshipTick(u, buildings, res, 1 / 20); updateUnit(u, w, 1 / 20, undefined, i / 20); }
    expect(res.mana).toBeGreaterThan(before);
    expect(res.mana).toBeLessThanOrEqual(100); // totem cap
  });

  it('non-shamans generate nothing at a temple', () => {
    const w = new World(64, 64, 5);
    const c = centerOf(w);
    const ct = { x: Math.floor(c.x / TILE) - 4, y: Math.floor(c.y / TILE) };
    const templeDef = data.entities.buildings.sky_temple as BuildingDef;
    const buildings = [makeBuilding('sky_temple', templeDef, 'cromagnon', ct.x, ct.y)];
    const res = { ...ZERO_RESOURCES };
    const u = makeUnit('cromagnon_male', 'cromagnon', buildingCenter(buildings[0]), 95, 4);
    u.state.job = 'worshipper';
    u.state.targetBuildingId = buildings[0].id;
    worshipTick(u, buildings, res, 1);
    expect(res.mana).toBe(0);
    // shaman does generate
    const sh = makeUnit('cromagnon_shaman', 'cromagnon', buildingCenter(buildings[0]), 95, 4);
    sh.state.job = 'worshipper';
    sh.state.targetBuildingId = buildings[0].id;
    worshipTick(sh, buildings, res, 1);
    expect(res.mana).toBeGreaterThan(0);
  });
});

describe('Casting', () => {
  it('Meteor damages enemy units in radius', () => {
    const c = ctx();
    const enemy = makeUnit('neanderthal_male', 'neanderthal', { x: 500, y: 500 }, 95, 4);
    enemy.hp = 50; // ensure kill
    c.units.push(enemy);
    c.resources.mana = 200;
    const hpBefore = enemy.hp;
    castRitual(ritual('Meteor'), c, { x: 500, y: 500 });
    expect(enemy.hp).toBeLessThan(hpBefore);
  });

  it('Sacrifice kills an own unit and yields mana = spirit×10', () => {
    const c = ctx();
    const u = makeUnit('cromagnon_male', 'cromagnon', { x: 300, y: 300 }, 95, 4,
      { str: 4, spd: 6, smarts: 6, spirit: 5, armor: 0 });
    c.units.push(u);
    c.buildings.push(makeBuilding('sky_totem', TOTEM_DEF, 'cromagnon', 1, 1));
    castRitual(ritual('Sacrifice'), c, { x: 300, y: 300 });
    expect(u.alive).toBe(false);
    expect(c.resources.mana).toBe(50);
  });

  it('Create Totem places a religious building on valid ground', () => {
    const c = ctx();
    c.resources.mana = 50;
    // find grass near center
    const cc = centerOf(c.world);
    const p = { x: cc.x, y: cc.y };
    expect(validTarget(ritual('Create Totem'), c, p)).toBe(true);
    castRitual(ritual('Create Totem'), c, p);
    expect(c.buildings.some(b => b.kind === 'sky_totem')).toBe(true);
  });

  it('Reclaim destroys own building and refunds quarter costs', () => {
    const c = ctx();
    const hut = makeBuilding('cromagnon_hut', HUT_DEF, 'cromagnon', 10, 10);
    c.buildings.push(hut);
    c.resources.wood = 0; c.resources.stone = 0;
    const ctr = buildingCenter(hut);
    castRitual(ritual('Reclaim'), c, ctr);
    expect(c.buildings).not.toContain(hut);
    expect(c.resources.wood).toBe(2);  // 10/4
    expect(c.resources.stone).toBe(1); // 6/4
  });

  it('Land Bridge converts water to walkable sand', () => {
    const c = ctx();
    // find water tile
    let water: { x: number; y: number } | null = null;
    for (let y = 0; y < c.world.height && !water; y++)
      for (let x = 0; x < c.world.width && !water; x++)
        if (c.world.terrainAt(x, y) === 'water') water = { x, y };
    expect(water).not.toBeNull();
    const p = { x: (water!.x + 0.5) * TILE, y: (water!.y + 0.5) * TILE };
    expect(validTarget(ritual('Land Bridge'), c, p)).toBe(true);
    castRitual(ritual('Land Bridge'), c, p);
    expect(c.world.terrainAt(water!.x, water!.y)).toBe('sand');
    expect(c.world.isWalkable(water!.x, water!.y)).toBe(true);
  });

  it('zones tick damage and expire', () => {
    const c = ctx();
    const zones: Zone[] = [{ kind: 'plague', x: 300, y: 300, radius: 2 * TILE, until: 1, dps: 10 }];
    const u = makeUnit('neanderthal_male', 'neanderthal', { x: 300, y: 300 }, 95, 4);
    u.hp = 100; u.maxHp = 100;
    tickZones(zones, c.units.concat([u]), c.buildings, 0.5, 0.5);
    expect(u.hp).toBeLessThan(100);
    tickZones(zones, [u], [], 0.6, 1.1);
    expect(zones).toHaveLength(0); // expired
  });
});
