# 8. Scenario Help Scripts (missionhelp.ini)

All contain turn-triggered tutorial dialogs (`TurnN=<tick>`, `TextN=<string>`; retail notes turns must be ordered, IDs 0–19). Text below is **[stated]**; the retail file has **two sections**.

## Retail `[Help]` — Cro-Magnon Scenario 1 ("Training")

Seven steps:

| Turn | Topic | Key content |
|---|---|---|
| 1 | Jobs | 4 tribesmen + small village; Magic tab "blank because there is **no magic in this scenario**"; box-select or click-select; right-click deselects / selects unit |
| 300 | Research | Thinkers research at campfire; Raft track → Rafts then Wood Carving bonus (more wood per bundle to carving hut) |
| 550 | Building | Food "+4" surplus = room for 4; must build a Hut before breeding; placement shows hex group — green/yellow/orange = valid; fastest unit as Builder |
| 1200 | Breeding | Builder + researcher → Parent (heart); newborns auto-walk to campfire and research; then research x2/x3 Wood Carving, then Roads |
| 1900 | Food pressure | Surplus hits zero → Parents idle outside hut; build wheat fields (grass/dirt only), yak corrals (most terrain), beehives (small footprint + "marginal defense") |
| 2700 | Goal | Reach 20 tribesmen → "You Win!" → Gloat (keep exploring) or Next scenario |
| 3800 | Victory | Confirms win condition and scenario advance |

## Retail `[DemoHelp]` — demo scenario (16 steps)

Differs from the demo-installer copy in wording and a few facts:

- Starts with "10 wood and 10 stone" (demo-installer version doesn't state
  starting resources). [stated]
- Right-click semantics spelled out: "Right-clicking anywhere deselects
  all units. Right-clicking on a unit selects that unit." [stated]
- Cro-Magnon equipment: "men carry a bow & arrow, and Cro-Magnon women
  carry a boomerang" — equip via weapon icons before boarding rafts.
  [stated]
- Mana UI described as a "storm cloud icon at the top of the screen";
  >100 mana requires additional totems/altars/temple. [stated]
- Magic menu: available spells "surrounded by a button border"; hover
  shows mana cost; red-X cursor = invalid target. [stated]
- Ritual list matches page 5; adds that Sacrifice gives "mana points"
  (demo-installer version specifies = Spirit stat). [stated]
- Spell notes: Eagle Sight "increases … Smarts by their Spirit, which
  increases their **sighting distance**" (demo-installer says "darkness
  they can uncover"); "Meteor, in most cases, destroys the unit it hits
  in one shot." [stated]
- Victory: destroy "the entire enemy tribe" → "You Win!" → Gloat or
  "Next scenario" (demo-installer says "You win!" / Gloat-or-quit).
  [stated]

| Turn | Topic |
|---|---|
| 1 | Become Parents first; 4 menu tabs incl. Magic (storm cloud) |
| 400 | Build food structure immediately (10 wood/10 stone start) |
| 1200 | Newborns auto-research; pick a tech (Raft → Wood Carving) |
| 1600 | Assign Gatherers; wood from trees, stone from east-side rock |
| 2300 | Roads research available |
| 2700 | Food surplus vs. population; more food buildings |
| 3300 | Wheat = grass/dirt only; corrals most terrain; hives small + defensive |
| 3700 | Raft placement: Construction → raft icon → water's edge → green hexes |
| 4300 | Explore with Warriors; fog-of-war reveal |
| 4700 | Equip weapons at armory/unit menu; board raft by left-click |
| 5300 | Worship at Totem Pole; mana = storm cloud icon |
| 6200 | >100 mana needs more religious buildings |
| 7200 | Magic tab spell browser; mana cost on hover; invalid = red X |
| 7700 | Ritual/spell roster (see page 5) |
| 8000 | Spell roles: Eagle Sight/Water Walking = allies; Lightning/Meteor = enemies |
| 8700 | Victory condition + Gloat/Next scenario |

## Demo-installer `missionhelp`

Contains **only** `[DemoHelp]` (16 steps, `Turn0=100` … `Turn15=8000`) —
the version summarized in the earlier revision of this page. Notable
differences from retail `[DemoHelp]`:

- Turn numbering starts at 100 (retail at 1) and ends at 8000 (retail 8700).
- Gives concrete numbers the retail text omits: totem "maximum of 100
  mana points", altar 200, temple 1000; Sacrifice = Spirit value;
  Reclaim = one-quarter resources; Create Hero/Shaman effects.
- Adds the "swirling cursor" / target-tint description and the
  "Eagle Site" typo (retail spells it "Eagle Sight").

## Mechanics confirmed across all help files [stated]

- Four UI tabs: **Unit, Construction, Research, Magic** — Magic tab can be
  empty in no-magic scenarios.
- Selection: click or drag-box; right-click context (deselect / move /
  board raft / target).
- Buildings: pick from Construction tab → placement hex preview
  (green/yellow/orange validity) → signpost → Builder constructs.
- Breeding requires a Hut; Parents idle when food surplus = 0; newborns
  default to Thinker/research.
- Food buildings have terrain constraints (wheat: grass/dirt; corrals:
  most terrain; hives: small footprint + minor defense).
- Rafts build only on water (green hexes at shoreline).
- Mana: worship generates it; capacity scales Totem 100 → Altar 200 →
  Temple 1000; >100 requires more than one religious building.
- Fog of war: "darkness" revealed by moving units; Eagle Sight extends it.
