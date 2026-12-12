# BUILD_PLAN — Hearth Banner Keep (Full Game)

---

## 1. Scope

AI.

### 1.1 Content scope (all [stated] in wiki unless noted)

| System | Full scope | Source |
|---|---|---|
| Factions | Neanderthal, Cro-Magnon, Saurian — 8 unit types each (M/F/Shaman variants), dinosaurs (Raptor, Pterodactyl, T-Rex), heroes, zombies | wiki/03 |
| Wildlife/neutral | Bee Swarm, Shark, Tornado hazards | wiki/03 |
| Jobs | Guard, Sentry, Warrior, Gatherer, Builder, Thinker, Worshipper, Parent + Hero/Shaman/Zombie states | wiki/06, 08 |
| Buildings | ~30: huts, carving huts, armory, campfire, 3 food types, 4 cisterns, religious tier ×3 gods, rock shrine/idol, road, trench, marker, wood field, raft, siege (javelin/catapult/tower/wall), golem | wiki/04 |
| Resources | Food, Wood, Stone, Bone, Gold, Silver, Mana | wiki/06 |
| Research | All named tracks: roads, wood/stone carving, wheat/beehive/yak bonuses, weapon damage, refill rate, gold bonus, heavy weapon, raft, 3 dinosaur breedings | wiki/06 |
| Magic | All 26 rituals: 8 universal + 6 per god (Earth/Death/Sky) | wiki/05 |
| Campaigns | 31 missions: Cro-Magnon ×10 (Low), Saurian ×10 (Medium), Neanderthal ×10 (High) + demo mission | wiki/07 |
| Scoring | End-of-scenario stats (members lost, enemies killed, resources gathered, mana produced) | wiki/06 |
| UI | Four tabs (Unit/Construction/Research/Magic), top resource bar, fog of war, minimap | wiki/08 |
| Audio | 125 named sound events → original synthesized equivalents | wiki/09 |
| Save/Load | Quick save + named saves | wiki/06 |

### 1.2 Explicitly out of scope

- Multiplayer (all transports, metaserver, diplomacy between human players). Single-player diplomacy/war declarations vs.
- Windows-only tech: DirectPlay, IPX, modem, serial.
- Exact retail balance where data is missing — see §7.

### 1.3 additions (clearly labeled)

- **Skirmish mode** — pick faction + religion, vs. 1–3 AI tribes on generated maps.
- **Difficulty scaling** — campaign difficulty labels exist (Low/Medium/High); AI aggression/resource bonuses per tier.
- **Map generator** — original maps are `.scn` files that didn't survive; procedural island maps with beaches/forest/desert.
- **Modern QoL** — speed controls (game already had Slow/Normal/Fast), minimap, better tooltips, tutorial skip.

---

## 2. Platform & tech stack

**Browser, TypeScript + Vite, Canvas 2D.** Justification for a
full-length build:

- The wiki's Stage-1 recommendation was browser for approachability;
  for a *complete* game, TypeScript earns its keep — the codebase will
  be ~15–25k lines across ~10 systems, and static typing prevents the
  class of bugs (stat fields, job enums, ritual IDs) that untyped JS
  invites at that scale.
- Vite gives fast dev server + optimized static build; the output is
  plain HTML/JS/CSS that still runs from `file://` after `vite build`
  (single-page, no fetch at runtime — assets inlined or relative).
- **No game-engine dependency** (no Phaser/Pixi) — keeps bundle small,
  avoids supply-chain weight, and the sim is lightweight enough that
  a hand-rolled loop is simpler than learning a framework's idioms.
- WebAudio for all sound (synthesized, no samples).
- Optional later: Godot port if a native build is ever wanted — the
  data-driven architecture (§3) makes the sim portable.

Unity — licensing/overkill, rejected.

---

## 3. Architecture

Data-driven: **all game content lives in `data/` as JSON**, transcribed and normalized from the INI sources. Engine code never hardcodes stats, costs, names, or mission text — it reads content files.

### 3.1 Repository layout

```
hearth-banner-keep/
├── README.md  TODO.md  docs/BUILD_PLAN.md
├── wiki/                     ← preserved knowledge base (read-only reference)
├── data/                     ← CONTENT (JSON, transcribed from INI sources)
│   └── factions.json         ← race/religion metadata, difficulty tiers
└── game/
    ├── index.html
    ├── package.json  vite.config.ts  tsconfig.json
    │   ├── main.ts           ← boot, loop, screen/state machine
    │   ├── core/
    │   │   ├── engine.ts     ← fixed-timestep loop, delta time
    │   │   ├── rng.ts        ← seeded RNG (replay/debug)
    │   │   ├── events.ts     ← pub/sub event bus
    │   │   ├── save.ts       ← serialize/deserialize world state
    │   │   └── types.ts      ← shared enums & interfaces
    │   ├── sim/
    │   │   ├── world.ts      ← map, tiles, fog of war, resources nodes
    │   │   ├── unit.ts       ← tribesfolk/dinos/hero entity + jobs
    │   │   ├── building.ts   ← structures, construction queue, production
    │   │   ├── combat.ts     ← attack resolution, damage, death/corpses
    │   │   ├── magic.ts      ← mana, rituals, spell targeting/effects
    │   │   ├── research.ts   ← tech tree state, bonuses
    │   │   ├── economy.ts    ← resources, food surplus, breeding
    │   │   ├── ai.ts         ← tribe AI: job assignment, build orders, war
    │   │   └── scenario.ts   ← mission setup, objectives, win/lose, scoring
    │   ├── render/
    │   │   ├── renderer.ts   ← canvas draw, camera, layers
    │   │   ├── sprites.ts    ← procedural sprite generation (see §4)
    │   │   └── fx.ts         ← particles, weather, spell effects
    │   ├── ui/
    │   │   ├── hud.ts        ← top bar: resources, mana, score
    │   │   ├── panels.ts     ← Unit/Construction/Research/Magic tabs
    │   │   ├── selection.ts  ← selection box, unit card
    │   │   ├── dialogs.ts    ← briefing, victory/defeat, help, save/load
    │   │   └── hints.ts      ← tutorial toast system (help-scripts.json)
    │   └── audio/
    │       ├── sfx.ts        ← WebAudio synth SFX per sound-events.json
    │       └── music.ts      ← procedural ambient/music loops
    ├── tools/
    │   └── ini2json.py       ← one-shot converter used to author data/*.json
    └── tests/                ← unit tests (vitest)
```

### 3.2 Core systems

- **Event bus** — `unit.died`, `building.completed`, `spell.cast`,
  `resource.changed`, `objective.completed` etc.; UI, audio, AI, and
  scenario logic subscribe rather than poll.
- **Save/load** — JSON snapshot of world (tiles explored, units w/
  stats+jobs, buildings, resources, research, mana, mission state).
  Versioned schema (`saveVersion` field) for forward compat.
- **Data pipeline** — `tools/ini2json.py` converts INI → JSON once;
  JSON is hand-cleaned (paraphrased strings, normalized keys). Runtime
  loads JSON only — no INI parsing in the game.
- **AI** — per-tribe utility scorer: assigns jobs to idle units by
  need (food < threshold → gatherers; unbuilt signposts → builders;
  mana < cap → worshippers; breeding pairs → parents), builds
  prioritized construction list, researches next-in-branch, declares
  war on proximity/mission triggers. Mission scripts override with
  authored behaviors (escort, defend, assassinate).
- **Scenario system** — missions.json entries carry: map seed/layout,
  starting units/buildings/resources, locked spells, objective triggers
  (kill-count, reach-population, rescue-entity, timed survival),
  victory/defeat text, hint script id, difficulty.

---

## 4. Assets — 100% original

| Asset class | Approach | Source needed? |
|---|---|---|
| Unit/building sprites | **Procedural** — drawn at runtime to offscreen canvases from parametric templates (body shape per archetype × faction color palette × era silhouette). Distinct readable icons at RTS zoom. | None |
| Terrain tiles | **Procedural** — generated tile textures (grass/dirt/sand/water/forest) with seeded variation. | None |
| Spell FX | **Procedural** — particle systems (meteor = fireball + explosion + shockwave; lightning = bolt polyline; tarpit = dark pool). | None |
| SFX | **Synthesized** — WebAudio oscillators/noise per sound-events.json names (select blip, gather thock, meteor boom, ritual chime). | None |
| Music | **Procedural ambient** — generative pad/drone loops per era mood. | None |
| Fonts | System font stack. | None |

---

## 5. Milestones — each ends runnable & testable

> M0–M9 map onto TODO.md milestones; TODO task lists stay the checklist.

### M0 — Scaffold & data foundation ✅ DONE *(18 tests green; vite build clean)*
`game/` Vite+TS project; `data/*.json` authored via ini2json + cleanup;
entity/enum types; vitest harness.
**Accept:** `npm test` passes; `npm run dev` shows empty canvas shell;
entities.json loads and validates against a schema test.

### M1 — World & camera ✅ DONE *(seeded map, pan/zoom, fog-of-war; verified via tests + dev server)*
Tile map gen/load, camera pan/zoom, terrain rendering, resource nodes,
fog-of-war overlay.
**Accept:** scroll/zoom a seeded map; fog reveals under a moving
"scout" marker; `?seed=` reproduces identical map.

### M2 — Units & jobs ✅ DONE
Unit entities, selection (click/drag-box/right-click), movement,
five jobs functional, gather loop.
**Accept:** select 4 units, assign Gatherer, they collect wood+stone+
food to dropoffs; deselect/reselect works; jobs visible on unit card.
*Status: done — gather FSM + site-seeking stubs for other jobs; combat
HP/separation deferred to M6; interact/board orders deferred to M4/M5.*

### M3 — Economy & breeding ✅ DONE
**Accept:** start with 4 units +10 wood/10 stone (per help script); breed to 8+; food counter behaves per wiki rules. *Status: done — 4 starting units +10w/10s, food consumption + building production, parent pairing/gestation/birth, bounded stat inheritance, thinker-driven research with Next-In-Branch auto-advance. Research node costs parked for M7 (currency unknown). Saurians can't breed (female- only roster) — flagged for M8 scenario handling.*

### M4 — Construction ✅ DONE
Signpost placement w/ hex validity preview, Builder queue, all
in-scope buildings placeable, terrain constraints enforced.
**Accept:** place hut/campfire/yak corral/wheat field/beehive/totem
with correct costs; invalid terrain rejected; builders auto-construct.
*Status: done — build menu (19 kinds), ghost preview green/yellow/red,
signpost→builder FSM with cost deduction + timed build, road gated by
research. Altars/temples deferred to M5 rituals (wiki/04 inference);
building footprints are original-design sizes.*

### M5 — Magic ✅ DONE
Mana gen via Worshippers, capacity tiers, spell framework, Meteor +
Lightning Bolt + utility spells (Water Walking, Eagle Sight), ritual
remote-builds (Create Totem/Altar/Temple), all 26 rituals data-driven
with per-god gating.
**Accept:** worship → mana → cast Meteor kills target; costs match
entities.json; invalid targets rejected w/ red-X equivalent.
*Status: done — all 26 rituals castable (costs ÷600 rescale, Open
Decision #1 resolved as "playable pacing"); mana pool + tier
capacity; worship FSM incl. shaman-only temple rule; unit buffs
(armor/str/spd/smarts/sight/waterwalk/petrified); DoT zones
(tarpit/plague/tornado/geyser); particle FX; spell reticle validity.
Enemy-targeting spells await M6 hostiles.*

### M6 — Combat & enemies ✅ DONE (partial)
Melee/ranged resolution from stat tables, weapon loadouts per
culture (bow/boomerang/javelin/sword&shield etc.), armor/damage
approximation, corpses→bones, zombie/hero variants.
**Accept:** two tribes fight; damage numbers/HP behave plausibly;
bones salvageable; Neanderthal demo mission winnable.
*Status: combat core + Neanderthal enemy village done (43 tests).
Deferred to M8: dinosaurs/egg-capture, wildlife hazards, and the
actual demo-mission win condition (needs mission scripting).

### M7 — Research ✅ DONE
**Accept:** research Roads → road buildable + stone bonus; T-Rex breeding → T-Rex available in Saurian missions. *Status: done (50 tests). Unit/vehicle spawn gating lands with M8 production/scenario code.*

### M8 — Campaigns & skirmish ✅ DONE
*Status: done (63 tests). Caveat: mission layouts are generated, not hand-authored; special mechanics (escort/assassinate/activateTemple) are approximations of the source text.*

### M9 — Polish, audio, save, ship ✅ DONE *(70 tests green; 131 KB bundle)*
Synth SFX covering all 125 catalogued events via a category-mapped dispatcher (`GameAudio.playEvent`), generative ambient music pad, full-state versioned save/load (v5: units/buildings/per-faction resources+research/mission/nodes/sim-time, `sim/restore.ts`), quick save+load UI (buttons + F6/F7), options (speed/volume/effects), all screens (title→campaign→briefing→hud→victory/defeat→gloat→ credits), 120-unit perf guard (0.31 ms/tick), headless smoke tests autoplaying all 31 missions, release build verified. **Accept:** met — campaign playable start→finish via smoke tests; save/resume round-trips; zero-dep static build.

---

## 6. Testing approach per milestone

| Milestone | Automated | Manual/QA |
|---|---|---|
| M0 | Schema validation on all data/*.json; type-check; ini2json round-trip test on sample INI | — |
| M1 | Seed determinism test; fog-reveal unit test | Pan/zoom feel, visual check |
| M2 | Job-assignment unit tests; gather-loop sim test (headless ticks) | Click/drag UX on real mouse |
| M3 | Food-surplus/breeding state-machine tests; stat-inheritance bounds test | Population growth feel |
| M4 | Placement validity matrix test (terrain × building) | Build-order UX |
| M5ritual | Cost/type gating table test (all 26 rituals × god) | Spell targeting feel |
| M6 | Damage formula unit tests; death→corpse→bone chain test | Battle readability, balance |
| M7 | Research unlock dependency graph test (no orphan/cycle) | Tech pacing feel |
| M8 | Mission smoke test: scripted autoplay bot completes each mission's economy phase; objective-trigger unit tests | Full playthrough of all 31 missions |
| M9 | Save→load→identical-state test; build-size budget; a11y pass (keyboard nav, contrast) | Full regression playthrough |

---

## 7. Risks & decisions needed

### Risks

| Risk | Severity | Mitigation |
|---|---|---|
| **Scope** — full game ≈ 20k+ LOC, 31 missions | High | Milestone gating; M8 missions can ship progressively (demo→CM→SA→NE order); skirmish proves systems early |
| **Map data absent** — no `.scn` survives; all maps must be authored/generated | Medium | Seeded generator + hand-authored mission layouts; missions.json stores layout params not binary maps |
| **Legal** — even paraphrased strings/stats are derived from copyrighted data | Medium | Keep repo private; strings.json paraphrases UI text; stats-as-facts are lowest-risk category but bulk extraction still sensitive — see wiki/12 |
| **Content volume** — 31 missions × objectives/hints/maps is the long pole | Medium | Mission format is data-driven; authoring is the cost, not code |

### Decisions needed from you

1. **Platform confirmation** — TypeScript + Vite + Canvas2D (recommended)
   vs. vanilla JS (simpler, weaker typing) vs. Godot (native export).
2. **Multiplayer** — confirm exclusion (recommended: exclude; original
   MP stack is obsolete and undocumented).
3. **Scope confirmation** — "everything the wiki supports" = all 31
   missions + skirmish. Cheaper alternative: campaigns only, or
   demo+skirmish first. Recommend full scope with milestone gating.
4. **String policy** — paraphrase all UI/mission text (recommended,
   copyright-safe) vs. quote short strings verbatim for authenticity.
5. **Art direction** — parametric procedural sprites (recommended,
   zero assets) vs. commissioned/AI-generated sprite sheet later.

---

## 8. Reconciliation with TODO.md

- TODO milestones map 1:1 onto M0–M9 above; TODO remains the task
  checklist, this document is the architecture/spec.
- TODO's "vanilla JS" default is superseded **pending your confirmation
  of §7 decision 1** — if you pick TS+Vite, TODO's scaffold task text is
  updated accordingly (done in TODO.md).
- TODO's open decisions #1–#4 (mana scaling, combat model, religion
  scope, scenario choice) are resolved by this plan's defaults:
  rescaled-per-mode costs, stat-table approximation, all three gods
  data-driven, **demo mission first** in M8 ordering — but remain
  flagged as tunable.
- TODO's "multiplayer out of scope" is now a confirmed recommendation
  pending your sign-off.
