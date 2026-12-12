# 5. Magic & Rituals

Magic is the game's strategic layer: tribe members **worship** at religious buildings to generate **mana**, which is spent on rituals (spells and remote construction).

## The three gods

| God | Alignment | Signature flavor (from mission text) |
|---|---|---|
| **Earth** | Neanderthal | Stone creation, golems, land manipulation, earthquakes |
| **Sky** | Cro-Magnon | Weather, vision, missiles (meteor, lightning, geyser) |
| **Death** | Saurian | Fire, plague, raising the dead, bone resource |

Multiplayer can disable religions entirely ("No Earth/Sky/Death Allowed").

## Mana economy

```mermaid
graph TD
    W["Worshippers pray<br/>at Totem/Altar/Temple"] --> M["Mana pool<br/>(stored in building)"]
    B["Bone or Gold sacrificed<br/>at Altar = 25 mana"] --> M
    S["Sacrifice ritual<br/>kills tribesman → mana = Spirit"] --> M
    M --> R["Rituals / Spells<br/>(26 total, COST in mana)"]
    R --> T["Create Totem 2000"]
    R --> A["Create Altar 4000"]
    R --> TP["Create Temple 20000"]
    T --> W
    A --> W
    TP --> W
```

- Totem Pole capacity **100 mana**, Altar **200**, Temple **1000**.
- "Bone or gold sacrificed at an altar generates 25 mana." [stated] key 476
- The Sacrifice ritual yields mana equal to the victim's Spirit stat.
- **Bone** becomes a resource late-game (Death god); **Gold** and **Silver** appear as mineable magic resources. "Bone: 100 Mana", "Gold: 100 Mana" strings suggest conversion rates.

## All rituals (Release 1.2)

### Universal (`TYPE=ALL`)

| # | Ritual | Mana cost | Effect (from name/context) |
|---|---|---|---|
| 1 | Create Shaman | 10,000 | Turns a female tribesman into a shaman [inferred] |
| 2 | Create Hero | 10,000 | Empowers a male tribesman (Str/Armor up) [stated] tutorial |
| 3 | Disenchant | 20,000 | Removes magic from a unit [inferred] |
| 4 | Sacrifice | 0 | Kill a tribesman for mana [stated] |
| 5 | Reclaim | 0 | Destroy a building, recover ¼ resources [stated] |
| 6 | Create Totem | 2,000 | Remote-build a totem pole |
| 7 | Create Altar | 4,000 | Remote-build an altar |
| 8 | Create Temple | 20,000 | Remote-build a temple |

### Earth magic (`TYPE=EARTH`)

| # | Ritual | Mana cost | Notes |
|---|---|---|---|
| 9 | Stoneskin | 10,000 | Armor buff [inferred] |
| 10 | Heal Land | 20,000 | Repairs terrain/buildings [inferred] |
| 11 | Petrify | 40,000 | Turns target to stone [inferred] |
| 12 | Land Bridge | 60,000 | Connects islands (Neanderthal 8) [stated] |
| 13 | Earthquake | 80,000 | Area destruction [inferred] |
| 14 | Volcano | 100,000 | Creates volcano (Cromagnon 9 objective) [stated] |

### Death magic (`TYPE=DEATH`)

| # | Ritual | Mana cost | Notes |
|---|---|---|---|
| 15 | Enrage | 10,000 | Buffs enemies/allies? [unknown] |
| 16 | Immolate | 20,000 | Assassination tool (Saurian 6) [stated] |
| 17 | Inferno | 40,000 | Fire attack (Saurian 7) [stated] |
| 18 | Create Tarpit | 60,000 | Sticky trap (Saurian 8) [stated] |
| 19 | Raise Dead | 80,000 | Undead units [inferred] |
| 20 | Plague | 100,000 | Disease [inferred] |

### Sky magic (`TYPE=SKY`)

| # | Ritual | Mana cost | Notes |
|---|---|---|---|
| 21 | Eagle Sight | 10,000 | +Smarts by Spirit; reveals map [stated] |
| 22 | Water Walking | 20,000 | Cross water without rafts [stated] |
| 23 | Lightning Bolt | 40,000 | Accurate, weak vs armor [stated] |
| 24 | Meteor | 60,000 | Usually kills target, less accurate [stated] |
| 25 | Geyser | 80,000 | Water eruption (Cromagnon 9) [stated] |
| 26 | Tornado | 100,000 | Storm (Cromagnon 10) [stated] |

## Spell mechanics notes [stated, from tutorial]

- Spells have **mana costs** shown on hover; invalid targets show a red "X" cursor.
- Cast spells visibly change the target's color as a status indicator.
  [stated] Turn 12
- Lightning Bolt: "less effective against heavily armored units and
  buildings, but is more accurate than Meteor." [stated] Turn 14
- Meteor: "usually destroys the unit it hits, but tends to be less accurate
  than Lightning Bolt." [stated] Turn 14

## Version note [stated]

Costs above are **Release 1.2 (retail/rip)** values. The demo build
(`20.0.2`) charges more for top-tier rituals — retail 60k/80k/100k become
80k/160k/300k for rituals 12–14, 18–20, 24–26. See
[Technical Reference](10-technical-reference.md).

## Spell unlock progression [inferred from campaigns]

Each campaign mission introduces new spells in roughly ascending mana-cost order: Meteor early (demo/Cromagnon 1–2), then utility (Water Walking, Lightning), then signature god spells (Volcano, Inferno, Tarpit, Geyser, Tornado).
