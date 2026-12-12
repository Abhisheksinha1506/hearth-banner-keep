// M7 research depth: wood costs, focus tracks, bonus aggregation,
// unlock flags, combat/research bonus plumbing.
import { describe, it, expect } from 'vitest';
import { loadData } from '../src/core/data';
import { makeResearch, researchTick, setFocusTrack, isUnlocked, bonus } from '../src/sim/research';
import { ZERO_RESOURCES } from '../src/core/types';

const data = loadData();

describe('research costs (wood, original design)', () => {
  it('stalls when wood < node cost, starts when affordable', () => {
    const rs = makeResearch();
    const poor = { ...ZERO_RESOURCES, wood: 50 }; // roads_1 costs 100
    for (let i = 0; i < 200; i++) researchTick(rs, data, 1, 1, poor);
    expect(rs.currentNode).toBeNull();
    expect(rs.completed).toHaveLength(0);
    expect(poor.wood).toBe(50); // nothing deducted while stalled

    const rich = { ...ZERO_RESOURCES, wood: 150 };
    researchTick(rs, data, 1, 1, rich);
    expect(rs.currentNode).toBe('roads_1');
    expect(rich.wood).toBe(50); // 100 wood paid at node start
  });

  it('no resources arg = free research (tests/headless)', () => {
    const rs = makeResearch();
    researchTick(rs, data, 1, 1);
    expect(rs.currentNode).toBe('roads_1');
  });
});

describe('focus track + Next In Branch', () => {
  it('focus track preferred over global order', () => {
    const rs = makeResearch();
    setFocusTrack(rs, 'military');
    researchTick(rs, data, 1, 1); // no resources → free
    expect(rs.currentNode).toBe('mil_1');
  });

  it('completing a node stays in the same track', () => {
    const rs = makeResearch();
    // complete roads_1 + roads_2 quickly
    for (let i = 0; i < 400 && rs.completed.length < 2; i++) researchTick(rs, data, 0.25, 1);
    expect(rs.completed).toEqual(['roads_1', 'roads_2']);
    expect(rs.focusTrack).toBe('roads');
    // next node should be first incomplete in roads → none left → falls to wood_carving
    researchTick(rs, data, 1, 1);
    expect(rs.currentNode).toBe('wc_1');
  });

  it('exhausted focus track falls back to next incomplete', () => {
    const rs = makeResearch();
    setFocusTrack(rs, 'beekeeping');
    for (let i = 0; i < 400; i++) researchTick(rs, data, 0.25, 1);
    // bk_1 is the only node → after done, focus stays 'beekeeping' but no
    // incomplete node in it → auto picks next global incomplete.
    researchTick(rs, data, 1, 1);
    expect(rs.currentNode).toBeTruthy();
    expect(rs.currentNode).not.toBe('bk_1');
  });
});

describe('effects → bonuses/unlocks', () => {
  it('aggregates numeric bonuses and unlock flags', () => {
    const rs = makeResearch();
    for (let i = 0; i < 2000; i++) researchTick(rs, data, 0.25, 1);
    expect(bonus(rs, 'woodGatherMultiplier')).toBeGreaterThanOrEqual(2);
    expect(isUnlocked(rs, 'unlockBuilding', 'road')).toBe(true);
    expect(isUnlocked(rs, 'unlockVehicle', 'raft')).toBe(true);
  });

  it('military + dinosaur tracks expose unit/vehicle unlocks', () => {
    const rs = makeResearch();
    setFocusTrack(rs, 'dinosaurs');
    for (let i = 0; i < 3000; i++) researchTick(rs, data, 0.25, 1);
    expect(isUnlocked(rs, 'unlockUnit', 'raptor')).toBe(true);
    expect(isUnlocked(rs, 'unlockUnit', 'trex')).toBe(true);
  });
});
