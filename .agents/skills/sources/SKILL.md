---
name: sources
description: Catalogue of authenticated library and reader accounts, open scholarly APIs, Pennsylvania statutes and regulations, and Catholic canon law. Use to find primary sources or check access, quotas, and retrieval rules.
---

# Sources

## Handoffs

- Tell each delegated agent to load `sources` in its handoff instructions.
- An agent that cannot ask the user must never spend quota or take actions with side effects, including borrowing, placing holds, downloading a JSTOR PDF, or taking a Morningstar seat. Record an **Open item** in the **Research file** with the retrieval action and source identifier, such as the DOI, ISBN, or stable URL.
- In Antigravity (`agy`), the `self` and `research` subagents have shell, network, and access to API keys in the environment. Browser access belongs to the main agent and requires `/browser` in the user's prompt. Return browser-only retrieval to the main agent as **Open items**.

## Provenance

Use the applicable label for retrieved sources: `[Gale-full-text]`, `[EBSCO-full-text]`, `[ProQuest-full-text]`, `[JSTOR-full-text]`, `[OverDrive-full-text]`, `[Kindle-primary]`, `[Archive-search-verified]`, `[Hoopla-full-text]`, `[NYT-full-text]`, `[FLP-database-full-text]` (O'Reilly, Flipster, PressReader, NewsBank, OED, Value Line, Salem Press, AVOD), `[CourtListener-full-text]`, or `[Canon-primary]`. Record the exact working identifier or URL, such as the Gale `docId`, EBSCO record ID, ProQuest `docview` ID, JSTOR stable ID, ASIN, Internet Archive item ID, or verified open-access URL.

## Browser logins

Use [`scripts/open-research-logins.sh`](scripts/open-research-logins.sh) to open all active auth anchors in the default browser (pass `--essential` for the 8 core anchors, `--nyt-pass` for NYT 72-hour renewal, `--check-env` to check API and library card env vars, or `--dry-run` to list URLs). In Antigravity, the main agent opens or refreshes tabs in `/browser`’s persistent Chrome profile when the user requests `/browser`, as described in [Handoffs](#handoffs).

## Source catalogue and account guardrails

| Source | Best Use | Hard Operational Rules | Reference |
|---|---|---|---|
| **Gale Power Search (`u=philly_free`)** | First browser stop: peer-reviewed journals (`AONE`), religion/philosophy (`PPRP`), reference books (`GVRL`), news (`STND`). | Unlimited reads. Expand to all 18 databases, enforce the full-text limiter, and verify real body text (`dataLayer` + `.document-body-text`) to avoid citation-only stubs. | [browser-sources.md](references/browser-sources.md) |
| **FCPL EBSCO & ProQuest (`fairfax.museknowledge.com`)** | Scholarly full text (`Academic Search Complete` `a9h`, `Business Source Ultimate` `bsu`, `MasterFILE Complete` `f6h`, `Consumer Health Complete` `cmh`) and same-day news (`ProQuest U.S. Major Dailies`: WSJ with no embargo, NYT, WaPo, LA Times, Chicago Tribune). | Sign in once via MuseKnowledge anchor (`userName` + `userPassword`; session auto-carries to EBSCO and ProQuest). Enforce `limiters=FT:Y` on EBSCO searches to avoid embargoed citation-only stubs; pass comma-separated `db=` to search multiple databases at once. | [FCPL EBSCO, ProQuest & OverDrive](references/browser-sources.md#9-fairfax-county-public-library-fcpl) |
| **JSTOR JPASS (`jstor.org`)** | Humanities, history, philosophy, sociology, and psychology archive journals. | Unlimited in-browser reads; reserve monthly PDF downloads (20/mo) for explicit user requests. Search `&acc=on` by quoted exact title first (or convert `10.2307/<id>` DOIs directly). Paid JSTOR books excluded. | [JPASS quota and browsing](references/browser-sources.md#2-jstor-jpass-httpswwwjstororg) |
| **Internet Archive (`archive.org`)** | Verifying exact monograph/textbook quotes and page numbers when OverDrive lacks a title or has a waitlist. | Run unborrowed `?q=` inside-book search first (works even on `Borrow Unavailable` items); confirm before borrowing. | [browser-sources.md](references/browser-sources.md) |
| **OverDrive (`freelibrary.overdrive.com`, `acla.overdrive.com`, & `fairfax.overdrive.com`)** | Full nonfiction/academic eBooks and 4,000+ magazines across FLP, Carnegie Library of Pittsburgh (ACLA), and FCPL. | Preview via **"Read a sample"** first (uses zero loan slots). Confirm with the user before borrowing or placing holds. | [OverDrive account limits](references/browser-sources.md#3-overdrive--free-library-of-philadelphia-httpsfreelibraryoverdrivecom) |
| **Kindle (`read.amazon.com`)** | Quoting/checking books already in the user's library. | Start with in-book Search snippets; screenshot pages only when full prose is needed. Avoid shifting active reading position needlessly. | [browser-sources.md](references/browser-sources.md) |
| **Hoopla (`hoopladigital.com/my/hoopla`)** | Linked to **Carnegie Library of Pittsburgh (PA)** for eBooks/audiobooks absent at OverDrive. | Monthly borrow cap (5/mo). Confirm with the user before borrowing. | [browser-sources.md](references/browser-sources.md) |
| **FLP & CLP Remote Databases** | Auto-authenticated FLP EZproxy suite (O'Reilly, Flipster/*Consumer Reports*, PressReader, NewsBank, OED, Value Line, Salem Press, AVOD), FLP NYT Anywhere 72-hour passes, and CLP EZproxy (`clp-ezp`: Remote JSTOR, WSJ microfilm, EBSCO *Business Source Elite*/*HBR*). | **Morningstar is capped at 2 seats library-wide** — click **END SESSION** immediately when done. Skip FLP's onsite-only JSTOR remotely (use personal JPASS or CLP Remote JSTOR). | [FLP databases](references/flp-databases.md), including [Morningstar’s seat limit](references/flp-databases.md#5-consumer--finance) |
| **APA PsycNet (`psycnet.apa.org`)** | Public DOI abstract lookup (`psycnet.apa.org/doi/<DOI>`) across *PsycArticles* / *PsycBooks*. | No login needed for abstracts. Check Gale `AONE`, FCPL EBSCO `Academic Search Complete`, JSTOR JPASS, Europe PMC, OpenAlex, and Unpaywall for free full text first; never purchase articles or Day Passes without explicit approval. | [browser-sources.md](references/browser-sources.md) |
| **Open APIs and primary sources** | Open scholarly full text and metadata, Pennsylvania statutes and regulations, and Catholic canon law. | Prefer scriptable APIs when equivalent. Note `Cochrane Library` and `PhilPapers` block plain HTTP and require `/browser`. Check endpoint quotas before requests. | [open-apis-and-sources.md](references/open-apis-and-sources.md) |

Before reporting a paywalled source as unavailable (`[gap-confirmed]`), search in order:

1. Direct `10.2307/*` lookup or quoted exact-title search in JSTOR with `&acc=on` (and CLP Remote JSTOR if authenticated).
2. All 18 Gale Power Search databases with the full-text limiter enforced, plus FCPL EBSCO (`db=a9h,f6h,bsu` with `limiters=FT:Y`) and ProQuest U.S. Major Dailies for major newspapers.
3. For books, Internet Archive `?q=` inside-book search, then OverDrive (FLP, ACLA, and FCPL), Hoopla, and Kindle.
