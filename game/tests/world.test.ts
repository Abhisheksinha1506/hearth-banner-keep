import { describe, it, expect } from 'vitest';
import { World, TILE, centerOf, seedFromQuery } from '../src/sim/world';
import { makeUnit, updateUnit, orderMove } from '../src/sim/unit';
import { makeBuilding } from '../src/sim/building';
import { loadData } from '../src/core/data';
import type { BuildingDef } from '../src/core/types';
import { FOG_HIDDEN, FOG_EXPLORED, FOG_VISIBLE } from '../src/core/types';
import { EventBus } from '../src/core/events';
import { serialize, deserialize, SAVE_VERSION } from '../src/core/save';
import { makeResearch } from '../src/sim/research';
import { restoreWorld, restoreUnits, restoreBuildings, restoreFactionRes, restoreResearch } from '../src/sim/restore';

const W = 48, H = 48;
const data = loadData();

describe('World generation', () => {
  it('same seed produces identical terrain', () => {
    const a = new World(W, H, 42), b = new World(W, H, 42);
    expect(a.terrain).toEqual(b.terrain);
    expect(a.nodes.map(n => [n.kind, n.x, n.y])).toEqual(b.nodes.map(n => [n.kind, n.x, n.y]));
  });

  it('different seeds produce different terrain', () => {
    const a = new World(W, H, 1), b = new World(W, H, 2);
    expect(a.terrain).not.toEqual(b.terrain);
  });

  it('guarantees walkable land at center', () => {
    for (const seed of [1, 7, 99, 12345]) {
      const w = new World(W, H, seed);
      const c = centerOf(w);
      expect(w.isWalkable(Math.floor(c.x / TILE), Math.floor(c.y / TILE))).toBe(true);
    }
  });

  it('has resource nodes on valid terrain', () => {
    const w = new World(W, H, 5);
    expect(w.nodes.length).toBeGreaterThan(10);
    for (const n of w.nodes) {
      const t = w.terrainAt(n.x, n.y);
      if (n.kind === 'tree') expect(['forest', 'grass']).toContain(t);
      if (n.kind === 'rock') expect(['dirt', 'sand', 'grass']).toContain(t);
    }
  });

  it('seedFromQuery parses ?seed=N', () => {
    expect(seedFromQuery('?seed=77')).toBe(77);
    expect(seedFromQuery('')).toBe(1);
    expect(seedFromQuery('?foo=1')).toBe(1);
  });
});

describe('Fog of war', () => {
  it('reveal marks visible cells; endTick demotes to explored', () => {
    const w = new World(W, H, 3);
    const cx = W / 2, cy = H / 2;
    w.reveal(cx * TILE, cy * TILE, 3);
    const i = w.idx(cx, cy);
    expect(w.fog[i]).toBe(FOG_VISIBLE);
    // cells beyond radius stay hidden
    expect(w.fog[w.idx(0, 0)]).toBe(FOG_HIDDEN);
    w.endTick();
    expect(w.fog[i]).toBe(FOG_EXPLORED);
    // re-reveal restores VISIBLE
    w.reveal(cx * TILE, cy * TILE, 3);
    expect(w.fog[i]).toBe(FOG_VISIBLE);
  });
});

describe('Units', () => {
  it('moves toward target and stops', () => {
    const w = new World(W, H, 11);
    const c = centerOf(w);
    const u = makeUnit('scout', 'cromagnon', c, 100, 3);
    // find a walkable destination ~10 tiles east
    let tx = Math.floor(c.x / TILE) + 10;
    let ty = Math.floor(c.y / TILE);
    while (!w.isWalkable(tx, ty) && tx > 0) tx--;
    expect(orderMove(u, w, { x: tx * TILE + 16, y: ty * TILE + 16 })).toBe(true);
    for (let i = 0; i < 600 && u.target; i++) updateUnit(u, w, 1 / 20);
    expect(u.target).toBeNull();
    expect(Math.abs(u.pos.x - (tx * TILE + 16))).toBeLessThan(2);
  });

  it('refuses to path into water', () => {
    const w = new World(W, H, 11);
    const c = centerOf(w);
    const u = makeUnit('scout', 'cromagnon', c, 100, 3);
    // find a water tile
    let wx = -1, wy = -1;
    outer: for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (w.terrainAt(x, y) === 'water') { wx = x; wy = y; break outer; }
    }
    if (wx >= 0) {
      expect(orderMove(u, w, { x: wx * TILE, y: wy * TILE })).toBe(false);
    }
  });

  it('reveals fog as it moves', () => {
    const events = new EventBus();
    const w = new World(W, H, 11, events);
    const c = centerOf(w);
    const u = makeUnit('scout', 'cromagnon', c, 100, 4);
    const revealed = new Set<string>();
    events.on('fog.revealed', p => revealed.add(`${p.x},${p.y}`));
    for (let i = 0; i < 100; i++) updateUnit(u, w, 1 / 20, events);
    expect(revealed.size).toBeGreaterThan(20);
  });
});

describe('Save/load', () => {
  it('round-trips world + units + buildings + resources + research', () => {
    const w = new World(W, H, 21);
    const c = centerOf(w);
    const units = [makeUnit('scout', 'cromagnon', c, 100, 4)];
    const factionRes = {
      cromagnon: { food: 10, wood: 10, stone: 10, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
      neanderthal: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
      saurian: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
      wildlife: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
    };
    const research = {
      cromagnon: makeResearch(), neanderthal: makeResearch(),
      saurian: makeResearch(), wildlife: makeResearch(),
    };
    const data = serialize(w, units, [], factionRes, research, null, null, 42, 'cromagnon');
    const back = deserialize(JSON.stringify(data));
    expect(back.saveVersion).toBe(SAVE_VERSION);
    expect(back.seed).toBe(w.seed);
    expect(back.units).toHaveLength(1);
    expect(back.units[0].kind).toBe('scout');
    expect(back.factionRes.cromagnon.wood).toBe(10);
    expect(back.simTime).toBe(42);
    expect(back.playerFaction).toBe('cromagnon');
  });

  it('restores depleted node amounts by id', () => {
    const w = new World(W, H, 21);
    const node = w.nodes[0];
    node.amount = 3;
    const factionRes = {
      cromagnon: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
      neanderthal: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
      saurian: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
      wildlife: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
    };
    const research = {
      cromagnon: makeResearch(), neanderthal: makeResearch(),
      saurian: makeResearch(), wildlife: makeResearch(),
    };
    const data = serialize(w, [], [], factionRes, research, null, null, 0, 'cromagnon');
    const back = deserialize(JSON.stringify(data));
    const w2 = restoreWorld(back);
    expect(w2.nodes.find(n => n.id === node.id)!.amount).toBe(3);
  });

  it('full restore round-trips units, buildings, resources and research', () => {
    const w = new World(W, H, 33);
    const c = centerOf(w);
    const units = [makeUnit('scout', 'cromagnon', c, 100, 4)];
    units[0].state.job = 'gatherer';
    units[0].hp = 17;
    const buildings = [makeBuilding('campfire', (data.entities.buildings as Record<string, BuildingDef>).campfire, 'cromagnon', 10, 10)];
    buildings[0].complete = true;
    const factionRes = {
      cromagnon: { food: 5, wood: 42, stone: 3, bone: 1, gold: 2, silver: 0, mana: 60, egg: 1 },
      neanderthal: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
      saurian: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
      wildlife: { food: 0, wood: 0, stone: 0, bone: 0, gold: 0, silver: 0, mana: 0, egg: 0 },
    };
    const research = {
      cromagnon: makeResearch(), neanderthal: makeResearch(),
      saurian: makeResearch(), wildlife: makeResearch(),
    };
    research.cromagnon.completed.push('campfire_1');
    research.cromagnon.currentNode = 'roads_1';
    const save = deserialize(JSON.stringify(
      serialize(w, units, buildings, factionRes, research, null, null, 99, 'cromagnon')));

    const w2 = restoreWorld(save);
    const u2 = restoreUnits(save);
    const b2 = restoreBuildings(save);
    const r2 = restoreFactionRes(save);
    const rs2 = restoreResearch(save);

    expect(w2.seed).toBe(w.seed);
    expect(u2).toHaveLength(1);
    expect(u2[0].state.job).toBe('gatherer');
    expect(u2[0].hp).toBe(17);
    expect(b2).toHaveLength(1);
    expect(b2[0].complete).toBe(true);
    expect(r2.cromagnon.wood).toBe(42);
    expect(r2.cromagnon.mana).toBe(60);
    expect(rs2.cromagnon.completed).toContain('campfire_1');
    expect(rs2.cromagnon.currentNode).toBe('roads_1');
    // restored ids must not collide with future spawns
    const fresh = makeUnit('scout', 'cromagnon', c, 100, 4);
    expect(fresh.id).toBeGreaterThan(u2[0].id);
  });

  it('rejects unknown save versions', () => {
    expect(() => deserialize('{"saveVersion":99}')).toThrow(/version/i);
  });
});
