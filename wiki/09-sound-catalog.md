# 9. Sound Catalog

Each section has `Sound Level` (0–?), `Active` (0/1), and `DEFINE(static)=<id>` mapping to a sound resource. Actual `.wav` files are absent, so only event names and levels survive. All entries **[stated]**.

## Activation state

**54 of the 125 events are `Active=0`** in the retail data — including all
ritual sounds for Stoneskin, Petrify, Land Bridge, Enrage, Immolate,
Inferno, Tarpit, Plague, Eagle Sight, Water Walking, Lightning Bolt, and
Meteor, plus most `*_SELECT`/`*_YES` building confirms, zombie barks, and
several combat effects. This suggests events are enabled per-scenario or
that roughly half the catalog shipped disabled. [stated for the flag;
inferred for the reason]

## Event categories

### UI / system
`SOUND_TAB_CHANGE`, `SOUND_BUTTON_PRESS1/2`, `SOUND_PUT_SIGNPOST`,
`SOUND_BUILD_FINISH`, `SOUND_MAGIC_BUILD_FINISH`, `SOUND_SPELL_ACTIVE`,
`SOUND_SPELL_DISENCHANT`, `SOUND_MANADAMAGE`, building-select events
(`SOUND_BUILDING_SELECT`, `SOUND_CORRAL_SELECT`, `SOUND_BEEHIVE_SELECT`,
`SOUND_WHEATFIELD_SELECT`, `SOUND_TEMPLE_SELECT`,
`SOUND_ALTARTOTEM_SELECT`, `SOUND_IDOL_SELECT`, `SOUND_RAFT_SELECT`,
`SOUND_HEAVYWEAPON_SELECT`, `SOUND_GOLEM_SELECT`) and confirm barks
(`*_YES` variants for idol/raft/heavyweapon/golem).

### Creature voice barks (death / no / ouch / yes / love)
Pattern per species: `SOUND_<code>_{DEATH,NO,OUCH,YES}` plus `_LOVE` for
some.

| Code | Species | Extra |
|---|---|---|
| CF | Cro-Magnon Female | ALERT |
| CM | Cro-Magnon Male | — |
| CMF | Cro-Magnon Female | LOVE |
| NM / NF | Neanderthal Male / Female | NMF = Neanderthal Female LOVE |
| SF | Saurian Female | LOVE |
| ZOMBIE | generic zombie | — |
| PTE | Pterodactyl | — |
| RAP | Raptor | — |
| REX | T-Rex | — |

*(Note: Neanderthal Male "love"/pairing bark is `SOUND_NMF_LOVE` — likely a
naming quirk in the source; Saurian has only `SF` entries, consistent with
Saurians being female-only. [inferred])*

### Environment / weather
`SOUND_FLAP`, `SOUND_WAVE`, `SOUND_TARBUBBLE`, `SOUND_RITUAL_TORNADO`,
`SOUND_BEESWING`, `SOUND_WOODCOLLAPSE`, `SOUND_STONECOLLAPSE`,
`SOUND_TREEFALL`, `SOUND_EXTINGUISH`, `SOUND_YAKDEATH`,
`SOUND_SQUEAKYWHEEL`, `SOUND_EGGHATCH`.

### Combat / damage
`SOUND_DAMAGE_{CHOPFLESH,CHOPWOOD,CHOPSTONE,HARDFLESH,HARDWOOD,BITE}`,
`SOUND_BIGFLESHYBOOM`, `SOUND_FLESHYBOOM`, `SOUND_BUCKETSHATTER`,
`SOUND_BURNINGMAN`, `SOUND_BURNINGWOOD`, `SOUND_CATFIRE`,
`SOUND_JAVELINWHOOSH`, `SOUND_POISONSWING`, `SOUND_TORCHSWING`,
`SOUND_TARSUCK`, `SOUND_REXEATING`, `SOUND_PLUCKYEW`,
`SOUND_{LARGE,MEDIUM,SMALL}THUMP`, `SOUND_{LARGE,MEDIUM,SMALL}GLOP`,
`SOUND_{LARGE,MEDIUM,SMALL}SPLASH`, `SOUND_ZAP`, `SOUND_WHUFWHUF`.

### Magic / rituals
`SOUND_MAGICRISING`, `SOUND_METEORIMPACT`, `SOUND_TRANSFORMATION`,
`SOUND_RITUAL_{TORNADO,STONESKIN,HEAL_LAND,PETRIFY,LAND_BRIDGE,
EARTHQUAKE,VOLCANO,ENRAGE,IMMOLATE,INFERNO,TARPIT,RAISE_DEAD,PLAGUE,
EAGLE_SIGHT,WATER_WALKING,LIGHTNING_BOLT,METEOR,GEYSER}` — one dedicated
effect sound per ritual. [stated]

## Notes

- `Active=0` marks disabled/unused events (54 total — see above).
- `Sound Level` values observed: 10 (UI), 15 (most ambient/combat). Exact
  scale semantics [unknown].
- 20 ritual sounds + 8 ritual names not in SoundLevel (Sacrifice, Reclaim,
  Create Shaman/Hero/Totem/Altar/Temple, Disenchant partially covered by
  `SOUND_SPELL_DISENCHANT`) suggest some rituals reuse generic spell sounds.
  [inferred]
