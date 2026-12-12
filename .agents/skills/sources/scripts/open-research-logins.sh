#!/usr/bin/env bash
set -euo pipefail

# Open authenticated browser research tabs in the default browser so the user
# can verify login state before using the sources skill. See its Browser logins
# section for Antigravity. API keys are listed in references/open-apis-and-sources.md.

ESSENTIAL_URLS=(
  "https://go-gale-com.freelibrary.idm.oclc.org/ps/start.do?p=GPS&u=philly_free"
  "https://login.clp-ezp.carnegielibrary.org/login?qurl=http://infotrac.galegroup.com/itweb/carnegielib?db=ACLU"
  "https://fairfax.museknowledge.com/fcpl?qurl=https://research.ebsco.com/c/3vvdkk?db=a9h"
  "https://www.jstor.org/"
  "https://freelibrary.overdrive.com/"
  "https://read.amazon.com/kindle-library"
  "https://archive.org/"
  "https://libwww.freelibrary.org/elecres/NYTimesRemote.cfm"
)

EXTRA_URLS=(
  "https://acla.overdrive.com/"
  "https://fairfax.overdrive.com/"
  "https://www.hoopladigital.com/my/hoopla"
  "https://www.kanopy.com/"
)

NYT_PASS_URL="https://libwww.freelibrary.org/elecres/NYTimesRemote.cfm"

ENV_VARS=(
  "OPENALEX_API_KEY"
  "SEMANTIC_SCHOLAR_API_KEY"
  "NCBI_API_KEY"
  "COURTLISTENER_API_TOKEN"
  "RESEARCH_EMAIL"
  "PHILADELPHIA_FREE_LIBRARY_CARD_NUMBER"
  "PHILADELPHIA_FREE_LIBRARY_CARD_PIN"
  "CARNEGIE_LIBRARY_CARD_NUMBER"
  "CARNEGIE_LIBRARY_CARD_PIN"
  "FAIRFAX_LIBRARY_CARD_NUMBER"
  "FAIRFAX_LIBRARY_CARD_PIN"
)

usage() {
  cat <<'EOF'
Usage: open-research-logins.sh [--essential] [--nyt-pass] [--check-env] [--dry-run] [-h|--help]

Opens authenticated research sites in your default browser to verify login state.
For API-key variables, see the Optional Environment Variables section of
references/open-apis-and-sources.md in the sources skill directory.

Options:
  (default)    Open all 12 active auth anchors (Gale GPS / FLP EZproxy, CLP EZproxy,
               FCPL MuseKnowledge / EBSCO, JSTOR, FLP OverDrive, Kindle,
               Internet Archive, FLP NYT Anywhere, ACLA OverDrive, FCPL OverDrive,
               Hoopla, Kanopy)
  --essential  Open only the 8 essential auth anchors (omits ACLA OverDrive,
               FCPL OverDrive, Hoopla, and Kanopy)
  --nyt-pass   Open Free Library NYT Anywhere to redeem a new 72-hour pass
  --check-env  Check whether the 11 research API and library card env vars are set
               (prints SET/UNSET only, never values)
  --dry-run    Print URLs instead of opening the browser
  -h, --help   Show this help message
EOF
}

check_env() {
  local missing=0
  local var
  for var in "${ENV_VARS[@]}"; do
    if [[ -n "${!var:-}" ]]; then
      printf '%s: SET\n' "$var"
    else
      printf '%s: UNSET\n' "$var"
      missing=1
    fi
  done
  return "$missing"
}

mode="all"
dry_run=false

while (($# > 0)); do
  case "$1" in
    --essential) mode="essential" ;;
    --nyt-pass) mode="nyt-pass" ;;
    --check-env) mode="check-env" ;;
    --dry-run) dry_run=true ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done

if [[ "$mode" == "check-env" ]]; then
  check_env
  exit $?
fi

urls=()
case "$mode" in
  all) urls=("${ESSENTIAL_URLS[@]}" "${EXTRA_URLS[@]}") ;;
  essential) urls=("${ESSENTIAL_URLS[@]}") ;;
  nyt-pass) urls=("$NYT_PASS_URL") ;;
esac

if $dry_run; then
  printf '%s\n' "${urls[@]}"
  exit 0
fi

if command -v open >/dev/null 2>&1; then
  opener="open"
elif command -v xdg-open >/dev/null 2>&1; then
  opener="xdg-open"
else
  echo "Error: neither 'open' nor 'xdg-open' found on PATH." >&2
  exit 1
fi

for url in "${urls[@]}"; do
  "$opener" "$url"
done
