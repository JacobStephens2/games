-- Umami page views only. Same-site referrals store the path without a domain.
-- Keep only aggregate counts for the game entry pages.
WITH pages AS (
  SELECT w.domain, regexp_replace(e.url_path, '/(index[.]html)?$', '') AS path
  FROM website_event e JOIN website w USING (website_id)
  WHERE e.event_type = 1
    AND w.domain IN ('games.stephens.page', 'cards.stephens.page', 'clave.dance', 'thereish.app', 'clowderandcrest.com')
    AND e.hostname = w.domain
    AND coalesce(e.referrer_domain, '') NOT IN ('games.stephens.page', 'fun.stephens.page')
    AND NOT (w.domain = 'games.stephens.page' AND e.referrer_domain IS NULL
             AND coalesce(e.referrer_path, '') IN ('/', '/index.html'))
), counts AS (
  SELECT domain || path AS page, count(*) AS views
  FROM pages
  WHERE (domain = 'games.stephens.page' AND path ~ '^/[a-z0-9-]+$')
     OR (domain IN ('cards.stephens.page', 'clave.dance', 'clowderandcrest.com') AND path = '')
     OR (domain = 'thereish.app' AND path = '/game')
  GROUP BY 1
)
SELECT coalesce(json_object_agg(page, views), '{}') FROM counts;
