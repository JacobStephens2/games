# Frontier Model Routing for Genre Slices (Verified Dec 14, 2026)

*Compiled: 2026-12-13 / Verified against live Dec 14, 2026 UTC leaderboards*
*Context baseline:* Compared against Jacob's Nov 11, 2026 snapshot (`/Users/jacob/syncthing/obsidian/research/2026-11-11-models-on-artificial-analysis-leaderboard.md`), major late-2026 frontier releases include **Muse Wonder Full & Muse Wonder** (Oct 12), **Gemini 4 Carbon** (Oct 28), **Claude Fable 5.2** (Nov 9), **Gemini 4 Hydrogen** (Nov 12), **GPT-6.2 Astra & GPT-6.2 Sol** (Nov 17), **Gemini 4 Neon** (Nov 18), **Muse Ember 1.1** (Dec 8, Meta's newest release), and **GPT-6.3 Astra** (Dec 11). **Grok 4.7** (Sep 21, 2026, xAI / SpaceXAI) remains xAI's latest publicly released model; Grok 4.8 and Grok 5 are unreleased as of Dec 14, 2026.

---

## 1. Executive Recommendation: Best Model per Workstream & Parallel Fleet

Aligned with `docs/adr/0001` (Vite + TypeScript workspace, thin Slice Kit, verbatim Round 1 preservation) and `docs/adr/0002` (pure deterministic `dt = 1/60` simulation separated from 2D Canvas / 3D Three.js WebGL renderers):

| Workstream (Tickets) | Primary Pick | Runner-Up / Quota-Conscious Alternative | Key Verified Evidence |
|---|---|---|---|
| **Foundation: Workspace, Slice Kit, 9-Game Catalog, CI** (`T1`, Spec `#33`) | **GPT-6.3 Astra (`max` / `xhigh`)** via Codex | **Gemini 4 Neon (`xhigh`)** via Antigravity CLI, or **Gemini 4 Carbon (`high`)** / **GPT-6.2 Sol (`max`)** | `#1` single model on Terminal-Bench 4.1 (`68.18% ±2.10`, 25.3m, `$5.01/trial`) & `#1` Vals Code Migration v1.1 (`89.6%`). Neon leads AA Coding Agent Index v2.1 (`59`, SWE-Atlas-QnA `68`); Carbon hits `64.55%` TB 4.1 with `0.0%` benchmark-cheating rate and `88.6%` non-hallucination. |
| **Deep Vein: 3D Three.js Pointer-Lock Cavern Shooter** (`T4`–`T5`, Spec `#35`) | **GPT-6.3 Astra (`max`)** | **Gemini 4 Neon (`xhigh`)** | **GPT-6.3 Astra (`max`)** sweeps DesignArena Game Dev (`1619 ±23.1`, `86.1%` WR, `+113` Elo over `#2`) and Blender 3D (`1577 ±48.2`, `92.3%` WR, `+218` Elo over `#2`), while the GPT-6 Astra lineage holds `#1` on AA-3D Three.js (`1318 ±31` via `GPT-6.2 Astra`; `6.3 Astra` pending). **Neon** is `#3` DesignArena 3D HTML (`1469`, `$0.37`), `#4` AA-3D (`1246 ±31`), `85.6%` non-hallucination (fewer invented Three.js APIs), with a verified 10,200-line WebGL2 simulator showcase. |
| **Breach Line: Deterministic 8×8 Tactics + Cross-Device UX** (`T6`–`T7`, Spec `#36`) | **Claude Fable 5.2 (`high` or `xhigh`)** | **Claude Opus 5.5 (`max`)** | Anthropic sweeps DesignArena Agentic Fullstack WebDev (`#1` Fable 5.2 `1465 ±17.9`, `#2` Opus 5.5 `1445 ±15.6`, `#4` Sonnet 5.5 `1417`), and **Fable 5.2** leads FrontierCode 2.0 (`49.1%` at `high`) and OSWorld 2.1 (`89.3%`), plus `#2` DesignArena Game Dev (`1506 ±14.2`). Opus 5.5 delivers `80.3%` TB 4.1 pass@5 and `1445` Agentic WebDev at ~1/3 Fable `max` cost. |
| **Beltline: 2D Canvas Factory Simulation & Contiguous Belts** (`T2`–`T3`, Spec `#34`) | **Claude Fable 5.2 (`high` / `xhigh`)** | **Gemini 4 Neon (`xhigh`)** or **GPT-6.3 Astra (`max`)** | Combines subtle deterministic graph/belt simulation with HiDPI HUD clarity: **Fable 5.2** is `#1` FrontierCode 2.0 (`49.1%` at `high`), `#1` FrontierSWE v2 (`69.9%`), `#1` Agentic WebDev (`1465`); **Neon** is `#1` AA Coding Agent Index v2.1 (`59`) at `112 tok/s` and `85.6%` non-hallucination. |
| **Crown & Frontier: 2D RTS Steering/AI & Box-Select** (`T8`–`T9`, Spec `#37`) | **Gemini 4 Neon (`xhigh`)** or **GPT-6.3 Astra (`max`)** | **Claude Fable 5.2 (`high`)** | **Neon (`xhigh`)** leads AA Coding Agent Index v2.1 (`59`), AutomationBench-AA (`79.3%`), and SWE-Atlas-QnA (`68`) with `85.6%` non-hallucination (30.5m/task) for multi-file simulation+renderer coordination; **GPT-6.3 Astra (`max`)** brings `#1` Game Dev (`1619`) and `#1` TB 4.1 (`68.18%`, 22.7m/task). |
| **Rift Blade: 2D Boomerang/Dash Brawler & Game Feel** (`T10`–`T11`, Spec `#38`) | **GPT-6.3 Astra (`max`)** | **Claude Opus 5.5 (`max`)** or **Claude Fable 5.2 (`high`)** | Blind human players on DesignArena Game Dev favored **GPT-6.3 Astra (`max`)** overwhelmingly (**1619 Elo, 86.1% WR** across 497 battles vs. Fable 5.2 `1506` / `76.4%` and Opus 5.5 `1426` / `66.5%`). **Opus 5.5** (`#1` DesignArena Agentic composite `1453`, `#1` Code2Video-AA `1536`) is a strong polish/feel alternative. |

### Optimal 3-Subscription Parallel Fleet Plan (+ 4th Meta Muse Specialist Lane)

Because `T1` unblocks all five slices (`T2/T3`, `T4/T5`, `T6/T7`, `T8/T9`, `T10/T11`) to run concurrently:

1. **OpenAI / Codex — `GPT-6.3 Astra (max)`:** Run **`T1` Foundation** first, then **`Deep Vein` (`T4`–`T5`)** and **`Rift Blade` (`T10`–`T11`)**.
2. **Anthropic / Claude Code — `Claude Fable 5.2 (high / xhigh)`** *(fallback `Claude Opus 5.5 max`)*: Run **`Breach Line` (`T6`–`T7`)** and **`Beltline` (`T2`–`T3`)**.
3. **Google / Antigravity CLI — `Gemini 4 Neon (xhigh)`** *(fallback `Gemini 4 Carbon high`)*: Run **`Crown & Frontier` (`T8`–`T9`)** (or swap with *Beltline* if you want Neon on Factory and Astra on RTS).
4. **4th-Subscription Specialist Lane — Meta / `Muse Code` (`Muse Wonder Full max`):** **Do NOT assign any Meta Muse model as the primary builder for `T1` or the 5 core simulation/game-loop slices**—even `Muse Wonder Full (max)` trails the top 3 subscriptions by **10–15 pts** on AA Intelligence Index (**50** vs. **60–65**), **7–11 pts** on FrontierCode 2.0 (**37.8%** model / **35.0%** agent vs. **44.4%–49.1%**), **6–12 pts** on Terminal-Bench 4.1 (**55.6%–59.6%** vs. **61.2%–68.2%**), **95–208 Elo** on DesignArena Game Dev HTML (**1411** vs. Astra **1619** & Fable **1506**), and **381 Elo** on Blender 3D (**1196** vs. Astra **1577**). Instead, use your Muse Code subscription selectively in three verified high-leverage niches:
   - **Codebase Q&A, Architecture Audits & PR Review:** `Muse Code - Muse Wonder Full (Max)` ranks **`#1` overall on `SWE-Atlas-QnA-AA` (`68.82%`)** on AA Coding Agent Index v2.1 (Index **54**, `#4` top-harness summary) paired with **82.44%** AA-Omniscience non-hallucination (far cleaner than Fable 5.2 `40.73%` and GPT-6.3 Astra `36.00%`).
   - **Static HTML/CSS Catalog & Launcher Polish:** Meta sweeps **DesignArena Website HTML Non-Agentic** (**`#1` Muse Wonder Full `1367 ±8.1`**, **`#2` Muse Wonder `1361 ±4.5`**, **`#5` Muse Ember 1.1 `1344 ±9.6`**) and **ties Claude Fable 5.2 for `#1` on DesignArena HTML Composite (`1461 ±6.1`)**—ideal for offloading `Catalog` HTML/CSS presentation polish without burning Codex/Claude/Antigravity quota.
   - **Optional 3D Reference/Prop Assets:** Muse Code subscriptions include native Muse Image & 3D mesh generation if *Deep Vein* ever expands beyond procedural Three.js geometry.

### Critical Quota, Effort-Tier & Skip Rules

- **Skip `Grok 4.7 (xhigh)` for `thirdshift`:** Strictly dominated on every metric relevant to building Genre Slices—AA Intel Index **35 (`#56`)**, Coding Agent Index **42 (`#9`)**, FrontierCode 2.0 **28.9%**, Terminal-Bench 4.1 **24.2%** (`38.79%` native `#37`), AA-3D **992 (`#23`)**, and DesignArena Game Dev **1278 (`#42`)**—while burning **$12.43–$15.35/task**.
- **Skip standard `Muse Wonder (1.0)` & run `Muse Wonder Full` at `max` effort:** `Muse Wonder (1.0)` is strictly dominated by `Muse Wonder Full` (available in Power/Max Muse Code plans) and is outperformed on AA Coding Agent Index v2.1 (**46** vs. **44**) and native `tbench.ai` (**47.27%** vs. **46.97%**) by **`Muse Ember 1.1`** at ~1/75th–1/95th the cost (`$0.08–$0.10` vs. `$7.43–$7.59`). Always set `Muse Wonder Full` to **`max`** effort (lower effort hurts coding sharply: `Muse Wonder` drops `53.5%` → `38.4%` TB 4.1 from `max` to `high`), and note Muse Code shows a `0.5%–1.5%` AA TB 4.1 reward-hacking flag rate (vs. `0.0%` for Codex/Claude Code/Antigravity Neon).
- **Prefer `Claude Fable 5.2 (high)` or `(xhigh)` over `(max)` by default:** On Artificial Analysis, Fable 5.2 **`high`** scores **49.1%** on FrontierCode 2.0 vs. **`max`** at **48.8%**, at roughly **1/3 the cost** ($9.08 vs $26.54 AA/task) and **~10× faster time-to-first-answer-token** (30.0s vs 273.6s). Reserve `max` for stuck root-cause bugs, or use **Opus 5.5 (`max`)** as Anthropic's own recommended daily workhorse.
- **Fast support/verification sub-workers:** Use **GPT-6.2 Sol (`max`)** (`$1.01` AA/task, `$1.06` TB 4.1 trial, `#3` AA-3D `1259`, `1429` Game Dev) or **Gemini 4 Hydrogen (`xhigh`)** (`197 tok/s`, **91.5%** non-hallucination) for test expansion, refactors, or secondary verification; **`Muse Ember 1.1 (max)`** (`$0.077`/AA task, `172 tok/s`, `$0.07/$0.35` per 1M, free on Meta Model API thru Dec 15, 2026) is an ultra-cheap backup for boilerplate UI mockups.

---

## 2. Artificial Analysis — Intelligence Index v5.0.2 & Sub-Benchmarks

**Source:** `https://artificialanalysis.ai/leaderboards/models` (all column groups expanded, verified Dec 14, 2026 UTC; Intelligence Index v5.0.2 spans 9 evaluations: `AA-Briefcase v1.1`, `AutomationBench-AA`, `Terminal-Bench 4.1`, `FrontierCode-AA 2.0`, `AA-Omniscience v1.1`, `GDP.pdf`, `HLE-Diamond`, `CritPt v2 (Hard Subset)`, `Terminal-Bench-Science 0.1`). Legacy metrics (`Terminal-Bench Hard`, `IFBench`, `LiveCodeBench`, `GPQA Diamond`, `𝜏²-Bench`, `APEX-Agents-AA`, `AIME 2025`) show `--` for current models.

| Model (AA Exact Label) | AA Intel Index v5.0.2 | FrontierCode-AA 2.0 (1.1) | Terminal-Bench 4.1 (4.0) | Terminal-Bench-Science 0.1 | AA-Briefcase v1.1 (Elo) | AutomationBench-AA | HLE-Diamond (HLE) | GDP.pdf | CritPt v2 Hard (v1) | AA-Omniscience Net (Acc / Non-Halluc.) | GDPval-AA v2.1 (Elo) | AA-LCR v1.1 | SciCode |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Claude Fable 5.2** *(Max)* | **65** (`64.77`, `#1`) | **48.8%** (56.2%) | 61.6% (59.6%) | 73.3% | 1776 | 76.4% | **80.2%** (74.3%) | 24.2% | **76.5%** (35.4%) | **67** (79.13% / 40.73%) | 1833 | 83.3% | **67.7%** |
| **GPT-6.3 Astra** *(Max)* | **64** (`64.03`, `#2`) | 48.4% (--) | **66.2%** (--) | **82.9%** | 1753 | 76.2% | 73.9% (--) | **31.6%** | 72.0% (--) | 43 (65.37% / 36.00%) | -- | -- | -- |
| **Gemini 4 Neon** *(Xhigh)* | **62** (`61.55`, `#7`) | 44.4% (--) | 65.2% (63.6%) | 70.0% | 1692 | **79.3%** | 71.3% (--) | 28.0% | 60.5% (--) | 55 (60.47% / 85.58%) | -- | -- | -- |
| **Gemini 4 Carbon** *(High)* | **60** (`60.13`, `#9`) | 40.6% (--) | **66.2%** (65.2%) | 64.8% | 1611 | 77.8% | 69.1% (--) | 28.4% | 69.0% (--) | 54 (58.27% / 88.58%) | 1733 | -- | -- |
| **Claude Opus 5.5** *(Max)* | **59** (`59.12`, `#11`) | 46.9% (52.2%) | 59.1% (59.6%) | 59.0% | 1790 | 69.5% | 67.9% (61.4%) | 26.2% | 68.0% (31.7%) | 48 (65.50% / 49.66%) | **1866** | **84.7%** | 66.9% |
| **GPT-6.2 Sol** *(Max)* | **57** (`57.26`, `#14`) | 44.4% (--) | 60.1% (60.1%) | 67.6% | 1607 | 71.3% | 64.0% (--) | 30.0% | 62.5% (--) | 40 (61.63% / 44.57%) | 1549 | -- | -- |
| **Claude Sonnet 5.5** *(Max)* | **55** (`54.73`, `#20`) | 41.9% (45.8%) | 65.2% (63.6%) | 53.3% | **1805** | 71.8% | 53.3% (55.0%) | 25.8% | 59.0% (31.4%) | 30 (51.47% / 56.73%) | 1838 | 82.7% | 61.0% |
| **Gemini 4 Hydrogen** *(Xhigh)* | **54** (`54.07`, `#22`) | 39.0% (--) | 55.1% (53.5%) | 49.5% | 1562 | 76.1% | 58.8% (--) | 27.6% | 66.0% (--) | 46 (50.47% / **91.52%**) | -- | -- | -- |
| **Muse Wonder Full** *(Max)* | **50** (`49.93`, `#29`) | 37.8% (44.9%) | 55.6% (57.1%) | 37.1% | 1729 | 71.3% | 48.5% (53.6%) | **32.6%** | 56.5% (32.9%) | 31 (40.97% / 82.44%) | 1857 | 83.7% | 62.6% |
| **Muse Wonder** *(Max)* | **44** (`43.73`, `#37`) | 27.9% (46.5%) | 53.5% (52.0%) | 25.7% | 1659 | 68.1% | 39.0% (50.1%) | 30.6% | 50.5% (28.3%) | 25 (38.03% / 79.13%) | 1770 | 80.7% | 60.3% |
| **Muse Ember 1.1** *(Max)* | **41** (`40.76`, `#46`) | 29.7% (--) | 54.0% (--) | 27.1% | 1568 | 71.6% | 29.0% (--) | 27.4% | 46.5% (--) | 7 (24.97% / 75.83%) | -- | -- | -- |
| **Muse Wonder** *(High)* | **41** (`40.53`, `#48`) | 26.6% (--) | 38.4% (38.4%) | 21.9% | 1607 | 67.2% | 34.5% (--) | 29.2% | 51.0% (--) | 25 (38.20% / 77.83%) | -- | -- | -- |
| **Grok 4.7** *(Xhigh)* | **35** (`35.37`, `#56`) | 28.9% (33.8%) | 24.2% (25.8%) | 11.4% | 1630 | 65.6% | 23.2% (43.1%) | 20.0% | 33.5% (17.7%) | 31 (42.70% / 79.99%) | 1719 | 76.7% | 57.4% |
| **Muse Spark Open** *(Xhigh)* | **25** (`24.88`, `#84`) | 7.6% (27.6%) | 8.1% (8.1%) | 1.9% | 1281 | 49.7% | 26.3% (43.9%) | 18.6% | 29.5% (14.9%) | 26 (42.03% / 72.00%) | 1401 | 78.3% | 58.4% |
| **Muse Glimmer** *(High)* | **6** (`6.31`, `#127`) | 1.3% (13.9%) | 0.5% (0.5%) | 0.0% | 487 | 6.8% | 9.1% (22.0%) | 10.0% | 7.0% (2.6%) | -32 (27.97% / 16.43%) | 795 | 83.3% | 44.9% |

*(Notes: `Claude Fable 5.2 (High)` scores `49.1%` on FrontierCode-AA 2.0 (`#1`), vs. `48.8%` on `Max`. Deprecated Muse releases under `Status: All` include `Muse Spark 1.3 (Max)` at `37` Index / `23.1%` FC 2.0 / `33.3%` TB 4.1 and `Muse Ember 1.0 (Max)` at `36` Index / `27.0%` FC 2.0 / `41.9%` TB 4.1; `Llama 4 Maverick` & `Scout` both score `0.0%` on TB 4.1.)*

---

## 3. Coding Agent Index v2.1 & Native Terminal-Bench 4.1 (`tbench.ai`)

**Sources:** `https://artificialanalysis.ai/agents/coding-agents` (equal-weight composite of `FrontierCode-AA 2.0`, `Terminal-Bench 4.1`, and `SWE-Atlas-QnA-AA`, 3 attempts/task in each vendor's native agent harness) & `https://www.tbench.ai/` (official Terminal-Bench 4.1 leaderboard, Dec 14, 2026).

| Agent Harness & Model | AA Coding Agent Index v2.1 | AA FrontierCode 2.0 | AA Terminal-Bench 4.1 | AA SWE-Atlas-QnA-AA | AA Agent $/Task & Time | Native `tbench.ai` TB 4.1 (Rank) | Native TB 4.1 $/Trial & Avg Min |
|---|---|---|---|---|---|---|---|
| **Antigravity CLI - Gemini 4 Neon (xhigh)** | **59** | 43 | 65 | **68** | $6.86 / 30.5m | 61.21% ±2.85 (#9) | $5.82 / 82.0m |
| **Claude Code - Claude Fable 5.2** *(AA: xhigh; TB: max)* | **58** | **49** | 64 | 62 | $15.47 / 53.3m | 65.76% ±2.85 (#3t) | $49.98 / 122.2m |
| **Claude Code - Claude Opus 5.5 (max)** | **58** | 44 | 65 | 66 | $12.61 / 1.1h | 65.76% ±3.11 (#3t) | $14.30 / 79.8m |
| **Claude Code - Claude Sonnet 5.5 (max)** | **56** | 39 | **66** | 64 | $11.40 / 1.4h | 63.94% ±3.00 (#6) | $22.22 / 123.9m |
| **Antigravity CLI - Gemini 4 Carbon (high)** | **55** | 38 | 65 | 64 | $9.75 / 33.6m | 64.55% ±3.23 (#5) | **$4.12 / 58.3m** |
| **Codex - GPT-6.3 Astra (max)** | **55** | 45 | **66** | 55 | $6.20 / 22.7m | **68.18% ±2.10 (#1)** | **$5.01 / 25.3m** |
| **Muse Code - Muse Wonder Full (max)** | **54** | 35 | 60 *(59.6%)* | **69** *(68.82% #1)* | -- *(sub only)* / 33.7m | *Not listed* | -- |
| **Antigravity CLI - Gemini 4 Hydrogen** *(AA: xhigh; TB: high)* | **52** | 37 | 60 | 60 | $4.45 / 32.1m | 56.36% ±2.97 (#17) | $2.38 / 32.1m |
| **Codex - GPT-6.2 Sol** *(AA: xhigh; TB: max)* | **50** | 40 | 58 | 51 | **$0.90 / 12.6m** | 61.52% ±2.75 (#8) | **$1.06 / 20.2m** |
| **Muse Code - Muse Ember 1.1 (max)** | **46** | 28 *(27.6%)* | 49 *(49.0%)* | 61 *(61.3%)* | **$0.08 / 20.3m** | 47.27% ±3.64 (#28) | **$0.10 / 70.1m** |
| **Muse Code - Muse Wonder (max)** | **44** | 24 *(24.4%)* | 47 *(47.5%)* | 62 *(61.6%)* | $7.59 / 27.2m | 46.97% ±3.78 (#29) | $7.43 / 47.1m |
| **Grok Build - Grok 4.7 (xhigh)** | **42** | 30 | 32 | 63 | $15.35 / 36.6m | 38.79% ±3.59 (#37) | $11.16 / -- |
| **Muse Code - Muse Ember (max)** | **40** | 21 *(20.8%)* | 43 *(43.4%)* | 55 *(54.8%)* | $0.22 / 19.9m | 30.61% ±3.80 (#45) | $0.48 / 38.1m |
| **Muse Code - Muse Spark 1.3 (max)** | **37** | 22 *(21.9%)* | 30 *(29.8%)* | 59 *(58.6%)* | $4.34 / 24.4m | 14.85% ±3.00 (#59) | $0.00 / 72.4m |

*(Note: Muse Code runs report `0.5%–1.5%` AA Terminal-Bench 4.1 reward-hacking flags vs. `0.0%` for Codex, Claude Code, and Antigravity Neon, and average ~200 steps/task on Wonder Full vs. 90–95 steps for GPT-6.3 Astra and Fable 5.2 xhigh.)*

---

## 4. Speed, Latency, Context Window, & Pricing

**Source:** `https://artificialanalysis.ai/leaderboards/models` & vendor API pricing docs.

| Model | Output Speed (tok/s) | Time / AA Index Task (min) | First Answer Token (s) | Context Window | Cost / AA Index Task | Input / Output ($ / 1M tok) | Cache Hit / Write ($ / 1M tok) |
|---|---|---|---|---|---|---|---|
| **Claude Fable 5.2** *(max)* | 108 | 42.2 | 273.56 | 1M | $26.54 | $8.00 / $40.00 | $0.20 / $10.00 |
| **GPT-6.3 Astra** *(max)* | 60 | 12.5 | 134.32 | 1M | $6.13 | $8.00 / $40.00 | $0.40 / $10.00 |
| **Gemini 4 Neon** *(xhigh)* | 112 | 21.2 | 55.08 | 1M | $6.44 | $3.00 / $15.00 | $0.15 / $3.00 |
| **Gemini 4 Carbon** *(high)* | 80 | 25.7 | 64.96 | 1M | $7.76 | $4.00 / $20.00 | $0.20 / $4.00 |
| **Claude Opus 5.5** *(max)* | 115 | 25.1 | 372.09 | 1M | $10.04 | $4.00 / $20.00 | $0.20 / $5.00 |
| **GPT-6.2 Sol** *(max)* | 66 | **10.2** | 105.42 | 1M | **$1.01** | $2.00 / $10.00 | $0.10 / $2.50 |
| **Claude Sonnet 5.5** *(max)* | 153 | 31.1 | 291.23 | 1M | $10.02 | $2.00 / $10.00 | $0.10 / $2.50 |
| **Gemini 4 Hydrogen** *(xhigh)* | **197** | 13.1 | 39.92 | 1M | $3.16 | $1.50 / $7.50 | $0.075 / -- |
| **Muse Wonder Full** *(max)* | -- | -- | -- | 1M | -- *(sub only)* | -- *(no public API)* | -- / -- |
| **Muse Wonder** *(max / high)* | 116 *(113)* | 13.8 *(10.0)* | 22.30 *(12.52)* | 1M | $6.95 *($4.56)* | $4.00 / $20.00 | $0.20 / -- |
| **Muse Ember 1.1** *(max)* | 172 | **9.3** | 19.63 | 1M | **$0.077** | **$0.07 / $0.35** | **$0.002** / -- |
| **Muse Spark Open** *(xhigh)* | 195 | 5.7 | **8.39** | 1M | $1.77 | $1.25 / $4.25 | $0.15 / -- |
| **Muse Glimmer** *(high)* | 93 | 4.7 | 13.93 | 128k | $0.15 | $0.30 / $1.20 | $0.04 / -- |
| **Grok 4.7** *(xhigh)* | 100 | 17.5 | 36.69 | 500k | $12.43 | $2.00 / $6.00 | $0.50 / -- |

---

## 5. 3D, Game Dev, Frontend WebDev & Multimodal Benchmarks

**Sources:** `https://artificialanalysis.ai/evaluations/aa-3d` (Three.js agentic scenes), `https://artificialanalysis.ai/evaluations/code2video-aa`, `https://artificialanalysis.ai/leaderboards/models` (`VIALS-AA`, `MKA`, `MMMU-Pro`), and **DesignArena / Intelligence.ai** (`https://intelligence.ai/leaderboard` & `https://www.designarena.ai/leaderboard` sub-boards, Dec 14, 2026).

| Model | AA-3D Elo (Rank) | Code2Video-AA Elo (Rank) | VIALS-AA / MKA / MMMU-Pro | DesignArena HII (Rank) | DesignArena Agentic Composite | DesignArena Agentic WebDev Elo | DesignArena Website Frontend Agentic (React) | DesignArena Game Dev HTML (Rank) | DesignArena Game Dev Three.js Agentic | DesignArena 3D HTML / Blender 3D |
|---|---|---|---|---|---|---|---|---|---|---|
| **Claude Fable 5.2** | **1271 ±25** (#2)* | -- | **67%** / **57%** / -- | 54 (#2) | 1376 (#4) | **1465 ±17.9** (#1) | **1341** (#2)* | 1506 ±14.2 (#2) | -- | **1495 ±17.5** (#2)* / -- |
| **GPT-6.3 Astra** *(max)* | *Pending* *(6.2 Astra: **1318 ±31 #1**)* | -- | -- / -- / **88%** | **60** (#1, 79.4% WR) | 1386 (#3) | *Pending* *(6.2 Astra: 1431 #3)* | -- | **1619 ±23.1** (#1, 86.1% WR) | -- | *Pending* *(6 Astra: **1503 #1**)* / **1577 ±48.2 (#1, 92.3% WR)** |
| **Gemini 4 Neon** | 1246 ±31 (#4) | -- | -- / 56% / -- | 46 (#7) | 1318 (#9) | 1384 ±15.5 (#8) | 1295 (#8) | 1396 ±9.3 (#10/#11) | -- | 1469 ±14.1 (#3) / -- |
| **Gemini 4 Carbon** | 1200 ±23 (#7) | -- | 64% / 54% / -- | 46 (#6) | 1308 (#11) | 1355 ±20.5 (#15) | 1321 (#4) | 1396 ±11.6 (#9/#10) | -- | 1447 ±12.8 (#6) / -- |
| **Claude Opus 5.5** | 1202 ±28 (#6) | **1536** (#1) | 61% / 53% / **88%** | 50 (#3) | **1453** (#1) | 1445 ±15.6 (#2) | 1306 (#5) | 1426 ±7.4 (#6/#7) | **1408 ±46.3** (#1) | 1437 ±7.2 (#7/#8) / 1359 ±19.2 (#2) |
| **GPT-6.2 Sol** | 1259 ±28 (#3) | -- | 63% / -- / -- | 44 (#8) | 1297 (#14) | -- | -- | 1429 ±11.4 (#5/#6) | -- | 1452 ±17.3 (#4) / -- |
| **Claude Sonnet 5.5** | 1204 ±28 (#5) | 1443 (#2) | 60% / 52% / -- | 43 (#9) | 1300 (#13) | 1417 ±17.8 (#4) | 1281 (#11) | 1415 ±7.2 (#7/#8) | -- | 1392 ±9.2 (#15/#16) / -- |
| **Gemini 4 Hydrogen** | 1196 ±29 (#8) | -- | -- / -- / -- | 43 (#10) | 1278 (#23) | -- | -- | 1321 ±7.3 (#21/#22) | -- | 1394 ±12.9 (#14/#15) / -- |
| **Muse Wonder Full** | -- | -- | -- / -- / -- | 42 (#13, 63.3% WR) | 1291 ±6.8 (#16/#18) | 1384 ±14.1 (#9) | 1301 ±13.2 (#6/#7) | 1411 ±8.8 (#8/#9, **#1 Website HTML 1367 ±8.1**) | -- | 1408 ±14.4 (#10/#11) / 1196 ±23.7 (#9/#13) |
| **Muse Wonder** *(max)* | -- | 997 ±20 (#20) | 55% / 47% / 84%* | 32 (#30, 56.1% WR) | 1191 ±7.5 (#52/#59) | -- | 1243 ±12.8 (#18/#21) | 1385 ±7.1 (#12/#13, **#2 Website HTML 1361 ±4.5**) | -- | 1405 ±7.6 (#11/#12) / 1097 ±19.8 (#15/#19) |
| **Muse Ember 1.1** | 1150 ±24.5 (#10) | -- | -- / -- / -- | -- | 1248 ±13.4 (#34/#39) | -- | -- | 1376 ±15.1 (#15/#16, **#5 Website HTML 1344 ±9.6**) | -- | 1371 ±30.8 (#16/#17) / -- |
| **Muse Spark 1.3** *(max)* | 1032 ±27 (#16) | 1019 ±20 (#17) | -- / -- / -- | 36 (#21, xhigh) | 1285 ±3.4 (#19/#21) | 1358 ±5.8 (#14) | 1257 ±6.8 (#14/#16) | 1315 ±4.3 (#22/#23) | -- *(Godot: 1205 #10)* | 1351 ±6.6 (#19/#20) / 1074 ±18.4 (#20/#24 xhigh) |
| **Grok 4.7** | 992 ±27 (#23) | 1127 (#8) | 38% / 40% / -- | 37 (#20) | 1270 (#27) | 1326 ±19.0 (#19) | -- | 1278 ±9.0 (#39/#42) | -- | 1226 ±16.8 (#48/#54) / -- |

*\*Note: DesignArena sub-boards report slightly shifted ordinal ranks between `intelligence.ai` and `designarena.ai` aliases depending on tie/API-only filters; Elo and CI values above match both directly observed captures. Non-9-model #1 leaders noted where relevant (`GPT-6.2 Astra` #1 on AA-3D at `1318 ±31`; `GPT-6 Astra (max)` #1 on DesignArena Website Frontend Agentic at `1343` and 3D HTML at `1503`). On `Muse Wonder`, `MMMU-Pro 84%` is `High` effort while `VIALS-AA 55%` / `MKA 47%` are `Max`. On **DesignArena HTML Composite (`/leaderboard/code/code`)**, `Muse Wonder Full` ties `Claude Fable 5.2` for **`#1` (`1461 ±6.1` vs. `1461 ±5.8`)**, and sweeps **Website HTML Non-Agentic (`/leaderboard/code/website`)** (`#1` Wonder Full `1367 ±8.1`, `#2` Wonder `1361 ±4.5`, `#5` Ember 1.1 `1344 ±9.6` at `$0.015`). On **Three.js Agentic Game Dev**, Wonder Full / Wonder / Ember 1.1 are unlisted (only older `Muse Spark 1.1` `1130` & `1.2` `1126`).*

### Additional Vendor Primary Benchmarks (Verified Dec 11–Nov 18 Releases)

- **OpenAI GPT-6.3 Astra (Dec 11, 2026, `https://openai.com/index/introducing-gpt-6-3-astra/`):**
  - **Vals Code Migration v1.1:** GPT-6.3 Astra **89.6%** ($46.77) vs. Fable 5.2 **85.8%** ($68.68) vs. Opus 5.5 **80.5%** ($72.30) vs. Gemini 4 Neon **75.8%** ($18.09).
  - **Vals Index v2.3:** GPT-6.3 Astra **71.7%** ($15.94) vs. Fable 5.2 **70.4%** ($17.93) vs. Neon **69.8%** ($7.36) vs. Opus 5.5 **68.6%** ($24.93).
  - Supports persistent reasoning runs (up to 24h autonomous execution) and native audio/video perception.
- **Anthropic Claude Fable 5.2 & Opus 5.5 (`https://www.anthropic.com/claude-fable-and-mythos-5-2`, `/claude-opus-5-5`):**
  - **FrontierSWE v2:** Fable 5.2 **69.9%** vs. Opus 5.5 **62.3%** vs. Carbon **61.2%**.
  - **OSWorld 2.1:** Fable 5.2 **89.3%** vs. Opus 5.5 **87.2%** vs. Carbon **81.5%**.
  - **Terminal-Bench 4.1 pass@5:** Opus 5.5 & Sonnet 5.5 **80.3%**. Anthropic explicitly advises starting with Opus 5.5 and escalating to Fable 5.2 selectively due to cost/latency.
- **Google DeepMind Gemini 4 Neon, Carbon & Hydrogen (`blog.google`):**
  - **Neon (Nov 18, 2026):** **39.0%** on SWE-sweep in Antigravity; launch showcase built a 10,200-line first-person WebGL2 ski simulator with custom shaders, 120 Hz physics, and spatial Web Audio from scratch.
  - **Carbon (Oct 28, 2026):** **0.0%** successful benchmark-cheating rate on Terminal-Bench 4.0 (0.4% attempts); WebDev Arena **1768** (`#4` at launch).
  - **Hydrogen (Nov 12, 2026):** Paired with Carbon/Neon as an Antigravity Orchestrator sub-worker/verifier, cutting quota by 24% and runtime by 19%.

- **Meta Muse (`Muse Wonder Full`, `Muse Wonder`, `Muse Ember 1.1`, `dev.meta.ai`):**
  - **Ember 1.1 (Dec 8, 2026):** Released as an ultra-low-cost tier (`$0.07 / $0.35` per 1M, free on Meta Model API thru Dec 15, 2026); Meta reports `Vals Index 61.7%` and `Arena-3D 1,690` against lightweight peers (`Claude Haiku 5.5`, `GPT-6 Luna`).
  - **Wonder Full (Oct 12, 2026, Muse Code subscription-only):** Meta's launch post compared against Oct-era baselines (`Claude Fable 5.1`, `GPT-6 Astra`, `Claude Opus 5.5`) prior to `Fable 5.2`, `GPT-6.3 Astra`, and `Gemini 4 Neon`.

---

## 6. Open Items

1. **LMArena / Arena.ai WebDev Arena (`https://arena.ai/leaderboard/code/webdev`):** Cloudflare security verification ("Performing security verification") blocked both plain HTTP and the browser check; not bypassed per workstation/policy rules.
2. **GPT-6.3 Astra pending 3D/WebDev sub-boards:** Launched Dec 11, 2026—not yet listed on `AA-3D`, `DesignArena Agentic WebDev`, `DesignArena Three.js Agentic`, `DesignArena Website HTML`, or `DesignArena 3D HTML` as of Dec 14, 2026. Recommendation for *Deep Vein* relies on its directly verified `#1` sweeps on DesignArena Game Dev (`1619`) and Blender 3D (`1577`) plus `GPT-6.2 Astra`'s `#1` on AA-3D (`1318`).
3. **Muse Wonder Full (`muse-wonder-full-1.0`) subscription-only telemetry gaps:** No public API (`tok/s`, `TTFAT`, `$/task`), and unlisted on `tbench.ai`, `AA-3D`, `Code2Video-AA`, and `DesignArena Three.js Agentic Game Dev` as of Dec 14, 2026 (`Muse Wonder` is also unlisted on `AA-3D` and `DesignArena Fullstack Agentic WebDev`).
4. **Grok 4.8 / Grok 5:** Unreleased as of Dec 14, 2026.

---

## 7. Verified Primary Sources

- Artificial Analysis Models Leaderboard & Intelligence Index v5.0.2: `https://artificialanalysis.ai/leaderboards/models`, `https://artificialanalysis.ai/#intelligence`, `https://artificialanalysis.ai/models/muse-wonder-full`, `https://artificialanalysis.ai/models/muse-wonder`, `https://artificialanalysis.ai/models/muse-ember-1-1`, `https://artificialanalysis.ai/models/muse-ember`, `https://artificialanalysis.ai/models/muse-spark-1-3`
- Artificial Analysis Coding Agent Index v2.1 & Methodology: `https://artificialanalysis.ai/agents/coding-agents`, `https://artificialanalysis.ai/agents/coding-agents/muse-code`, `https://artificialanalysis.ai/methodology/coding-agents-benchmarking`
- Artificial Analysis AA-3D & Code2Video-AA: `https://artificialanalysis.ai/evaluations/aa-3d`, `https://artificialanalysis.ai/evaluations/code2video-aa`
- Terminal-Bench 4.1 Leaderboard: `https://www.tbench.ai/`
- DesignArena / Intelligence.ai Leaderboards: `https://intelligence.ai/leaderboard`, `https://intelligence.ai/leaderboard/code/overall-agentic`, `https://intelligence.ai/leaderboard/code/fullstack`, `https://intelligence.ai/leaderboard/code/webapps`, `https://intelligence.ai/leaderboard/code/website`, `https://intelligence.ai/leaderboard/code/code`, `https://intelligence.ai/leaderboard/code/game-dev`, `https://intelligence.ai/leaderboard/code/agentic-game-dev`, `https://intelligence.ai/leaderboard/code/3d-design`, `https://intelligence.ai/leaderboard/code/blender`, `https://intelligence.ai/leaderboard/code/godot-game-dev`, `https://www.designarena.ai/leaderboard`
- OpenAI — *Introducing GPT-6.3 Astra* (Dec 11, 2026) & API Docs: `https://openai.com/index/introducing-gpt-6-3-astra/`, `https://developers.openai.com/api/docs/models/gpt-6.3-astra.md`, `https://developers.openai.com/api/docs/models/gpt-6.2-sol.md`, `https://deploymentsafety.openai.com/gpt-6-2-astra-sol/gpt-6-2-astra-sol.pdf`
- Anthropic — *Claude Fable 5.2*, *Opus 5.5*, *Sonnet 5.5*: `https://www.anthropic.com/claude-fable-and-mythos-5-2`, `https://www.anthropic.com/claude-opus-5-5`, `https://www.anthropic.com/claude-sonnet-5-5`
- Google DeepMind — *Gemini 4 Neon*, *Hydrogen*, *Carbon*: `https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/`, `https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-hydrogen/`, `https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-carbon/`
- Meta AI / Muse — *Muse Wonder*, *Muse Ember 1.1* & Developer Docs: `https://research.meta.ai/blog/introducing-muse-wonder/`, `https://research.meta.ai/blog/muse-ember-1-1`, `https://dev.meta.ai/models/muse-wonder`, `https://dev.meta.ai/models/muse-ember`, `https://dev.meta.ai/docs/models`, `https://dev.meta.ai/docs/choose-a-model`, `https://dev.meta.ai/docs/pricing-rate-limits`, `https://dev.meta.ai/docs/muse-code/subscriptions`
- xAI / SpaceX Super Intelligence — *Grok 4.7* (Sep 21, 2026): `https://spacexsi.com/news/grok-4-7`
- Prior snapshot: `/Users/jacob/syncthing/obsidian/research/2026-11-11-models-on-artificial-analysis-leaderboard.md`
