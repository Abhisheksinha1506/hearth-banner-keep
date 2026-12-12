// M8: mission objectives, scenario population, tribe AI, egg capture.
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world';
import {
  scenarioForMission, skirmishSpec, makeMissionState, missionTick, populateScenario,
  campaignList, campaignMissions,
} from '../src/sim/mission';
import { makeResearch, type ResearchState } from '../src/sim/research';
import { makeAiBrains, aiTick } from '../src/sim/ai';
import { assignJob } from '../src/sim/jobs';
import { ZERO_RESOURCES, type FactionId, type Resources } from '../src/core/types';
import type { Unit } from '../src/sim/unit';
import type { Building } from '../src/sim/building';

function freshRes(): Record<FactionId, Resources> {
  return {
    cromagnon: { ...ZERO_RESOURCES }, neanderthal: { ...ZERO_RESOURCES },
    saurian: { ...ZERO_RESOURCES }, wildlife: { ...ZERO_RESOURCES },
  };
}
function freshResearch(): Record<FactionId, ResearchState> {
  return {
    cromagnon: makeResearch(), neanderthal: makeResearch(),
    saurian: makeResearch(), wildlife: makeResearch(),
  };
}
function ctxOf(world: World, units: Unit[], buildings: Building[], factionRes: Record<FactionId, Resources>, research: Record<FactionId, ResearchState>) {
  return { world, units, buildings, factionRes, research };
}

describe('campaign data', () => {
  it('all 31 missions + demo produce specs', () => {
    let count = 0;
    for (const c of campaignList()) {
      for (const m of campaignMissions(c.id)) {
        const spec = scenarioForMission(c.id, m.id);
        expect(spec, `${c.id}/${m.id}`).toBeTruthy();
        expect(spec!.objectives.length).toBeGreaterThan(0);
        count++;
      }
    }
    expect(count).toBe(31);
  });

  it('demo mission requires Meteor then defeat', () => {
    const spec = scenarioForMission('demo', 'demo_1')!;
    expect(spec.objectives[0].type).toBe('spellDefeat');
    expect(spec.objectives[0].ritual).toBe('Meteor');
  });

  it('cm_1 is population-20 only', () => {
    const spec = scenarioForMission('cromagnon', 'cm_1')!;
    expect(spec.objectives).toHaveLength(1);
    expect(spec.objectives[0]).toMatchObject({ type: 'population', count: 20 });
  });
});

describe('scenario population', () => {
  it('places player village, starting units, and enemies', () => {
    const spec = scenarioForMission('cromagnon', 'cm_3')!;
    const world = new World(64, 64, spec.seed, { emit: () => {} } as never);
    const units: Unit[] = [], buildings: Building[] = [];
    const res = freshRes(), research = freshResearch();
    const ms = makeMissionState(spec);
    const center = populateScenario(spec, ms, world, units, buildings, res, research);
    expect(center.x).toBeGreaterThan(0);
    expect(units.filter(u => u.faction === 'cromagnon').length).toBe(spec.startUnits);
    expect(units.filter(u => u.faction !== 'cromagnon' && u.faction !== 'wildlife').length).toBeGreaterThan(0);
    expect(buildings.filter(b => b.faction === 'cromagnon').length).toBeGreaterThanOrEqual(3);
    expect(res.cromagnon.wood).toBeGreaterThan(0);
  });

  it('saurian mission spawns nests + eggs', () => {
    const spec = scenarioForMission('saurian', 'sr_2')!;
    const world = new World(64, 64, spec.seed, { emit: () => {} } as never);
    const units: Unit[] = [], buildings: Building[] = [];
    const ms = makeMissionState(spec);
    populateScenario(spec, ms, world, units, buildings, freshRes(), freshResearch());
    expect(buildings.some(b => b.faction === 'saurian' && b.kind === 'dinosaur_nest')).toBe(true);
    expect(world.nodes.filter(n => n.kind === 'egg').length).toBe(spec.eggCount);
    expect(spec.objectives[0].type).toBe('captureEggs');
  });

  it('escort mission tags a rescued captive', () => {
    const spec = scenarioForMission('cromagnon', 'cm_4')!;
    const world = new World(64, 64, spec.seed, { emit: () => {} } as never);
    const units: Unit[] = [], buildings: Building[] = [];
    const ms = makeMissionState(spec);
    populateScenario(spec, ms, world, units, buildings, freshRes(), freshResearch());
    expect(ms.escortUnitId).not.toBeNull();
    const captive = units.find(u => u.id === ms.escortUnitId)!;
    expect(captive.state.tag).toBe('rescued');
    expect(captive.faction).toBe('cromagnon');
  });

  it('assassination mission tags a hero target', () => {
    const spec = scenarioForMission('saurian', 'sr_6')!;
    const world = new World(64, 64, spec.seed, { emit: () => {} } as never);
    const units: Unit[] = [], buildings: Building[] = [];
    const ms = makeMissionState(spec);
    populateScenario(spec, ms, world, units, buildings, freshRes(), freshResearch());
    expect(ms.assassinateId).not.toBeNull();
    const hero = units.find(u => u.id === ms.assassinateId)!;
    expect(hero.kind).toBe('hero');
  });
});

describe('missionTick objectives', () => {
  function baseCtx() {
    const spec = scenarioForMission('cromagnon', 'cm_3')!;
    const world = new World(64, 64, spec.seed, { emit: () => {} } as never);
    const units: Unit[] = [], buildings: Building[] = [];
    const res = freshRes(), research = freshResearch();
    const ms = makeMissionState(spec);
    populateScenario(spec, ms, world, units, buildings, res, research);
    return { spec, world, units, buildings, res, research, ms };
  }

  it('population objective completes at 20', () => {
    const { world, units, buildings, res, research, ms } = baseCtx();
    ms.spec.objectives = [{ type: 'population', count: 3, label: 'x' }];
    ms.done = [false];
    // player has startUnits ≥3? cm_3 startUnits = 4+min(3,1)=5 → already ≥3
    missionTick(ms, ctxOf(world, units, buildings, res, research), 0.1);
    expect(ms.done[0]).toBe(true);
  });

  it('defeat objective: killing all enemies wins', () => {
    const { world, units, buildings, res, research, ms } = baseCtx();
    for (const u of units) if (u.faction !== 'cromagnon' && u.faction !== 'wildlife') u.alive = false;
    const r = missionTick(ms, ctxOf(world, units, buildings, res, research), 0.1);
    // cm_3 objective is defeat → all enemy factions dead → won
    expect(r).toBe('won');
  });

  it('player wipe loses', () => {
    const { world, units, buildings, res, research, ms } = baseCtx();
    for (const u of units) if (u.faction === 'cromagnon') u.alive = false;
    const r = missionTick(ms, ctxOf(world, units, buildings, res, research), 0.1);
    expect(r).toBe('lost');
  });

  it('spellDefeat requires the ritual cast', () => {
    const spec = scenarioForMission('demo', 'demo_1')!;
    const world = new World(64, 64, spec.seed, { emit: () => {} } as never);
    const units: Unit[] = [], buildings: Building[] = [];
    const res = freshRes(), research = freshResearch();
    const ms = makeMissionState(spec);
    populateScenario(spec, ms, world, units, buildings, res, research);
    for (const u of units) if (u.faction !== 'cromagnon') u.alive = false;
    // enemies dead but Meteor never cast → not won
    expect(missionTick(ms, ctxOf(world, units, buildings, res, research), 0.1)).toBeNull();
    ms.stats.casts['Meteor'] = 1;
    expect(missionTick(ms, ctxOf(world, units, buildings, res, research), 0.1)).toBe('won');
  });

  it('survive objective completes on timer', () => {
    const spec = scenarioForMission('neanderthal', 'nm_2')!;
    const world = new World(64, 64, spec.seed, { emit: () => {} } as never);
    const units: Unit[] = [], buildings: Building[] = [];
    const res = freshRes(), research = freshResearch();
    const ms = makeMissionState(spec);
    populateScenario(spec, ms, world, units, buildings, res, research);
    expect(missionTick(ms, ctxOf(world, units, buildings, res, research), 300)).toBe('won');
  });
});

describe('tribe AI', () => {
  it('assigns jobs to idle units and queues infrastructure', () => {
    const spec = skirmishSpec('cromagnon', 7, 'neanderthal');
    const world = new World(64, 64, spec.seed, { emit: () => {} } as never);
    const units: Unit[] = [], buildings: Building[] = [];
    const res = freshRes(), research = freshResearch();
    populateScenario(spec, null, world, units, buildings, res, research);
    const brains = makeAiBrains();
    // give the enemy idle units and resources
    const enemy = units.filter(u => u.faction === 'neanderthal');
    for (const u of enemy) assignJob(u, 'none');
    res.neanderthal.wood = 500; res.neanderthal.stone = 500; res.neanderthal.food = 500;
    for (let i = 0; i < 40; i++) {
      aiTick('neanderthal', world, units, buildings, res.neanderthal, research.neanderthal, brains.neanderthal, i * 5);
    }
    const jobs = enemy.map(u => u.state.job);
    expect(jobs).toContain('gatherer');
    expect(jobs).toContain('warrior');
    expect(buildings.some(b => b.faction === 'neanderthal' && b.kind === 'marker_post')).toBe(true);
  });
});
