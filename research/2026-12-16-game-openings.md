# First decisions in the ten local games

*16 December 2026 · Local working tree based on `4cf81a4`, including the per-game Remix links.*

These trials use each game's own TypeScript simulation. The [local roster](../src/games.ts) excludes external games. Simulation time runs at [60 ticks per second](../src/kit/timestep.ts). Browser tests cover inputs and layout separately. There were no human playtesters, so the runs tell us about the rules and about specific strategies. They cannot tell us whether a person found a game fun.

## What changed after testing

| Experiment | Result | Decision |
| --- | --- | --- |
| Supply Line, 48 Catch Up runs per strategy | Buying only Vanguards won 40 runs and alternating Skirmisher and Vanguard won 31. With the new rules they won 38 and 36 respectively. Skirmishers alone won 9. | The discount ends when you get a flag back. Vanguards take twice as long to capture in this mode. There are no free units. The original unit stats stay intact. |
| Ice Cut, ten cuts on each of 31 dates | The old lane pattern gave 93/93 untouched wins across three drag speeds. With curved paths, repeating the route immediately gave 4/93 untouched wins in the original and 7/93 in Feeding Frenzy. | Keep the suggested opening safe. Let the lower pike roam if it survives the first cut. Keep one pike in a lane in later ponds of the original. In Feeding Frenzy all pike roam from pond two. |
| Rift Blade, 100 stationary runs with each shield count | With zero, one and two shields the median times to defeat or draft were 3.5, 8.0 and 12.3 seconds. Respectively 0, 11 and 11 runs reached the draft. | One shield covers one shot in round one of the original. A second shield added time with no extra drafts in this test. |
| Breach Line, 31 full operations per setting | A greedy squad won 11 times at two Grid Integrity, 17 at three and 25 in the original at six. Passing the very first turn was fatal on 7, 1 and 0 maps respectively. | Three points in Last Stand. On `remix:2026-12-01` the player still needs to intervene. End Turn warns of collapse. The move preview shows the projected Grid when the move makes a difference. |
| Sunset Claim on `ember` | Gather 31 and 23 and build at 23. The tower takes the forecast from one to two Campfire HP. Exploring 30 saves the third point. A Palisade on 31 alone leaves the forecast at two. | Explain visibility after the first Watchtower. Show the night forecast when deciding whether to end the day. Extra Remix raiders start on night two. |
| Order Ledger | The spring quota was reachable for zero Orders. Hand checks also found openings where no card could produce anything alone. | The first clear each season is free in Wild Growth. Guarantee a producer in the opening hand and show the change in Harvest on each scoring tile. |

**Reproduction.** Run `node scripts/playtest-openings.js` from the root for the [current comparisons](../scripts/playtest-openings.js). Supply Line repeats each sequence on `remix:trial-0` through `remix:trial-47`, attempting the next order once a second until affordable. Stop after 120 seconds. Before the clock change, delaying the first mixed purchase six seconds reduced wins from 31 to 11. The browser now keeps the game still until the first order. Rift Blade aims at the nearest rival on `trial-0` through `trial-99`, pressing the blade action every 30 ticks for up to 45 seconds. Breach Line uses the [existing bot](../tests/e2e/breach-line-bot.js) and picks the first perk. Breach Line and Ice Cut use December 1–31, 2026. Prefixing a seed with `remix:` can change the terrain, so mode comparisons also reflect different deals.

### Does watching the pike help?

The second Ice Cut trial uses the same ten cuts and perks as the initial run below. Each drag lasts 0.6 seconds. Pause half a second before each attempt and retry a broken cut after the game unfreezes. The second strategy also waits up to 2.5 seconds for a gap. Every tenth of a second, it checks whether a predator is within 2.6 pond units of the cut or could reach that margin during the drag at its current velocity. It cannot predict future turns.

| 31 seeds per row | Wins with fixed pause | Wins waiting for a gap | Untouched wins waiting for a gap |
| --- | ---: | ---: | ---: |
| Straight lanes in the original before tuning | 31 | 31 | 31 |
| Curved paths in the original | 15 | 30 | 27 |
| Sharper turns in the original, trial only | 20 | 27 | 14 |
| Curved paths in Feeding Frenzy | 14 | 26 | 12 |

The gentler curves gave the clearest reward for watching the fish. Waiting added two seconds per run on average in the original. The sharper trial raised the heading oscillation from 0.28 to 0.71 radians and advanced its phase every four pond units per radian instead of eleven. The [reproduction script](../scripts/playtest-openings.js) runs the two current modes. Straight lanes and sharper turns are historical comparisons.

The measurements below record the earlier openings that motivated this pass. The linked source files now include the revisions.

## Initial priorities

1. **Let a newcomer recognize the ordinary game.** An early [Catalog](../src/index.html) prototype promoted one game each day. Since [New Seed](../src/kit/hud.ts) keeps a challenge active, players could stay in that mode by accident. Now the [game card](../src/catalog.ts) opens the original and its Remix link explains the variation on hover or keyboard focus. Touch players can compare both options in Preview. A [loss](../src/kit/share.ts) offers a way back to the original.
2. **Give the first success a useful sequel.** A plate arriving in Beltline or a flag changing hands in Supply Line should reveal what the player needs next. Both games can reward a move that fails badly when repeated.
3. **Spend difficulty where a decision changes.** A one-life pond sounds hard, yet a fixed route cleared every Ice Cut trial. An early pause hurt the alternating Supply Line sequence most. Test variation and recovery before raising difficulty across a whole game.

## Initial runs on December seeds

**Supply Line.** On each seed I bought the first unit at tick zero. Starting at the stated gap I attempted the next purchase every 30 ticks, retrying it until affordable, then repeated the sequence. I stopped at 90 seconds. The [simulation](../src/supply-line/simulation.ts) and [strategy tests](../src/supply-line/simulation.test.ts) expose the same order and advance functions. The [game](../src/supply-line/main.ts) now waits for the first order.

| Repeated sequence | Gap after first order | Won | Lost | Still running |
| --- | ---: | ---: | ---: | ---: |
| Skirmisher | 0.5 s | 4 | 27 | 0 |
| Vanguard | 0.5 s | 29 | 0 | 2 |
| Skirmisher then Vanguard | 0.5 s | 28 | 1 | 2 |
| Skirmisher then Vanguard | 6 s | 19 | 6 | 6 |
| Vanguard | 6 s | 29 | 0 | 2 |

Show the income change on a newly taken flag and preview what the player can afford next. Before adjusting prices, test whether more commanders can punish repeated Vanguards. A strategy that wins by pressing one button can make learning the other three feel pointless.

*Update, 2026-12-31:* the commander now scouts the lane and answers an advance. Repeating Vanguards once a second fell from 97% to 36% of 300 fresh seeds in the original, and from 88% to 34% in Catch Up. A Skirmisher, a Mill, then two Vanguards to each Fortify still won 100% and 94%. No price or unit stat changed. `src/supply-line/balance.test.ts` repeats the check.

**Beltline.** [Coaching](../src/beltline/tutorial.ts) ends on the first counted item. [Contract 1](../src/beltline/sim.ts) needs 72 plates in 150 seconds. An unboosted processor needs 108 seconds of crafting alone. Veins hold 48–80 ore, one per plate. On December 5 the richest iron vein held 71. After first delivery, show the line's shortfall and point to a second supply. For example, “This vein can make 60 plates. Find 12 more.” In Rush Orders point to copper as soon as iron flows.

**Ice Cut.** I got 186 wins without a hit across 31 dates, both modes and three drag durations. For each cut I interpolated from x = −2 to 102 over 12, 60 or 120 ticks, holding y fixed. On the 100-unit pond the y sequences were `49, 75, 55`, then `40, 66, 86`, then `32, 51, 70, 88`. I picked Golden Lure twice. [Patrol](../src/ice-cut/patrol.ts) changes horizontal speed, leaving gaps between [lanes](../src/ice-cut/simulation.ts). The [larger piece stays](../src/ice-cut/geometry.ts), even when it contains no predators. Keep the first pond legible and demonstrate one bank-to-bank cut. In pond three, test a clearly telegraphed lane change. Watch whether players change their cut after seeing it.

## Other opening checks before tuning

| Game | Evidence and next experiment |
| --- | --- |
| [Rift Blade](../src/rift-blade/main.ts) | The game waits for input. Moving right for one tick then stopping led to defeat at tick 164 (2.73 seconds) in all 31 [runs](../src/rift-blade/simulation.ts). Before motion, show the one-hit rule. Let the first incoming threat slow briefly in optional practice. |
| [Deep Vein](../src/deep-vein/director.ts) | After entering, idle [runs](../src/deep-vein/run.ts) took first damage at 5.5–9.33 seconds and ended at 11.55–15.87 seconds. Pulse one nearby route on the [map](../src/deep-vein/instruments.ts) until the player finds a vein. Test whether they can locate the second unaided. |
| [Crown & Frontier](../src/crown-and-frontier/simulation.ts) | Villagers start gathering automatically. With no orders the rival took its first [shrine](../src/crown-and-frontier/shrines.ts) in 12.9–33.2 seconds. Start with “Drag around the forward group, then right-click a shrine.” Introduce the [build and train keys](../src/crown-and-frontier/input.ts) after that order. |
| [Breach Line](../src/breach-line/operation.ts) | Immediately [ending turn](../src/breach-line/encounter.ts) lost the opening encounter on 7/31 remix seeds and 0/31 originals. Put projected Grid loss on End Turn. Recalculate it during the existing [move preview](../src/breach-line/breach-line.ts) so a save becomes visible before commitment. |
| [Sunset Claim](../src/sunset-claim/island.ts) | Ending day immediately left one of [three Campfire health](../src/sunset-claim/rules.ts) in every original and ended every remix run. Show predicted damage beside End Day and let the player see the forecast change as they place a tower. |
| [Order Ledger](../src/order-ledger/simulation.ts) | December 4, 24 and 25 dealt only multipliers. Clearing four Brambles scored 40 against a 30 quota on every seed, with all four Orders still available in remix. For the first teaching deal, pair a producer with a compatible neighbor. Preview their gain together before spending the Order, alongside the [current total](../src/order-ledger/main.ts). |
| [Watchfires](../src/watchfires/tutorial.ts) | The checklist accepts one hill at a Horn. A [Feat](../src/watchfires/simulation.ts) takes two and [Horns](../src/watchfires/rules.ts) are 90 seconds apart. Let the first captured hill reveal the second target, then offer to sound a practice Horn and show the point earned. |

## First human check

Give a newcomer the Catalog without directions. Record which mode they think they entered, when they first change the game state intentionally, and what they expect their next move to accomplish. After a loss, see whether they can name and try a different choice on the same seed. On a second seed, remove the suggested target to check what they learned.
