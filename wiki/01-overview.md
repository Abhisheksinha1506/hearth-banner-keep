# 1. Overview

## Identity

| Field | Value | Evidence |
|---|---|---|
| Title | *Hearth Banner Keep* | [stated] Readme.txt |
| Platform | Windows 95+, DirectX 6 | [stated] Readme.txt |
| Genre | Real-time strategy / god-game hybrid (tribal management + combat + magic) | [inferred] from INI data; title alone is ambiguous |

## What kind of game is this?

Hearth Banner Keep is a real-time strategy game in which the player guides a tribe
through three eras — Neanderthal, Cro-Magnon, and Saurian — each aligned to a
god (Earth, Sky, Death). Gameplay centers on:

- **Economy:** gathering food, wood, and stone; breeding tribe members with inheritable stats.
- **Construction:** huts, armories, farms, cisterns, religious buildings, fortifications.
- **Research:** technology tracks researched by "Thinkers" at the campfire.
- **Magic:** worship-based mana generation and 26 rituals/spells across three gods.
- **Combat:** unit tactics (Guard/Sentry/Warrior jobs), siege weapons, and enemy factions.
- **Multiplayer:** LAN, modem, serial, and Internet play via DirectPlay and a metaserver.

## What this contains

Three "versions" survive, but each is reduced to **INI game-data files plus
legal/readme documents** — no executables, art, audio, or scene files:

| Variant | Data version | Scope |
|---|---|---|
| `DoW/` (full) | Release 1.2 | Complete data tables, all campaigns, multiplayer config |
| `rip/DoW/` | Release 1.0 | Identical data except the `VERSION=` line |
| `demo-installer/DoW/` | `20.0.2` (demo) | Same unit/building tables with demo tuning; 1 mission; no multiplayer config |

See [Technical Reference](10-technical-reference.md) for the full version
diff and [File Inventory](11-file-inventory.md) for every file.

## What vs. what is missing

**Survives:** complete text/config layer — unit stats, building costs, magic
costs, research names, UI strings, mission texts, sound-event names, credits,
tutorial script, licenses.

**Missing:** the entire binary/asset payload. Whether that payload exists elsewhere is unknown.

**Result:** nothing in this folder can be launched or played.

## Reading order

New here? Start with [History & Credits](02-history-and-credits.md), then
[Factions & Units](03-factions-and-units.md) and
[Magic & Rituals](05-magic-and-rituals.md) for the core game systems,
[Campaign & Missions](07-campaign-and-missions.md) for content, and
[Gaps & Licensing](12-gaps-unknowns-and-licensing.md) before doing anything
with the material.
