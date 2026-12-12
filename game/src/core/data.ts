// Content loader — single entry point for all data/*.json.
// JSON is bundled at build time (vite resolveJsonModule), so this works
// over file:// with zero fetch/CORS issues (BUILD_PLAN §3.2).

import entities from '../../../data/entities.json';
import strings from '../../../data/strings.json';
import missions from '../../../data/missions.json';
import helpScripts from '../../../data/help-scripts.json';
import soundEvents from '../../../data/sound-events.json';
import research from '../../../data/research.json';
import factions from '../../../data/factions.json';
import credits from '../../../data/credits.json';

export interface GameData {
  entities: typeof entities;
  strings: typeof strings;
  missions: typeof missions;
  helpScripts: typeof helpScripts;
  soundEvents: typeof soundEvents;
  research: typeof research;
  factions: typeof factions;
  credits: typeof credits;
}

let cache: GameData | null = null;

/** Load all content data (idempotent, cached). */
export function loadData(): GameData {
  if (!cache) {
    cache = { entities, strings, missions, helpScripts, soundEvents, research, factions, credits };
  }
  return cache;
}
