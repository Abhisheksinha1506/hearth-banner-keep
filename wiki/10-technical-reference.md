# 10. Technical Reference

## file formats

| Extension | Count (approx.) | Role |
|---|---|---|
| `.txt` | 5 | License.txt, Readme.txt per variant |
| `.hlp` | 1 | Indeo 5 video help file (demo installer) |
| `.inf` | 3 | Autorun.inf stubs |

The folder named `hearth-banner-keep-original-source-code` contains **no source
code** — only game-data INIs. [stated]

## INI file schemas

### Definitions — entity database

```
[VERSION]
VERSION=Release 1.2

[<Entity Name>]
BaseStrength=N   BaseSpeed=N    BaseSmarts=N   BaseSpirit=N
BaseArmor=N      FoodNeeded=N
<Weapon> Damage=N   <Weapon> PracticeTime=N
WoodNeeded=N     StoneNeeded=N  FoodProduced=N
COST=N           (rituals only)
NAME=… TYPE=ALL|EARTH|DEATH|SKY   (rituals only)
```

- ~90 entity sections: units, buildings, wildlife, rituals.
- Units use `Base*` stats + per-weapon `Damage`/`PracticeTime`.
- Buildings/vehicles use `WoodNeeded`/`StoneNeeded`/`FoodProduced` instead
  of weapon fields.
- `RITUAL INFORMATION:N` sections hold `NAME`, `TYPE` (god or ALL), `COST`
  (mana).

### text — string table

Flat key=value section — `[Text]` in retail/rip, **`[English]` in the
demo**. `index=string` pairs (keys 0–589 retail). Contains UI labels, job
names, spell names, menu flow strings (including full multiplayer setup
dialogs), scoring labels, event messages. Some keys are missing (184, 186,
206–207, 211–212, 293, etc.) — likely removed features. [inferred]

### objectives — campaign data

Sections `[DEMO]`, `[CROMAGNON]`, `[NEANDERTHAL]`, `[SAURIAN]` (note the
leading space before `[CROMAGNON]` in the source — a quirk that may break
naive parsers). Each mission: `TitleN`, `NameN`, `TextN` with `\n`
escapes.

### SoundLevel — audio event map

`[SOUND_*]` sections with `Sound Level`, `Active`, `DEFINE(static)=<id>`.
Retail/rip versions are byte-identical; the demo variant is a 30-line
subset that adds `PATH(static)=` fields referencing a developer build
tree (paths redacted — see page 9).

### ListServer — multiplayer bootstrap

```
Port=6665                    ; client port
MetaserverPort=6667
IsMetaserverIP=1
MetaserverIP=207.71.15.69    ; hardcoded dev metaserver (long dead)
```

### credits — roll

Section-per-department, numbered `N=Name` entries. Comment notes engine
limit: "only be 20 sections and each section can only have 20 people".

### missionhelp — scenario help scripts

Retail/rip: two sections — `[Help]` (Cro-Magnon Scenario 1 training, 7
turns) and `[DemoHelp]` (16 turns). Demo-installer: `[DemoHelp]` only,
different turn numbering and wording. Format: `TurnN=<tick>` /
`TextN=<string>` pairs; retail header notes turn IDs must be ordered
0–19.

## Networking [stated, text + ListServer]

- **DirectPlay** API for all multiplayer; transports: Internet, LAN TCP/IP,
  serial (COM1–4, baud/stop/parity/flow-control config), modem (host phone
  number entry).
- Internet play flows through a **metaserver** for session discovery;
  hardcoded IP `207.71.15.69:6667` in Release 1.2 data.
- Diplomacy: peace/war declarations between tribes; AI replaces dropped
  players ("Replacement AI started").

## Version differences

| Aspect | rip (`Release 1.0`) | DoW (`Release 1.2`) | demo (`20.0.2`) |
|---|---|---|---|
| VERSION string | Release 1.0 | Release 1.2 | 20.0.2 |
| Speed diffs | — | — | Raptor 10→**8**, TRex 8→**6**, Raft 3→**2** (demo → retail) |
| Ritual COST diffs | — | — | Top-tier spells cost **more in demo**: rituals 12–14, 18–20, 24–26 — retail 60k/80k/100k become demo 80k/160k/300k |

Reading: the demo is a **simplified, slower** build whose top-tier ritual
costs are substantially higher than retail (60k→80k, 80k→160k,
100k→300k). Whether that reflects demo tuning or an earlier balance pass
is **[unknown]**.

## Notes

File-type semantics [uncertain — inferred]:

- `.scn` — scene/map files (81 across builds)
- `.sprt` — sprites
- `.table` — lookup tables (names suggest tile/texture conversion tables)
- `.texture` — texture bundles
- `.avi` — FMV (Boot.avi, per-mission intros, Victory screens)

None of these exist in this folder.
