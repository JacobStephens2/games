# SQLite Vote and Private Feedback Micro-API with Static Fallback

We are adding a zero-dependency Node 22 + TypeScript + `node:sqlite` micro-service proxied at `/api/*` on `games.stephens.page` (backed by a `systemd` unit and Apache `ProxyPass`) to support zero-login per-browser `voter_id` up/down **Votes** (ranking the **Catalog** beneath a one-row **New** highlight band) and owner-only private **Feedback** notes, while requiring every frontend page to degrade cleanly when `/api/*` is absent in static previews or offline runs.

## Considered Options

- Client-only `localStorage` or external third-party form/widget (rejected: `localStorage` cannot aggregate votes across players to sort the Catalog, and external embeds violate zero-friction self-hosted UX)
- Public comment wall displaying user-submitted Feedback text on the Catalog (rejected: invites unmoderated drive-by spam on a public domain; keeping Feedback owner-only via authenticated export prevents public defacement)

## Consequences

- `POST`/`PUT /api/votes/:slug` enforces a strict slug allowlist covering the 9 **Genre Slices** and 6 **External Games**, a 500-character Feedback cap, and per-IP rate limiting; re-clicking the same thumb removes the Vote and flipping updates it in place per `(slug, voter_id)`.
- Deploying the micro-service (`systemd` unit, persistent SQLite path, owner export secret, and Apache `/api/` `ProxyPass`) is a separate server-admin step from static `rsync` deployment (`scripts/deploy.sh`) and must be gated cleanly so static builds continue to deploy safely.
