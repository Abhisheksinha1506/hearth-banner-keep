import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeUnit, updateUnit, orderMove } from '../src/sim/unit';
import { updateJobs, assignJob } from '../src/sim/jobs';
import { updateCombat } from '../src/sim/combat';
import { worshipTick } from '../src/sim/magic';
import { EventBus } from '../src/core/events';
import { makeResearch } from '../src/sim/research';
import { ZERO_RESOURCES } from '../src/core/types';

describe('perf', () => {
  it('120 units + combat stays responsive', () => {
    const w = new World(64, 64, 7, new EventBus());
    const units = [];
    for (let i = 0; i < 120; i++) {
      const u = makeUnit(i % 2 ? 'male_cro' : 'female_cro', i < 60 ? 'cromagnon' : 'neanderthal',
        { x: 200 + (i % 10) * 30, y: 200 + Math.floor(i / 10) * 30 }, 90, 4);
      assignJob(u, i % 3 === 0 ? 'warrior' : 'gatherer');
      if (i % 5 === 0) orderMove(u, w, { x: 400 + (i % 7) * 40, y: 300 });
      units.push(u);
    }
    const buildings: any[] = [];
    const res = { ...ZERO_RESOURCES };
    const t0 = performance.now();
    for (let i = 0; i < 300; i++) {
      const dt = 0.1;
      updateCombat(units, buildings, dt, i * dt);
      for (const u of units) {
        updateJobs(u, w, buildings, res, dt, null, { units, research: makeResearch(), onBirth: () => null });
        updateUnit(u, w, dt, new EventBus(), i * dt);
        worshipTick(u, buildings, res, dt);
      }
      w.endTick();
    }
    const ms = performance.now() - t0;
    console.log(`120 units × 300 ticks = ${ms.toFixed(0)}ms (${(ms / 300).toFixed(2)}ms/tick)`);
    expect(ms / 300).toBeLessThan(8); // 8ms/tick budget at 20Hz leaves headroom
  });
});
