# 4. Buildings & Structures

Placement rules (e.g., rafts must be built on water) come from the tutorial. [stated]

## Production & military buildings

| Building | Str | Armor | Wood | Stone | Food out |
|---|---|---|---|---|---|
| Neanderthal Hut | 16 | 6 | 6 | 10 | 0 |
| Cro-Magnon Hut | 16 | 4 | 10 | 6 | 0 |
| Dinosaur Nest | 16 | 4 | 8 | 8 | 0 |
| Neanderthal Carver | 8 | 2 | 3 | 5 | 0 |
| Cro-Magnon Carver | 8 | 2 | 5 | 3 | 0 |
| Saurian Carver | 8 | 2 | 4 | 4 | 0 |
| Neanderthal Armory | 30 | 10 | 10 | 20 | 0 |
| Cro-Magnon Armory | 30 | 8 | 20 | 10 | 0 |
| Saurian Armory | 30 | 8 | 15 | 15 | 0 |
| Campfire | 8 | 2 | 4 | 4 | 0 |

- Each culture has its own hut, carving hut, and armory with different
  wood/stone cost splits — Neanderthal favors stone, Cro-Magnon favors wood.
  [stated]

## Food production

| Building | Str | Armor | Wood | Stone | Food out |
|---|---|---|---|---|---|
| Yak Corral | 8 | 2 | 8 | 0 | 4 |
| Bee Hive | 4 | 1 | 4 | 0 | 2 |
| Wheat Field | 8 | 2 | 8 | 0 | 4 |

- Wheat fields and yak corrals produce the most food; bee hives are small and fit anywhere.

## Resource storage / utility

| Building | Str | Armor | Wood | Stone | Purpose |
|---|---|---|---|---|---|
| Water Cistern | 10 | 4 | 2 | 8 | Buckets of water |
| Poison Cistern | 10 | 4 | 2 | 8 | Buckets of poison |
| Medicine Cistern | 10 | 4 | 2 | 8 | Buckets of medicine |
| Tar Cistern | 10 | 4 | 2 | 8 | Buckets of tar |

- The four bucket contents (water/tar/medicine/poison) are magic reagents — used by spells like Tarpit, Plague, Immolate.

## Religious buildings (mana infrastructure)

| Tier | Totem Pole | Altar | Temple |
|---|---|---|---|
| Exists per god | Earth / Death / Sky Totem Pole | Earth / Death / Sky Altar | Earth / Death / Sky Temple |
| Strength | 20 | 20 | 50 |
| Armor | 2 | 5 | 5 |
| Stone cost | 6 | 12 | 1* |
| Wood cost | 0 | 0 | 1* |
| Mana capacity | 100 | 200 | 1000 |

\* Temple wood/stone costs of 1 each look anomalous — likely ritual-created
(buildings made by magic rather than construction), consistent with
`Create Totem/Altar/Temple` rituals costing mana instead. [inferred]

- "Bone or gold sacrificed at an altar generates 25 mana." [stated] key 476
- "Only shamans can pray at temples, but they generate twice as much mana."
  [stated] key 477
- Rituals `Create Totem` (2000), `Create Altar` (4000), `Create Temple` (20000) build these remotely for mana.

## Other structures

| Structure | Stats | Notes |
|---|---|---|
| Road | Str 1, Stone 250 | Movement-speed infrastructure; "Roads" is a research track [stated] |
| Trench | Str 1 | Defensive earthwork; no cost fields [stated] |
| Marker Post / Build Marker | Str 1 | Placement signpost for queued construction [inferred] |
| Wood Field | Str 1 | Wood-gathering plot [inferred] |

## Decay / corpse structures

`Decaying` and `Skeleton` variants (plus per-species versions for Saurian,
Raptor, T-Rex) exist as stat blocks — see
[Units](03-factions-and-units.md#corpses--decay-states). [stated]

## Difficulty & campaign gating [stated]

- **Neanderthal campaign = High difficulty**
- **Cro-Magnon campaign = Low difficulty**
- **Saurian campaign = Medium difficulty**

Multiplayer can disable races and religions ("No Cromagnons Allowed", "No Sky Allowed", etc.).
