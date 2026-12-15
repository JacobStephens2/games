# Sunset Claim

A deterministic 7x7 island survival **Genre Slice**: spend each **Daylight** exploring the **Fog**, gathering and fortifying, then hold the **Campfire** through **Nightfall**, for the five Nights of one **Run**, drafting a **Dawn Boon** at each dawn between them.

## Language

**Campfire**:
The centre tile every **Raid** marches on. It starts a **Run** with 3 health and loses 1 for each raider that reaches it. When it goes out the **Run** ends in Defeat.
_Avoid_: Base, fire, hearth, HQ

**Daylight**:
The phase in which the player acts: 6 actions a day, each one Explore, a harvest or a build. Spending the last action or ending the day early brings **Nightfall**. Every day after the first opens on a **Dawn Boon** draft, and no action can be spent until it is made.
_Avoid_: Day phase, turn, build phase, action points

**Nightfall**:
The phase in which tonight's **Raids** resolve without the player, one Night tick at a time: every **Raid** lands or marches, every **Watchtower** volleys, then the raiders standing on the **Campfire** damage it. The simulation keeps the beat: it counts fixed `1/60` steps and resolves a Night tick on every 37th. Surviving the fifth Nightfall wins the **Run**.
_Avoid_: Night phase, combat, wave, siege

**Fog**:
What covers every tile not yet revealed. A Fog tile beside revealed land can be explored for one **Daylight** action, a **Brazier** lifts it from the tiles around it, and no **Watchtower** volleys at raiders standing in it. Lifted Fog never returns.
_Avoid_: Fog of war, darkness, shroud, unexplored

**Palisade**:
A structure (1 Wood, 1 Stone) that raiders must break before they pass. It stands two **Skirmisher** strikes, and a **Ram** smashes it in one.
_Avoid_: Wall, fence, barricade

**Watchtower**:
A structure (2 Wood, 1 Stone) that looses one volley each Night tick at a **Raid** within 2 tiles walked: the one nearest the **Campfire** among those its volley can wound, or the nearest of all when it can wound none. A volley routs 1 raider, or 2 while a **Brazier** lights the Watchtower.
_Avoid_: Tower, archer, turret

**Brazier**:
A structure (1 Wood, 2 Stone) whose light reaches the 8 tiles around it. Built, it lifts their **Fog** for good. Standing, it adds 1 to the volley of each **Watchtower** among them.
_Avoid_: Torch, beacon, lamp, bonfire

**Skirmisher**:
The fast raider archetype. Skirmishers land anywhere on the shore but mid-shore, zigzag to the **Campfire** 2 tiles a Night tick and deal 1 damage a strike.
_Avoid_: Scout, runner, flanker

**Ram**:
The armored raider archetype. Rams land mid-shore, march straight in 1 tile a Night tick and smash any structure in one strike. Their armor turns 1 raider's worth of every volley, so only a **Watchtower** lit by a **Brazier** wounds them.
_Avoid_: Brute, siege unit, tank

**Raid**:
One group of raiders of a single archetype on one **Attack Vector**. A Night brings one to four.
_Avoid_: Wave, squad, party

**Attack Vector**:
The path a **Raid** walks from its landing tile on the shore to the **Campfire**, fixed by the **Seed** and marked on the board through **Daylight**. A vector raided on one Night is raided on every later Night.
_Avoid_: Lane, route, approach

**Relic**:
What a Relic Shrine yields for one **Daylight** action. Relics buy nothing and score the most: 100 each.
_Avoid_: Treasure, artifact, loot

**Dawn Boon**:
A change to the rules, drafted for the rest of the **Run**. Each of the first four Nights survived ends on a draft: 3 Dawn Boons fixed by the **Seed**, the Night and the Dawn Boons already held, never one the Run holds, of which the player takes 1. There are seven. **Long Dawn** adds 1 action to every **Daylight**. **Ironbound Stakes** adds 1 strike to every **Palisade**, standing or yet to be built. **Far Sight** adds 1 tile to every **Watchtower**'s volley. **Ember Splash** makes each **Brazier** rout 1 raider a Night tick from every **Raid** in its light, before the Watchtowers volley: armor turns the embers, and two Braziers that light the same tile rout no more there than one. **Rich Harvest** adds 1 Wood to every Forest and 1 Stone to every Quarry. **Salvage** returns the Wood and Stone of any structure raiders break. **Banked Coals** adds 1 health to the **Campfire** and to the most it holds.
_Avoid_: Perk, upgrade, blessing, buff

**Island Watch**:
The **Run**'s soundtrack: two **Adaptive Stems** cut from the same 16 bars at 100 BPM, the **Day Stem** and the **Night Stem**. Both start looping together on the player's first key press, click or tap and keep their place under Mute, so one can fade in over the other without losing the beat.
_Avoid_: BGM, background music, theme

**Day Stem**:
`day-calm`, the **Adaptive Stem** of acoustic guitar, synth pad and backing voices. It is the one heard through **Daylight**, a **Dawn Boon** draft and a Victory.
_Avoid_: Day track, calm loop

**Night Stem**:
`night-raid`, the **Adaptive Stem** of percussion and a low swell. It fades in over the **Day Stem** at **Nightfall**, fades back out at dawn and stays after a Defeat.
_Avoid_: Night track, raid loop, combat music
