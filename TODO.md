# TODO — Hearth Banner Keep

Prioritized task checklist. **`docs/BUILD_PLAN.md` is the authoritative
spec** (scope, architecture, milestones M0–M9, risks); this file tracks
the work. Mapping: TODO Milestone N ↔ BUILD_PLAN M(N-1) roughly — see
notes per section. Effort: S/M/L. Wiki links specify behavior.

## Milestone 0 — Scaffold & data (BUILD_PLAN M0)

- [x] `game/` scaffold: Vite + TypeScript + vitest; folder layout per
  BUILD_PLAN §3.1. Effort M.
- [x] Core types/enums (`core/types.ts`): jobs, religions, resources,
  ritual IDs — all derived from wiki/03–06. Effort S.
- [x] Data loader + JSON schema validation; load test for every
  data/*.json. Effort M.
- [x] Event bus, seeded RNG, fixed-timestep loop skeleton. Effort M.

## Milestone 1 — World & camera (BUILD_PLAN M1)

- [x] Tile map + seeded generator (islands/forest/desert/water); mission layout overrides.
- [x] Camera pan/zoom; terrain + resource-node rendering. Effort M.
- [x] Fog of war ("darkness") reveal; per-unit sight radius. Effort M.
  → `wiki/08`

## Milestone 2 — Units & jobs (BUILD_PLAN M2) ✅ DONE (commit pending)

- [x] Unit entity: stats (Str/Spd/Smarts/Spirit/Armor/HP), job FSM,
  movement + separation. Effort L. → `wiki/03`
  *(HP/separation deferred to M6 combat; stats wired from entities.json)*
- [x] Selection: click, drag-box, right-click context
  (move/gather/interact/board), deselect. Effort M. → `wiki/08`
  *(interact/board deferred to M4/M5)*
- [x] Jobs: Gatherer, Builder, Warrior, Worshipper, Parent, Thinker. Effort M. → `wiki/06` *(only Gatherer productive; others seek sites/idle until their Ms)*
- [x] Gather loop: node → carry → dropoff (hut/carving hut). Effort M.

## Milestone 3 — Economy & breeding (BUILD_PLAN M3) ✅ DONE

- [x] Resource counters + top HUD bar (food/wood/stone/bone/gold/
  silver/mana). Effort S. → `wiki/06` *(HUD bar done in M2; all 7 counters shown)*
- [x] Food surplus → breeding; Parents idle at zero; hut births.
  Effort M. → `wiki/06`, `wiki/08`
  *(BREED_FOOD_COST=10, GESTATION=30s, eat rate 1/20s per unit — all
  original-design placeholders, wiki/12)*
- [x] Thinker research assignment (auto-advance "next in branch").
  Effort S. → `wiki/08`
  *(presence-based progress at campfire; node costs unused — currency
  unknown; full research UI is M7)*

## Milestone 4 — Construction (BUILD_PLAN M4) ✅ DONE

- [x] Signpost placement: hex footprint preview, green/yellow/orange
  validity, water-only for rafts. Effort M. → `wiki/04`, `wiki/08`
  *(green=ok, yellow=can't-afford, red=invalid; rafts are vehicles → M8+)*
- [x] Builder auto-construction queue; real wood/stone costs from entities.json. Effort M.
- [x] Buildings: hut ×3 cultures, carving hut ×3, armory ×3, campfire,
  yak corral, wheat field, bee hive, totem ×3 gods, cisterns ×4,
  rock shrine/idol, road (research-gated), trench, wood field.
  Effort L. → `wiki/04`
  *(altars/temples excluded — ritual-created per wiki/04 [inferred];
  marker_post = internal signpost; ruins = salvage only; no wall/tower
  in source data)*
- [x] Terrain constraints (wheat=grass/dirt, corral=most, hive=small).
  Effort S. → `wiki/08` *(in canPlace; raft/water rule applies when
  vehicles land)*

## Milestone 5 — Magic (BUILD_PLAN M5) ✅ DONE

- [x] Mana: worship generation, capacity tiers (100/200/1000), HUD meter, Sacrifice/Reclaim rituals.
- [x] Spell framework: Magic-tab list, cost hover, targeting cursor,
  invalid-target rejection, god-gated availability. Effort M.
  *(MAGIC dropdown filtered to ALL+SKY for Cro-Magnon; reticle shows
  validity; costs shown in menu)*
- [x] Signature FX per spell (meteor, lightning, earthquake, inferno,
  tarpit, geyser, tornado, plague, raise dead, petrify, land bridge,
  heal land, stoneskin, enrage, immolate, eagle sight, water walking,
  disenchant, create hero/shaman/totem/altar/temple). Effort L.
  *(particle bursts + persistent zones; buff system on units; shaman
  temple rule enforced)*

## Milestone 6 — Combat & enemies (BUILD_PLAN M6) ✅ DONE (partial)

- [ ] Dinosaurs: Raptor/Pterodactyl/T-Rex stats, egg-capture→nest-hatch
  mechanic (Saurian campaign). Effort M. → `wiki/03`, `wiki/07`
  *(deferred to M8 — Saurian campaign content; stat blocks already
  readable via statsFor)*
- [x] Heroes, Shamans, Zombies variants. Effort M. → `wiki/03`, `wiki/06`
  *(hero via Create Hero ritual, shaman via Create Shaman, zombie via
  Raise Dead — all functional in M5)*
- [x] Corpses → Decaying/Skeleton states → Bone resource. Effort S.
- [ ] Wildlife hazards: Bee Swarm, Shark, Tornado ambient. Effort S.
  *(deferred — no spawn scenarios until M8)*
- [x] Enemy faction: Neanderthal village (hut/totem/carver + 3
  warriors, 2 gatherers) with own resource store; warriors auto-aggro,
  other jobs retaliate only. Effort M. → `wiki/06`
- [x] Win/lose banner: faction wipe → "You have won/lost" (sandbox
  interim until M8 mission objectives). Effort S.
- [ ] Neanderthal demo mission winnable end-to-end. Effort M.

## Milestone 7 — Research depth (BUILD_PLAN M7) ✅ DONE

- [x] Bonuses applied: wood/stone gather mult+flat, gold yield,
  wheat/yak/beehive food yield, weapon damage (+20%/pt), refill
  rate (−15% cd/pt). Effort M.
- [x] Unlock gating stored per faction (`isUnlocked`): road,
  raft/javelin/catapult vehicles, catapult/raptor/pterodactyl/T-Rex
  units — consumed by M8 scenario/production gating. Effort M.
- [x] Per-faction research states (AI tribes research too). Effort S.

## Milestone 8 — Campaigns & skirmish (BUILD_PLAN M8) ✅ DONE

- [x] Mission runtime: objective engine (defeat/population/survive/
  escort/activateTemple/assassinate/spellDefeat/captureEggs/
  researchDefeat/buildDefeat/protect/mineGold), win/lose, score
  screen, per-mission stats. Effort L. → `wiki/07`, `wiki/06`
- [x] Campaign select: demo + 3 campaigns × mission lists; progress
  persisted in localStorage. Effort S.
- [x] Hint/toast system driven by help-scripts.json turn→time map,
  skippable via timeout. Effort M.
- [x] Skirmish mode vs AI tribes (faction pick + seeded map).
  Effort L.
- [x] Tribe AI: job auto-assign by need ratios, signpost build orders, rotating research tracks, warband raids.
- [x] Dinosaurs via egg-capture→nest→hatch (T-Rex gated by
  research unlock); wildlife hazards hostile to all tribes.
  Effort M.

## Milestone 9 — Polish, audio, save, ship (BUILD_PLAN M9)

- [x] Synth SFX for all 125 sound events — `GameAudio.playEvent(id)`
  dispatches every `sound-events.json` ID to a synthesized
  approximation (category-mapped: death/explosion/ritual/glop/flap…);
  ambient generative music pad starts on first gesture. Effort L.
  → `wiki/09`
- [x] Save/Load: quick save + load (💾/📂 buttons, F6/F7), versioned
  JSON schema v5 — full state: units w/ jobs+HP+buffs, buildings,
  per-faction resources/research, mission state, depleted nodes, sim
  time; `sim/restore.ts` rebuilds + reserves ids. Named/multi-slot
  saves deferred. Effort M. → `wiki/06`
- [~] Options: game speed (1x/2x/0.5x cycle), volume slider, effects toggle (✨ button + options checkbox). **Deferred:** unit icons, message buffer, auto-help, color depth→quality.
- [x] Dialogs: title, campaign select, mission select, briefing,
  victory/defeat (Gloat keeps playing → wipe ends), help overlay,
  credits screen, skirmish mode. Effort M. → `wiki/07`, `wiki/08`
- [x] Performance: 120 units + combat @ **0.31ms/tick** headless
  (tests/perf.test.ts, 8ms budget); renderer draws only visible tiles.
  Effort M.
- [x] Headless sim tests: `tests/smoke.test.ts` populates + simulates
  every one of the 31 missions (AI, jobs, combat, objectives);
  save→deserialize→restore round-trip; perf guard. Effort M.
- [x] `vite build` release artifact (131 KB JS, 44 KB gzip, zero
  runtime deps — works over file://). **Open:** full manual
  playthrough of all 31 missions not done; dev-dep audit findings
  (vitest/vite/esbuild/tinypool) are dev-server-only, no runtime
  exposure. Effort M.

## Open design decisions (resolve during build; defaults chosen)

2. **Combat formula** — default: `damage ≈ weapon Damage × (Str/10)`
   mitigated by Armor; tune in M9. → `wiki/03`, `wiki/12`
3. **Religion scope** — default: all three gods data-driven (UI shows
   all; missions gate availability). → `wiki/05`
6. **Multiplayer** — default: excluded (obsolete stack, undocumented).
   Revisit only if requested. → `wiki/10`, `wiki/12`
7. **Engine** — default pending §7 decision: TypeScript + Vite +
   Canvas2D per BUILD_PLAN. → `docs/BUILD_PLAN.md` §2
8. **String policy** — default: paraphrase UI/mission text; keep
   proper nouns (unit/building/spell names = facts). → `wiki/12`

## Known unknowns (unresolvable — do not block)

Combat formulas, research costs/durations, ritual unlock mechanism,
map file format, AI decision logic, genetics formula, tick↔realtime
mapping, Silver's role, exact ship dates. → `wiki/12`
