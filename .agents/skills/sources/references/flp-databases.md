# Free Library of Philadelphia Remote Databases (`libwww.freelibrary.org/databases/`)

All `libwww.freelibrary.org/elecres/*.cfm` endpoints sit behind Cloudflare (`HTTP 403` to Python `urllib`) and must be opened in `/browser`. Authenticating once via the Gale GPS anchor in [`scripts/open-research-logins.sh`](../scripts/open-research-logins.sh) establishes the active FLP EZproxy session (`*.freelibrary.idm.oclc.org`) shared by the auto-authenticated resources below.

## 1. Psychology, Family Studies & Sociology
*Known gaps: No PsycINFO, APA PsycArticles, SocINDEX, MEDLINE/EBSCO, CINAHL, Cochrane Library, or ProQuest Psychology (supplement Gale with FCPL EBSCO *Academic Search Complete* and [open-apis-and-sources.md](open-apis-and-sources.md)).*

- **Gale Academic OneFile** (`/elecres/academiconefile.cfm` → `p=AONE`): 20,000+ peer-reviewed journals; primary FLP database for clinical, psychiatric, medical, and social-science literature.
- **Gale General OneFile** (`/elecres/infotrac.cfm` → `p=ITOF`): 8,800+ full-text magazines, journals, and reference sources.
- **Gale In Context: Opposing Viewpoints** (`/elecres/opposing.cfm` → `p=OVIC`): Social issues and policy debates.
- **Gale eBooks** (`/elecres/gvrl.cfm` → `p=GVRL`): 1,300+ searchable nonfiction reference titles and encyclopedias.
- **Salem Press Reference** (`/elecres/salemhistory.cfm` → `online-salempress-com.freelibrary.idm.oclc.org/home.do?activationcode=bsiflp`): Auto-authenticates cleanly via EZproxy for social science, history, and literature reference works.

## 2. Philosophy, Humanities, Literature & History
*Known gaps: No ATLA Religion, Oxford Reference, or Credo Reference. FLP JSTOR is onsite-only (use personal JPASS or CLP Remote JSTOR).*

- **Gale OneFile: Religion and Philosophy** (`/elecres/religionandphilosophy.cfm` → `p=PPRP`): Dedicated philosophy, theology, and religious-studies journals.
- **Gale Literature** (`LitRC`, `LCO`, `DLBC`, `LITF`, `SATA` via Gale GPS `u=philly_free`): Full-text literary criticism, author bios, poems, stories, essays, and speeches.
- **Oxford English Dictionary Online** (`/elecres/oed.cfm` → `https://www.oed.com/?tl=true`): Historical etymology and usage across 500,000+ words (full entry access verified).
- **Gale In Context & Primary Sources** (`BIC`, `UHIC`, `WHIC`, `GDSC` via Gale GPS `u=philly_free`): Biographical, U.S./World history, and Archives Unbound digitized collections.

## 3. News, Magazines & Journalism
*Known gaps: No WSJ at FLP (use FCPL ProQuest U.S. Major Dailies for same-day WSJ or CLP Remote WSJ microfilm) or Newspapers.com.*

- **New York Times Anywhere** (`/elecres/NYTimesRemote.cfm`): Redirects to FLP's `validate_form.cfm?resource=1072` card/PIN form to issue unlimited free **72-hour remote passes** to NYTimes.com including the historical archive (excludes Crossword; requires NYTimes.com login).
- **Access World News (NewsBank)** (`/elecres/AWNB.cfm` → `infoweb-newsbank-com.freelibrary.idm.oclc.org/explore?p=WORLDNEWS`): Auto-authenticates via EZproxy across 9,000+ news sources including *Philadelphia Tribune*, *Philadelphia Magazine*, and 30+ Philly-area outlets.
- **Gale OneFile: News** (`p=STND` via Gale GPS `u=philly_free`): 2,300+ full-text newspapers.
- **PressReader** (`/elecres/pressreader.cfm` → `www-pressreader-com.freelibrary.idm.oclc.org/catalog`): Auto-authenticates via EZproxy with the FLP HotSpot banner (includes *Philadelphia Inquirer*, *The Economist*, and *New York Times*).
- **Flipster** (`/elecres/flipster.cfm` → `flipster-ebsco-com.freelibrary.idm.oclc.org`): Auto-authenticates cleanly via FLP EZproxy — **includes *Consumer Reports***.
- **eMagazines on OverDrive** (`https://freelibrary.overdrive.com/`): 4,000+ magazines.

## 4. Tech & Software Engineering

- **O'Reilly for Public Libraries** (`/elecres/oreilly.cfm` → `learning-oreilly-com.freelibrary.idm.oclc.org/home/`): Auto-authenticates cleanly via FLP EZproxy — **47,000+ technical/business books and 30,000+ hours of video**.

## 5. Consumer & Finance
*Known gap: No Weiss Ratings.*

- **Consumer Reports** — accessed inside **Flipster** (`/elecres/flipster.cfm`).
- **Morningstar.com Library Edition** (`/elecres/morningstar.cfm`): **CRITICAL LIMIT — 2 concurrent users library-wide.** Click **END SESSION** immediately upon finishing (backups via CLP EZproxy and FCPL MuseKnowledge).
- **Value Line** (`/elecres/valueline.cfm` → `research-valueline-com.freelibrary.idm.oclc.org/secure/dashboard`): SAML auto-authenticates via EZproxy for equity and mutual fund research.
- **Gale Business Insights** (`p=GBIB` via Gale GPS `u=philly_free`): Company, industry, and market research.

## 6. Ebooks & Video

- **OverDrive / Libby** (`https://freelibrary.overdrive.com/`).
- **Kanopy** (`https://www.kanopy.com/en/freelibrary/`): Documentary and academic video streams (FLP card linked).
- **Access Video on Demand** (`/elecres/avod_master.cfm` → `https://access.infobase.com/avod?rak=1&aid=10632`): Auto-authenticates cleanly.

## Strictly In-Library / Onsite-Only FLP Databases (Skip Remotely)

- **All locations onsite-only:** **JSTOR** *(remote access ended Sept 2023 — use personal JPASS or CLP Remote JSTOR instead)*, Ancestry Library Edition, American Physical Society Journals, Readers' Guide to Periodical Literature, HeinOnline (Gun Regulation; Slavery in America), Candid / Foundation Directory / GuideStar, Foundation Maps Professional, Grants to Individuals Online, Global Plants, Newsbank Special Reports, New York Times at the Library *(use NYT Anywhere remotely)*.
- **Parkway Central only:** AskART, Candid Nonprofit Compensation Report, DonorSearch, GrantSelect.
