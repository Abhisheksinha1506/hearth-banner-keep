import { describe, it, expect } from 'vitest';
import entities from '../../data/entities.json';
import strings from '../../data/strings.json';
import missions from '../../data/missions.json';
import research from '../../data/research.json';
import factions from '../../data/factions.json';
import soundEvents from '../../data/sound-events.json';
import helpScripts from '../../data/help-scripts.json';
import credits from '../../data/credits.json';

describe('content data files', () => {
  it('entities.json has all documented content', () => {
    expect(entities.version).toBe('Release 1.2');
    expect(Object.keys(entities.units).length).toBeGreaterThanOrEqual(10);
    expect(Object.keys(entities.dinosaurs).length).toBe(3);
    expect(Object.keys(entities.wildlife).length).toBe(3);
    expect(Object.keys(entities.buildings).length).toBeGreaterThanOrEqual(30);
    expect(entities.rituals).toHaveLength(26);
    // spot-check stated values (wiki/03, wiki/05)
    expect(entities.units.neanderthal_male.str).toBe(5);
    expect(entities.dinosaurs.trex.str).toBe(30);
    expect(entities.rituals.find(r => r.name === 'Meteor')?.cost).toBe(60000);
    expect(entities.rituals.find(r => r.name === 'Create Temple')?.cost).toBe(20000);
  });

  it('missions.json covers all campaigns', () => {
    const total =
      missions.demo.missions.length +
      missions.cromagnon.missions.length +
      missions.neanderthal.missions.length +
      missions.saurian.missions.length;
    expect(total).toBe(31); // 1 demo + 3×10 campaign missions
    expect(missions.cromagnon.difficulty).toBe('low');
    expect(missions.saurian.difficulty).toBe('medium');
    expect(missions.neanderthal.difficulty).toBe('high');
    expect(missions.demo.missions[0].objective).toContain('Meteor');
  });

  it('sound-events.json lists all 125 events', () => {
    expect(soundEvents.events).toHaveLength(125);
    const inactive = soundEvents.events.filter(e => !e.active).length;
    expect(inactive).toBe(54); // wiki/09: 54 Active=0 in retail data
  });

  it('help-scripts.json has all three script variants', () => {
    expect(helpScripts.croMag1Help.steps.length).toBe(7);
    expect(helpScripts.demoHelp.steps.length).toBe(16);
    expect(helpScripts.demoInstallerHelp.steps.length).toBe(16);
    // turn numbers must be ascending (stated constraint in source)
    for (const s of [helpScripts.croMag1Help, helpScripts.demoHelp, helpScripts.demoInstallerHelp]) {
      const turns = s.steps.map(x => x.turn);
      expect([...turns].sort((a, b) => a - b)).toEqual(turns);
    }
  });

  it('research.json tracks have valid node chains', () => {
    for (const [id, track] of Object.entries(research.tracks)) {
      expect(track.nodes.length).toBeGreaterThan(0);
      for (const n of track.nodes) {
        expect(n.cost).toBeGreaterThan(0);
        expect(n.duration).toBeGreaterThan(0);
      }
      void id;
    }
  });

  it('factions.json has 3 factions, 3 religions, mana tiers', () => {
    expect(Object.keys(factions.factions)).toHaveLength(3);
    expect(Object.keys(factions.religions)).toHaveLength(3);
    expect(factions.manaTiers).toEqual({ totem: 100, altar: 200, temple: 1000 });
  });

  it('strings.json and credits.json are populated', () => {
    expect(strings.jobs.warrior).toBe('Warrior');
    expect(strings.manaNotes.temple).toContain('1000');
    expect(credits.company).toBe('Original studio');
    expect(credits.sections.programming.length).toBe(4);
  });
});
