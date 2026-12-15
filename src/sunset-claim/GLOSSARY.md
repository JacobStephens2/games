# Sunset Claim

A deterministic 7x7 island survival **Genre Slice**: spend each **Daylight** exploring the **Fog**, gathering and fortifying, then hold the **Campfire** through **Nightfall**, for the five Nights of one **Run**.

## Language

**Campfire**:
The centre tile every **Raid** marches on. It starts a **Run** with 3 health and loses 1 for each raider that reaches it. When it goes out the **Run** ends in Defeat.
_Avoid_: Base, fire, hearth, HQ

**Daylight**:
The phase in which the player acts: 6 actions a day, each one Explore, a harvest or a build. Spending the last action or ending the day early brings **Nightfall**.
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
