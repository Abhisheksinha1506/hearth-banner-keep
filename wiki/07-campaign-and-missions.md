# 7. Campaign & Missions

| Campaign | Difficulty | Missions |
|---|---|---|
| Cro-Magnon | Low | 10 |
| Saurian | Medium | 10 |
| Neanderthal | High | 10 |
| Demo | — | 1 |

Map files themselves are absent.

## Demo

| # | Name | Objective |
|---|---|---|
| 1 | Hearth Banner Keep (Demo) | Learn Meteor spell; defeat Neanderthals south of a totem-pole village |

## Cro-Magnon campaign (Sky god — Low difficulty)

| # | Mission name | Objective (paraphrased) |
|---|---|---|
| 1 | Be Fruitful and Multiply | Grow village to 20 tribesmen |
| 2 | Over the Water | Build Armory + rafts; sail south; defeat Neanderthals |
| 3 | Siege the Day | Use catapults and javelin throwers vs. fortified Neanderthals |
| 4 | Charge of the Bucket Brigade | Use poison/medicine/tar/water; rescue shaman; escort to temple |
| 5 | Barbarians at the Gate | Worship + gather bone for mana; defend vs. Saurians |
| 6 | Mars Needs Women | Waterwalking spell; rescue women; destroy Saurians |
| 7 | Land of the Lost | Lightning spell; defeat Neanderthals |
| 8 | Cramped Quarters | Meteor spell; defeat Saurians + Neanderthals together |
| 9 | The Gods Must Be Crazy | Geyser spell; heroes/shamans/magic vs. both enemies |
| 10 | Extinction | Tornado spell; mine gold; final victory vs. both |

## Neanderthal campaign (Earth god — High difficulty)

| # | Mission name | Objective (paraphrased) |
|---|---|---|
| 1 | Tastes Like Chicken | Build village + armory; defeat Saurians east |
| 2 | Idol Threat | Defend vs. Cro-Magnon assault (explosive boulders, idols) |
| 3 | Golems in the Mist | Use stone golems; find & destroy Saurian village |
| 4 | Promised Land | Locate shaman; activate hidden temple |
| 5 | Venus Needs Men | Earth magic; liberate kidnapped men from amazons |
| 6 | Gold Rush | Build thriving village; use gold; defeat Saurians |
| 7 | Stoned | Create stone (new skill); wipe out Cro-Magnons + Saurians |
| 8 | Hot Time | Land Bridge spell; kill all Cro-Magnons |
| 9 | Shaky Ground | Defeat all enemies; Earth powers assist |
| 10 | Armageddon | Exterminate Cro-Magnons + Saurians in frozen north |

## Saurian campaign (Death god — Medium difficulty)

| # | Mission name | Objective (paraphrased) |
|---|---|---|
| 1 | The Other White Meat | Protect nests; defeat Cro-Magnons |
| 2 | Empty Nest | Capture eggs; hatch pterodactyl + raptor at nests |
| 3 | Where 'Dactyls Dare | T-Rex breeding research; use T-Rexes vs. Neanderthals |
| 4 | Might Against Magic | Win without magic first; Death god rewards powers after |
| 5 | Storming the Castle | Invade idol-guarded fort; defeat Neanderthals |
| 6 | Assassination | Find & kill Cro-Magnon hero emissary with Immolate |
| 7 | Fire Fight | Inferno spell; burn Cro-Magnons from northern forests |
| 8 | Sticky Situation | Tarpit spell; stop Neanderthal army |
| 9 | Bring Out Your Dead | Bone resource unlocked; defeat both enemies |
| 10 | The Last Supper | Final battle in icy wasteland vs. both factions |

## Campaign progression pattern [inferred]

```mermaid
graph LR
    subgraph CM["Cro-Magnon (Low) — Sky"]
        C1["M1-2: economy + rafts"] --> C2["M3-5: siege, buckets, mana"]
        C2 --> C3["M6-8: waterwalk, lightning, meteor"]
        C3 --> C4["M9-10: geyser, tornado + gold"]
    end
    subgraph SA["Saurian (Medium) — Death"]
        S1["M1-3: nests, eggs, T-Rex"] --> S2["M4-6: no-magic trial, fort, assassination"]
        S2 --> S3["M7-9: inferno, tarpit, bone"]
        S3 --> S4["M10: final battle"]
    end
    subgraph NE["Neanderthal (High) — Earth"]
        N1["M1-3: armory, defense, golems"] --> N2["M4-6: temple, rescue, gold"]
        N2 --> N3["M7-8: stone creation, land bridge"]
        N3 --> N4["M9-10: combined enemies, armageddon"]
    end
```

Each campaign escalates: early missions teach economy/building, mid-missions
introduce that god's signature magic, finales combine both enemy factions.
Spell unlock order loosely follows mana cost (cheap → expensive). [inferred]

## Multiplayer [stated]

Separate from campaigns: DirectPlay sessions over Internet (metaserver),
LAN (TCP/IP), serial, and modem. Players pick race (Cromagnon/Neanderthal/
Saurian) and religion (Earth/Sky/Death); "Computer" opponents and diplomacy
(pie/wireless peace & war declarations) supported. Scenario/map file must
match between host and client ("The local map file does not match the
server map file.").
