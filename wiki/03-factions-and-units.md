# 3. Factions & Units

Stat scale meaning (e.g., what "BaseStrength=5" translates to in damage) is **[unknown]** — the engine code is absent. `PracticeTime` values appear to be research/learning durations in unspecified units. **[inferred]**

## Tribesfolk (playable factions' units)

Base stats are identical across the three tribal cultures; only weapons and
one speed value differ.

| Unit | Str | Spd | Smarts | Spirit | Armor | Food | Weapons (damage / practice) |
|---|---|---|---|---|---|---|---|
| Neanderthal Male | 5 | 5 | 4 | 6 | 0 | 1 | Pickaxe 4 · Torch 6 · Club 12 (5) · Axe & Shield 12 (5) |
| Neanderthal Female | 5 | 5 | 4 | 6 | 0 | 1 | Pickaxe 4 · Torch 6 · Thrown Axe 8 (5) |
| Neanderthal Shaman | 5 | 5 | 4 | 6 | 0 | 1 | Pickaxe 4 · Torch 6 |
| Cro-Magnon Male | 4 | 6 | 6 | 4 | 0 | 1 | Pickaxe 4 · Torch 6 · Bow 8 (5) · Spear & Shield 12 (5) |
| Cro-Magnon Female | 4 | 6 | 6 | 4 | 0 | 1 | Pickaxe 4 · Torch 6 · Boomerang 6 (5) |
| Cro-Magnon Shaman | 4 | 6 | 6 | 4 | 0 | 1 | Pickaxe 4 · Torch 6 |
| Saurian (Female) | 6 | 4 | 5 | 5 | 1 | 1 | Pickaxe 4 · Torch 6 · Javelin 8 (5) · Sword & Shield 12 (5) |
| Saurian Shaman | 6 | 4 | 5 | 5 | 1 | 1 | Pickaxe 4 · Torch 6 |

Notes:

- Every tribesperson also has `No Item Damage=2` — bare-handed/fist damage.
  [stated]
- **Shamans** have no dedicated weapon entries; they are casters/support.
  [inferred]
- `FoodNeeded=1` on all tribesfolk; `FoodNeeded=2` on T-Rex. [stated]

## Dinosaurs (Saurian-aligned)

| Unit | Str | Spd | Smarts | Spirit | Armor | Food |
|---|---|---|---|---|---|---|
| Raptor | 5 | 10 | 1 | 0 | 1 | 1 |
| Pterodactyl | 1 | 5 | 1 | 0 | 0 | 1 |
| T-Rex | 30 | 8 | 1 | 0 | 5 | 2 |

- Dinosaurs are tamed by capturing eggs and hatching them at nests —
  confirmed by Saurian campaign mission 2 ("Empty Nest"). [stated]
- T-Rex is by far the strongest unit in the game (Str 30, Armor 5). [stated]

## Wildlife / neutral creatures

| Unit | Str | Spd | Smarts | Spirit | Armor | Food | Notes |
|---|---|---|---|---|---|---|---|
| Bee Swarm | 1 | 1 | 1 | 0 | 100 | 0 | Nearly invulnerable armor; hazard near hives [inferred] |
| Shark | 10 | 6 | 8 | 0 | 0 | 0 | Aquatic threat [inferred] |
| Tornado | 10 | 2 | 1 | 0 | 100 | 0 | Also a Sky ritual (Ritual 26) [stated] |

## Vehicles / siege / constructs

| Unit | Str | Spd | Smarts | Armor | Wood | Stone | Food |
|---|---|---|---|---|---|---|---|
| Raft | 8 | 3 | 0 | 2 | 8 | 0 | 0 |
| Javelin Thrower | 15 | 3 | 1 | 4 | 10 | 5 | 0 |
| Catapult | 30 | 3 | 1 | 6 | 20 | 10 | 0 |
| Tower | 30 | — | 2 | 12 | 5 | 25 | 0 |
| Wall | 0 | — | 0 | 0 | 1 | 0 | 0 |
| Golem | 25 | 3 | 1 | 0 | 8 | — | 0 |

- Towers have no `BaseSpeed` (static defense). [stated]
- Golem has no Wood/Stone/FoodProduced fields in its block — cost may come
  from ritual/research data instead. [unknown]

## Corpses / decay states

Eight near-identical placeholder stat blocks exist for remains:
`Decaying`, `Skeleton`, `Decaying Saurian`, `Saurian Skeleton`,
`Decaying Raptor`, `Raptor Skeleton`, `Decaying T-Rex`, `T-Rex Skeleton` —
all Str 2 / Spd 2 / Smarts 2 / Armor 0. [stated] These likely mark dead
units before the Death-god "bone" resource is harvested. [inferred]
