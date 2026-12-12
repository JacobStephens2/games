# Open Scholarly APIs & Canonical Primary Sources

Use these free, scriptable APIs and canonical repositories first when equivalent to browser retrieval, and to locate open full text, replication chains, and primary texts across domains.

## Optional Environment Variables

Injected via `va agy` (`vaulted-agent` Bitwarden manifest) or the shell environment to unlock higher rate limits, daily budgets, or authenticated endpoints:

- `$OPENALEX_API_KEY` — OpenAlex API.
- `$SEMANTIC_SCHOLAR_API_KEY` — Semantic Scholar Graph API.
- `$NCBI_API_KEY` — NCBI PubMed E-utilities.
- `$COURTLISTENER_API_TOKEN` — CourtListener REST API v4.
- `$RESEARCH_EMAIL` — Polite-pool identifier for Unpaywall (`?email=`) and Crossref (`mailto:`).

Never print or commit secret values. Check presence with `scripts/open-research-logins.sh --check-env`.

## 1. Citation Graphs, Replication Tracking & Open Full Text

- **OpenAlex API** (`https://api.openalex.org/works`):
  - **Authentication:** Pass `Authorization: Bearer $OPENALEX_API_KEY` (or `?api_key=...`). Fall back to anonymous singleton lookups if unset.
  - **Daily budgets & rate limits:** The budget resets at midnight UTC and is **`$1.00/day`** with a free key or `$0.10/day` without one. A free key is required for cursor paging past page 1 and has an overall ceiling of **`30 RPS`**. Singleton DOI/ID lookups (`/works/https://doi.org/<doi>`) are free. List + filter queries cost `$0.0001`/call, full-text and semantic searches cost `$0.001`/call, and cached PDF/content downloads cost `$0.01`/call. Check quota via `GET https://api.openalex.org/rate-limit`. [OpenAlex authentication and rate limits](https://help.openalex.org/api/authentication/#rate-limits)
  - **Budget conservation:** Use `per_page=100`, `select=...` to trim payloads, and `|`-batched DOI/ID filters (`?filter=doi:...|...`).
  - **Key fields:** `is_retracted`, `cited_by_count`, `cited_by_api_url` (retrieve newer critiques, replications, and errata), `referenced_works`, and `open_access.oa_url` / `best_oa_location.pdf_url`.
- **Semantic Scholar Graph API** (`https://api.semanticscholar.org/graph/v1/paper/DOI:<doi>?fields=title,year,citationCount,influentialCitationCount,openAccessPdf`):
  - Pass `x-api-key: $SEMANTIC_SCHOLAR_API_KEY` when set and throttle to `>= 1.1s` between requests (free key tier is `1 RPS`; burst calls trigger `HTTP 429`). If `x-api-key` hits transient `HTTP 429`, wait/retry with backoff (or fall back to an unauthenticated request if still throttled).
  - Fetch citing intents on the citations sub-endpoint (`https://api.semanticscholar.org/graph/v1/paper/DOI:<doi>/citations?fields=intents,isInfluential,citingPaper.title,citingPaper.year&limit=100` — requesting `citations.intents` directly on `/paper/{id}` returns `HTTP 400`) to locate `methodology` / `result` papers that challenge or replicate a finding.
- **Crossref API** (`https://api.crossref.org/works/<doi>`):
  - Canonical bibliographic metadata, `update-to` retraction/correction links, and publisher text-mining/license URLs.
- **Unpaywall API** (`https://api.unpaywall.org/v2/<doi>?email=<email>`):
  - Legal green/gold open-access PDF lookup for otherwise paywalled DOIs.

## 2. Biomedical, Clinical Psychology & Trial Registries

- **PubMed E-utilities** (`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/`): `esearch.fcgi` + `efetch.fcgi` for verified `PMID` metadata and abstracts (append `&api_key=$NCBI_API_KEY` when set for `10 req/sec`).
- **Europe PMC REST API** (`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=<q>&format=json` and `https://www.ebi.ac.uk/europepmc/webservices/rest/<PMCID>/fullTextXML`):
  - Scriptable open-access **full-text XML** across PMC, preprints, and life/behavioral sciences. Resolve DOIs via OpenAlex first if `DOI:"..."` quoted search misses.
  - If Europe PMC XML is unavailable or contains only an abstract, try NCBI E-utilities `efetch -db pmc`, the [BioC API](https://www.ncbi.nlm.nih.gov/research/bionlp/APIs/BioC-PMC/), or the Unpaywall open-access URL. Requests for `pmc.ncbi.nlm.nih.gov` article HTML using plain `urllib` can trigger Google reCAPTCHA.
- **PsyArXiv / OSF Preprints:**
  - Scriptable API: `https://api.osf.io/v2/preprint_providers/psyarxiv/` (`HTTP 200`).
  - Web portal: `https://osf.io/preprints/psyarxiv` (resolves to `https://www.psyarxiv.org/`) for preprints, null-result manuscripts, and registered reports in clinical/social psychology.
- **ClinicalTrials.gov API v2** (`https://clinicaltrials.gov/api/v2/studies?query.term=<q>`):
  - Detect unpublished null trials, primary-outcome switching, and sample deviations in clinical interventions.
- **Systematic Reviews:**
  - **Campbell Collaboration** (`https://www.campbellcollaboration.org/`): Open-access systematic reviews (`HTTP 200` scriptable).
  - **Cochrane Library** (`https://www.cochranelibrary.com/`): **Browser-only (`/browser`)** — plain `urllib`/HTTP fails with `HTTP 412`, while Chrome loads abstracts and plain-language summaries cleanly (check `PMC` / `Unpaywall` via DOI for open full Cochrane reviews).

## 3. Philosophy, Classics & Humanities Primaries

- **Scriptable web & APIs (`HTTP 200`):**
  - **Stanford Encyclopedia of Philosophy (SEP)** (`https://plato.stanford.edu/`) & **Internet Encyclopedia of Philosophy (IEP)** (`https://iep.utm.edu/`): Peer-reviewed living reference works in philosophy, ethics, logic, and philosophy of religion.
  - **PhilArchive** (`https://philarchive.org/`): Philosophy and humanities open-access e-print archive.
  - **Perseus Digital Library** (`https://www.perseus.tufts.edu/`), **Christian Classics Ethereal Library (CCEL)** (`https://www.ccel.org/`), **Sefaria** (`https://www.sefaria.org/api/texts/<ref>` API and `https://www.sefaria.org/` web).
- **Browser-only (`/browser`):**
  - **PhilPapers** (`https://philpapers.org/`): Returns Cloudflare `HTTP 403` to plain `urllib`/scriptable HTTP, but loads cleanly in Chrome without a CAPTCHA.

## 4. Law, Statutes & Case Law

- **Federal & State Case Law:** **CourtListener / Free Law Project** (`https://www.courtlistener.com/api/rest/v4/`, pass `Authorization: Token $COURTLISTENER_API_TOKEN` when set) for published judicial opinions and dockets; **Cornell LII** (`https://www.law.cornell.edu/`) for federal statutes, U.S. Code, and Supreme Court opinions.
- **Statutes & Administrative Codes:** Consult the official state legislature or national statutory portal directly when verifying statutory text.
- **Pennsylvania:** The [General Assembly](https://www.palegis.us/statutes/) publishes statutes and the state constitution. The [Pennsylvania Code & Bulletin](https://www.pacodeandbulletin.gov/) publishes regulations, rulemakings, and notices. Use CourtListener for related Pennsylvania case law.
- **Catholic canon law:** Consult the Vatican’s [Code of Canon Law](https://www.vatican.va/archive/cod-iuris-canonici/cic_index_en.html), including Book I (General Norms), and the [USCCB canon law page](https://www.usccb.org/beliefs-and-teachings/what-we-believe/canon-law) for U.S. complementary norms.

## 5. Books & Archival Works

- **Internet Archive** (`https://archive.org/`): Controlled digital lending and inside-book full-text search to verify exact quotes and page numbers.
- **Project Gutenberg** (`https://www.gutenberg.org/`) · **Standard Ebooks** (`https://standardebooks.org/`).
