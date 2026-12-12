# Authenticated Browser Sources: URLs, DOM Mechanics & Quotas

For opening account tabs and checking logins, follow [Browser logins](../SKILL.md#browser-logins).

## 1. Gale via Free Library EZproxy (`u=philly_free`)

- **Auth state:** OCLC EZproxy (`*.freelibrary.idm.oclc.org`), active session via Free Library of Philadelphia. Idle sessions auto-logout (`ps/logout.do`) after ~25 minutes; revisiting `start.do?p=GPS&u=philly_free` auto-reauthenticates while the EZproxy session remains active. Note that `window.dataLayer` reports `loggedIn: "not logged in"` (referring only to optional personal Google/Microsoft sign-in) even while institutional `authentication: "authenticated"` is active.
- **DOM ergonomics & Citation-Only Stub Trap:** **Cleanest full-text reading of all browser sources when entitled.** Articles render as HTML in `.article-content` (`div.article-content.js-article-content`) / `main` (`0` canvases), with metadata and `Cite` tool. Read the article's own DOI from `.document-summary` (running a DOI regex on `.article-content` catches cited-reference DOIs first).
  - **Trap:** Citation-only stubs (e.g., `GALE|A110460275` from unsubscribed journals) **still render** `.article-content`, `.docData.document-wordcount`, and a visible `button.download-pdf` without a "Citation only" banner. Always verify true access programmatically:
    - `window.dataLayer.find(e => e.event === 'document-action')?.access === 'true'`
    - `document.querySelector('.document-body-text')?.innerText.trim().length > 0`
- **Power Search URL (18 databases under one session):**
  - `https://go-gale-com.freelibrary.idm.oclc.org/ps/start.do?p=GPS&u=philly_free`
  - **Select All (18) modal caveat:** `p=GPS` defaults to **6 of 18** databases checked (`AONE`, `EAIM`, `STND`, `PPRP`, `LitRC`, `GBIB`). Both `input[name="global-select-all"]` and `button.js-apply-selection` (**"Update Selections"**—generic `"Apply"` buttons elsewhere in the DOM do not apply the database modal) sit hidden inside the Databases modal, and **two** `button.js-select-collections` triggers exist (the first is hidden mobile). Open the visible trigger before applying:
    ```js
    Array.from(document.querySelectorAll('button.js-select-collections')).find(b => b.offsetParent !== null).click();
    ```
    Then check `input[name="global-select-all"]` and click `button.js-apply-selection`. Return to `start.do?p=GPS&u=philly_free` for a fresh search (`input[name="inputFieldValues[0]"]` is absent on `retrieve.do`).
- **Search & Retrieval URL Templates (Always Enforce Full-Text Limiter):**
  - Basic search (includes `"Documents with Full Text"` limiter `#AC_dynamicLimiterField`): `https://go-gale-com.freelibrary.idm.oclc.org/ps/basicSearch.do?inputFieldValues%5B0%5D=<url-encoded-query>&inputFieldNames%5B0%5D=OQE&searchType=BasicSearchForm&userGroupName=philly_free&prodId=<CODE>&method=doSearch&singleLimiterFieldValues%5BAC%5D=y&_singleLimiterFieldValues%5BAC%5D=on`
  - **Limiter caveat:** Omitting `singleLimiterFieldValues%5BAC%5D=y&_singleLimiterFieldValues%5BAC%5D=on` (rewritten to `lm=AC%7Ey` on `paginate.do`) disables the default UI full-text filter and surfaces unsubscribed citation-only stubs. On results pages, `#RE_dynamicLimiterField` (`singleLimiterFieldValues[RE]`) filters to peer-reviewed journals.
  - Direct document: `https://go-gale-com.freelibrary.idm.oclc.org/ps/retrieve.do?tabID=Journals&docId=GALE%7C<id>&prodId=AONE&userGroupName=philly_free&inPS=true`

### Verified Gale `prodId` Codes (`u=philly_free`)

| `prodId` | Collection | Best For |
|---|---|---|
| `AONE` | Gale Academic OneFile | 20,000+ peer-reviewed journals (psychology, medicine, social science, humanities) |
| `EAIM` | Academic OneFile Select | Curated core scholarly journals |
| `ITOF` | General OneFile | 8,800+ magazines, journals, and reference sources |
| `PPRP` | Gale OneFile: Religion and Philosophy | Theology, religious studies, ethics, philosophy periodicals |
| `STND` | Gale OneFile: News | 2,300+ full-text newspapers |
| `GVRL` | Gale eBooks (formerly GVRL) | 1,300+ searchable nonfiction reference books and encyclopedias |
| `OVIC` | Gale In Context: Opposing Viewpoints | Social issues, pro/con essays, topic overviews |
| `BIC` | Gale In Context: Biography | Biographical reference |
| `UHIC` | Gale In Context: U.S. History | U.S. history primary sources & overviews |
| `WHIC` | Gale In Context: World History | World history primary sources & overviews |
| `SUIC` | Gale In Context: High School | General topic overviews |
| `LitRC` | Literature Resource Center | Literary criticism, author bios, work overviews |
| `LCO` | Literature Criticism Online | Full-text scholarly literary criticism essays |
| `DLBC` | Dictionary of Literary Biography | Author career & bibliography profiles |
| `LITF` | LitFinder | 150,000+ poems, short stories, essays, speeches |
| `SATA` | Something About the Author | Youth/young-adult author profiles |
| `GBIB` | Gale Business: Insights | Company, industry, and market research |
| `GDSC` | Gale Primary Sources (Archives Unbound) | Digitized archival/manuscript collections |

---

## 2. JSTOR JPASS (`https://www.jstor.org/`)

- **Plan & Quota:** Personal JPASS subscription (`/account/access-plan`). **Unlimited online reading**, capped at **20 PDF downloads per month**.
- **Read-only rule:** Read articles directly in-browser via `.textLayer` extraction. Reserve `Download` (`<mfe-download-pharos-button data-qa="download-pdf">`) strictly for explicit user requests.
- **Coverage:** Archive journals (~70% coverage; moving-wall recent issues and non-participating publishers excluded) and Open Access book chapters (~3% coverage). **Paid JSTOR Books / Book Chapters are excluded.**
- **Fast Discovery Rules (Prevent False Gaps):**
  - **`10.2307/<id>` DOI shortcut:** Any `10.2307/<id>` DOI maps directly to `https://www.jstor.org/stable/<id>` (skip search and check JPASS access directly).
  - **Quoted exact-title search first:** Always include `&acc=on` and run a **quoted exact-title** search first (`https://www.jstor.org/action/doBasicSearch?Query=%22<url-encoded-exact-title>%22&acc=on&so=rel`) before trying author+keyword queries, which often bury the target paper underneath dozens of citing articles.
  - Advanced search: `https://www.jstor.org/action/showAdvancedSearch`
- **DOM Architecture (Microfrontend Pharos Components vs. Light DOM Viewer):**
  - **Search results (`doBasicSearch`):** JSTOR uses microfrontend-scoped Pharos Web Components (`[data-pharos-component="PharosLink"]`, e.g., `<search-results-vue-pharos-link>`); bare `document.querySelectorAll('pharos-link')` returns `0`. Extract `/stable/<id>` links from `[data-pharos-component="PharosLink"][href*="/stable/"]` (or traverse `el.shadowRoot` recursively to reach inner `<a>` elements).
  - **Accessible article pages (`/stable/<id>?seq=1`):** `.textLayer` elements render in **Light DOM** (**2 pages per load**—e.g., `?seq=1` loads pp. 1–2, `?seq=3` loads pp. 3–4). Step `?seq=` by 2 (`?seq=1`, `?seq=3`, `?seq=5`, …) or check `.thumbnail` page count to jump straight to Methods/Tables/Discussion without wasting turns. Older scanned `.textLayer` OCR can contain minor character transpositions in dense tables.
  - **Access verification caveat:** On `/stable/<id>`, `window.dataLayer` may report `contentAccess.accessType: "register and read"` even when JPASS is active. Verify real access via `document.querySelectorAll('.textLayer').length > 0` and absence of `.turnaway-preview-alert` / `.turnaway-preview` (`"This item is not available in JPASS..."`).

---

## 3. OverDrive — Free Library of Philadelphia (`https://freelibrary.overdrive.com/`)

- **Auth-check gotcha:** A hidden `Sign in` link stays in the DOM (`0×0`) even when logged in; verify login by checking visibility (visible `My account`, `Loans`, `Holds`, `Sign out`).
- **Account Limits:** **6 concurrent loans** (14-day default period) and **6 concurrent holds**; renewals open 3 days before expiration.
- **Quota-safe workflow:**
  1. Search via `https://freelibrary.overdrive.com/search?query=<terms>` (book pages live at `/media/<id>`).
  2. Click **"Read a sample"** (`button.ContextMenu-itemButton[aria-label^="Read a sample"]` / `samples.overdrive.com`) first—uses **zero** loan slots and verifies table of contents and relevance.
  3. Confirm with the user before clicking **Borrow** or **Place a hold**, and offer to return finished loans promptly to free slots.
- **DOM Reading Mechanics:**
  - Clicking **"Read a sample"** opens **`div[role="dialog"].sample-modal.reveal-modal.large.open`** containing **`iframe#sample-dynamic-iframe`** (`src="https://samples.overdrive.com/?crid=..."`). Navigate directly to that `src`, which redirects to `sample-*.read.overdrive.com` and renders **clean, directly readable XHTML inside same-origin `<iframe>` elements** (`0` canvases). Read prose via `iframe.contentDocument.body.innerText`, with full TOC and chapter controls.

---

## 4. Amazon Kindle Cloud Reader (`https://read.amazon.com/kindle-library`)

- **Library navigation:** Search the library via `"Search your Kindle"`, or open a known ASIN directly (`id="library-item-option-<ASIN>"` → `https://read.amazon.com/?asin=<ASIN>`). Occasional titles return an unsupported-in-Cloud-Reader dialog.
- **DOM Reading Mechanics:**
  - Book pages render as rasterized `blob:` images (`<img src="blob:https://read.amazon.com/...">`, `0` prose text in DOM).
  - **In-book Search is DOM-readable:** Click the toolbar `Search` button and query keywords; results render inside `ion-list.search-results[role="listbox"]` as `<li class="search-item" role="button">` elements containing `p.search-item-label` (page/location) and `p.search-item-context` (~70–85 chars *preceding* the matched term).
  - Use In-book Search snippets first; jump to a hit or TOC entry and use a screenshot only when full-page verbatim prose is needed.
- **Side-effect caution:** Opening a book or turning pages updates Amazon's "Recent" sort order and last-read location sync. Prefer Search snippets and avoid altering reading position in books the user is actively reading without noting it.

---

## 5. Internet Archive (`https://archive.org/`)

- **Use case:** Logged-in controlled digital lending (1-hour and 14-day borrows) and **unborrowed inside-book full-text search** to verify exact quotations and page numbers when OverDrive has a waitlist or lacks a psychology, philosophy, or theology monograph. Verify login state via the header profile control or `logged-in-user` cookie (do not rely on `ia-topnav`).
- **Unborrowed Inside-Book Search Shortcut (Works Even on `Borrow Unavailable` Books):**
  - Navigate directly to `https://archive.org/details/<id>/mode/2up?q=<url-encoded-term>` (e.g., `/details/realpresences00stei/mode/2up?q=music`). BookReader immediately executes inside-book search **without borrowing**, returning multi-sentence verbatim passages with exact page numbers.
  - **Shadow DOM extraction path:** BookReader inside-book search lives inside nested open Shadow DOMs (light DOM `input.BRsearchInput` does not exist, and `#text-input` / `#search-button` hit the global topnav search). Traverse open shadow roots along:
    `ia-book-theater >> ia-bookreader >> iaux-item-navigator >> ia-menu-slider >> ia-book-search-results >> button.result-item`

---

## 6. New York Times + FLP NYT Anywhere (`https://www.nytimes.com/`)

- **Use case:** Free NYTimes.com account paired with Free Library's **NYT Anywhere** (`https://libwww.freelibrary.org/elecres/NYTimesRemote.cfm`, or `scripts/open-research-logins.sh --nyt-pass`), which redirects to FLP's `validate_form.cfm?resource=1072` library card/PIN form before issuing an unlimited **72-hour full-archive pass** (excludes Crossword).
- **Expired-pass trap:** NYTimes marks select homepage news stories `"This story is free to read."` even when the 72-hour pass has expired. Verify active pass access on a subscriber-only article (such as an Opinion piece) and check for `#gateway-content` or a subscribe CTA.

---

## 7. PressReader (`https://libwww.freelibrary.org/elecres/pressreader.cfm`) & Kanopy (`https://www.kanopy.com/`)

- **Use case:** Linked to Free Library of Philadelphia for digital newspapers/magazines (including *Philadelphia Inquirer*, *The Economist*, and *New York Times* via PressReader) and documentary/academic video streams (`https://www.kanopy.com/en/freelibrary/`).
- **PressReader launch rule:** Always launch PressReader via `https://libwww.freelibrary.org/elecres/pressreader.cfm` (auto-authenticates through FLP EZproxy to `https://www-pressreader-com.freelibrary.idm.oclc.org/catalog` with the active FLP HotSpot banner). Opening bare `https://www.pressreader.com/` under a personal login hits `Subscribe` / `Start free trial` paywalls.

---

## 8. Carnegie Library of Pittsburgh (`acla.overdrive.com`, `clp-ezp`, & Hoopla)

- **OverDrive (`https://acla.overdrive.com/`):** Pennsylvania resident eCard via Allegheny County Library Association (`acla` subdomain, sharing the Carnegie Library of Pittsburgh catalog) expands concurrent OverDrive loan/hold capacity alongside FLP. Same hidden `Sign in` DOM quirk applies—verify via visible `My account`, `Loans`, `Holds`, `Sign out`.
- **Hoopla Digital (`https://www.hoopladigital.com/my/hoopla`):** Actively linked to **Carnegie Library of Pittsburgh (PA)** (5 borrows/month cap—confirm with the user before borrowing).
- **CLP Remote Databases (`https://www.carnegielibrary.org/research/database-search/` via `clp-ezp.carnegielibrary.org`):**
  - Requires signing in once via the CLP EZproxy anchor in `scripts/open-research-logins.sh` (`login.clp-ezp.carnegielibrary.org` card number + PIN).
  - **`ERR_BLOCKED_BY_CLIENT` workaround:** CLP's catalog links for *Business Source Elite*, *JSTOR*, and *Consumer Reports* use `http://clp-ezp.carnegielibrary.org/login?url=http://...`, which EZproxy rewrites to dot-separated proxy hostnames (`https://search.ebscohost.com.clp-ezp.carnegielibrary.org/...`) that Chrome blocks (`net::ERR_BLOCKED_BY_CLIENT`). Once authenticated via the CLP EZproxy anchor, open the **hyphenated HTTPS proxy URLs** directly:
    - **EBSCO *Business Source Elite*:** `https://search-ebscohost-com.clp-ezp.carnegielibrary.org/login.aspx?authtype=ip,cpid&custid=s4663075&profile=ehost&defaultdb=bsh`
    - **CLP Remote JSTOR:** `https://www-jstor-org.clp-ezp.carnegielibrary.org/`
    - **EBSCO *Consumer Reports*:** `https://search-ebscohost-com.clp-ezp.carnegielibrary.org/login.aspx?authtype=ip,cpid&custid=s4663075&profile=crcro`
    - **Wall Street Journal Digital Microfilm:** `https://clp-ezp.carnegielibrary.org/login?url=https://search.proquest.com/pdnwallstreetjournal` (already `https://`, works directly)
  - **Remote for CLP cardholders:** **Remote JSTOR**, **Wall Street Journal Digital Microfilm** (ProQuest `pdnwallstreetjournal`, Jan 2008+, 3-month embargo), **EBSCO *Business Source Elite*** (includes *Harvard Business Review*), **EBSCO *Consumer Reports*** & **Morningstar** backups, **ProQuest Historical Black Newspapers**, **Gale Archives of Sexuality & Gender (Parts I–II)**, **Slavery and Anti-Slavery (Parts I–IV)**, **ACLU Papers (Parts I–II)**, **S&P NetAdvantage**, **Oxford Art Online**, and **Avery Index to Architectural Periodicals**.

---

## 9. Fairfax County Public Library (FCPL)

- **Auth & Session Carryover (`https://fairfax.museknowledge.com/fcpl?qurl=...`):**
  - Uses MuseKnowledge proxy (not EZproxy). Login form `form#logonForm` requires barcode (`userName`) and PIN (`userPassword`) from `$FAIRFAX_LIBRARY_CARD_NUMBER` / `$FAIRFAX_LIBRARY_CARD_PIN`. Live A–Z database list (76 DBs): `https://research.fairfaxcounty.gov/az/databases` (`www.fairfaxcounty.gov/library/research-center` returns `404`).
  - Authenticating once via the FCPL anchor (`https://fairfax.museknowledge.com/fcpl?qurl=https://research.ebsco.com/c/3vvdkk?db=a9h`) establishes a session (`https://<session-token>-y-https-<host>.fairfax.museknowledge.com/...`) that auto-authenticates other EBSCO profiles (`c/tcz5yj?db=cmh`) and ProQuest U.S. Major Dailies (`accountid=34227`) with no second login. Verified full-text access on the non-resident card.
- **EBSCO New UI (`research.ebsco.com/c/3vvdkk`):**
  - **Multi-database URL search:** All 20 FCPL EBSCO databases under `c/3vvdkk` accept comma-separated `db=` params directly in the URL (e.g., `db=a9h,f6h,bsu`), bypassing the Shadow DOM database picker (`button[data-auto="selected-databases-button"]` → `[role="dialog"]` → shadow-DOM `input[data-auto="control-input"]`).
  - **Core `db=` codes:** `a9h` (Academic Search Complete), `bsu` (Business Source Ultimate), `f6h` (MasterFILE Complete), `bwh` (Regional Business News), `cmh` (Consumer Health Complete; also standalone portal `https://fairfax.museknowledge.com/fcpl?qurl=https://research.ebsco.com/c/tcz5yj?db=cmh` with `FT:Y` default), `nlebk` (eBook Collection), `cbi` (Current Biography Illustrated), `ser` (Serials Directory), `mdd` (Merriam-Webster's Medical Desk Dictionary); plus DIY/Wilson/Reference eBooks (`s9h`, `h4h`, `ccx`/`fcx`/`gnx`/`plx`/`mjx`/`shx`, `e872sww`/`e702sww`/`e873sww`). Classic EBSCO Consumer Reports: `https://fairfax.museknowledge.com/fcpl?qurl=https://search.ebscohost.com/login.aspx?authtype=ip&custid=s4132146&groupid=main&site=crcro`. Unauthenticated holdings lookup via EBSCO Publication Finder: `https://publications.ebsco.com/?custId=s4132146&groupId=main&profileId=pfui`.
  - **Search template & stub trap:** `/c/3vvdkk/search/results?q=<url-encoded-query>&db=a9h%2Cf6h%2Cbsu&limiters=FT%3AY%2CRV%3AY&searchMode=all&searchSegment=all-results&p=1` (`FT:Y` = Full Text, `RV:Y` = Peer Reviewed). Without `limiters=FT:Y`, embargoed articles appear as citation+abstract stubs (empty `[data-auto="call-to-action-id"]`, no `section[class*="full-text-container"]`, no Full Text Finder link); verify `a[data-auto="single-action-button"]` or `button[data-auto="dropdown-button"]` on result cards.
  - **DOM reading mechanics:** Search cards `article[data-auto="search-result-item"]`, title links `a[data-auto="result-item-title__link"]` → `/c/3vvdkk/search/details/<recordId>`, metadata `dd[data-auto="result-item-metadata-content--contributors|published|database"]`. On detail pages: title `h1[data-auto="hero-card-title"]`, metadata (Authors, Source, Abstract, ISSN, DOI, Accession Number) in `[data-auto="record-html-metadata"]`, tools in `[data-auto="tools-menu"]`. **HTML full text** is rendered inline on the detail page inside `section[class*="full-text-container"] article` (and at `/c/3vvdkk/viewer/html/<recordId>` in `article#htmlContent`). **PDF full text** embeds `<iframe title="PDF full text" src="/c/<profile>/viewer/pdf/<recordId>/minimal">` on detail pages or opens `/c/3vvdkk/viewer/pdf/<recordId>` via PDF.js (`#pdfContainer` → `div.page[data-page-number]` with `<canvas>` + `.textLayer`); **lazy-rendering quirk:** only visible/adjacent pages populate `.textLayer` until scrolled into view.
- **ProQuest U.S. Major Dailies (`accountid=34227`):**
  - Launch URL: `https://fairfax.museknowledge.com/fcpl?qurl=https://search.proquest.com/usmajordailies?accountid=34227` (auto-authenticates and redirects off-proxy to canonical `https://www.proquest.com/usmajordailies/index?accountid=34227...`).
  - Coverage (23 titles): **WSJ** Eastern `1984–present` & Online `2010–present` (**same-day full text verified, no 3-month embargo** — prefer over CLP WSJ microfilm for recent articles), **NYT** `1980–present` (+ Online `1996+`, Book Review, Magazine, *The Daily*), **Washington Post** `1987–present`, **LA Times** `1985–present`, **Chicago Tribune** `1985–present`. Under `Change Databases` (`accountid=34227`): *Christian Science Monitor* (`1988+`), *ProQuest Historical Newspapers* (NYT w/ Index, WaPo, Norfolk Journal & Guide), and *ProQuest Recent Newspapers* (NYT & WaPo `2008+`).
  - Paper shortcuts: `/wallstreetjournal?accountid=34227`, `/nytimes?accountid=34227`, `/washingtonpost?accountid=34227`, `/latimes?accountid=34227`, `/chicagotribune?accountid=34227`.
  - DOM reading mechanics: Results in `li.resultItem`; full text at `/<db>/docview/<docId>/fulltext/<searchId>/1?accountid=34227` renders cleanly in `h1#documentTitle.documentTitle`, `div#readableContent`, and `div#fullTextZone`. Dismiss first-visit Clarivate cookie banner and Quick Search walkthrough modal (`button[aria-label="Close this walkthrough"]`) if blocking clicks.
- **Other FCPL databases & OverDrive (`https://fairfax.overdrive.com/`):**
  - Other MuseKnowledge databases: Morningstar (`research.morningstar.com/ic/ip-sign-in`), Value Line, Mergent Intellect, OED, Magzter, LinkedIn Learning.
  - OverDrive (`https://fairfax.overdrive.com/`): Separate barcode/PIN login (`input#username` + `input#password`; does not inherit MuseKnowledge). **10 concurrent loans**, unlimited eMagazines, 3-day hold pickup window; same hidden `Sign in` DOM quirk and `"Read a sample"` workflow as FLP/ACLA.
- **Confirmed cross-library gaps (FLP + CLP + FCPL):** APA PsycINFO, APA PsycArticles, Psychology & Behavioral Sciences Collection, SocINDEX, ATLA Religion, MEDLINE, CINAHL, Cochrane Library, Oxford/Credo Reference, Weiss Ratings, and standalone *The Economist* (outside FLP PressReader).

---

## 10. APA PsycNet (`https://psycnet.apa.org/`)

- **Use case:** Public abstract reading (`https://psycnet.apa.org/doi/<DOI>` → `/doiLanding?doi=...`) across *APA PsycArticles* and *APA PsycBooks* without logging in. Read the abstract from `div.abstract` inside `div.col-sm-8.col-md-9` (`div.row.abstract` does not exist).
- **Hard guardrail:** Always check Gale `AONE`, FCPL EBSCO `Academic Search Complete`, JSTOR JPASS, Europe PMC, OpenAlex, and Unpaywall for free full text first. Never purchase pay-per-article full text or Day Passes without explicit user approval (note: a 24-hour PsycInfo Day Pass covers indexing, abstracts, and cited references only—not full-text downloads).
