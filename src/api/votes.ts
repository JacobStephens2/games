import { DatabaseSync } from "node:sqlite";
import { metricFor, type BoardGame, type BoardMode, type Leaderboard, type Score } from "../leaderboards.ts";

export interface Vote {
  voterId: string;
  vote: 1 | -1 | 0;
  feedback?: string;
  authorName?: string;
}

export function openVotes(databasePath: string) {
  const db = new DatabaseSync(databasePath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS votes (
      slug TEXT NOT NULL,
      voter_id TEXT NOT NULL,
      vote INTEGER NOT NULL CHECK (vote IN (-1, 0, 1)),
      feedback_text TEXT,
      author_name TEXT,
      feedback_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (slug, voter_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS scores (
      id INTEGER PRIMARY KEY,
      run_id TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL,
      mode TEXT NOT NULL,
      name TEXT NOT NULL,
      won INTEGER NOT NULL CHECK (won IN (0, 1)),
      score REAL NOT NULL CHECK (score >= 0),
      sort_score REAL NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS scores_by_game ON scores(slug, mode, won DESC, sort_score DESC, id);
    CREATE TABLE IF NOT EXISTS arcade_loads (
      slug TEXT NOT NULL PRIMARY KEY,
      count INTEGER NOT NULL CHECK (count >= 0)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS launches (
      slug TEXT NOT NULL PRIMARY KEY,
      count INTEGER NOT NULL CHECK (count >= 0)
    ) STRICT;
  `);
  const post = db.prepare(`
    INSERT INTO scores (run_id, slug, mode, name, won, score, sort_score) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(run_id) DO NOTHING
  `);
  const posted = db.prepare("SELECT * FROM scores WHERE run_id = ?");
  const leaders = db.prepare(`
    SELECT name, score, won FROM scores WHERE slug = ? AND mode = ?
    ORDER BY won DESC, sort_score DESC, id LIMIT 10
  `);
  const place = db.prepare(`
    SELECT 1 + count(*) AS rank FROM scores WHERE slug = ? AND mode = ?
      AND (won > ? OR (won = ? AND (sort_score > ? OR (sort_score = ? AND id < ?))))
  `);
  const cast = db.prepare(`
    INSERT INTO votes (slug, voter_id, vote, feedback_text, author_name, feedback_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (slug, voter_id) DO UPDATE SET
      vote = excluded.vote, feedback_text = excluded.feedback_text,
      author_name = excluded.author_name, feedback_at = excluded.feedback_at,
      updated_at = excluded.updated_at
  `);
  const totals = db.prepare(`
    SELECT count(*) FILTER (WHERE vote = 1) AS up,
           count(*) FILTER (WHERE vote = -1) AS down,
           coalesce(sum(vote), 0) AS net,
           coalesce((SELECT count FROM launches WHERE slug = ?), 0) AS launches
    FROM votes WHERE slug = ?
  `);
  const launch = db.prepare(`
    INSERT INTO launches (slug, count) VALUES (?, 1)
    ON CONFLICT (slug) DO UPDATE SET count = count + 1
  `);
  const load = db.prepare(`
    INSERT INTO arcade_loads (slug, count) VALUES (?, 1)
    ON CONFLICT (slug) DO UPDATE SET count = count + 1
  `);
  const loads = db.prepare("SELECT count FROM arcade_loads WHERE slug = ?");
  const clear = db.prepare("DELETE FROM votes WHERE slug = ? AND voter_id = ?");
  const previous = db.prepare(`
    SELECT vote, feedback_text, author_name, feedback_at FROM votes WHERE slug = ? AND voter_id = ?
  `);
  const own = db.prepare(`
    SELECT vote, feedback_text IS NOT NULL AS hasFeedback FROM votes WHERE slug = ? AND voter_id = ?
  `);
  const notes = db.prepare(`
    SELECT slug, vote, feedback_text AS feedback, author_name AS authorName, feedback_at AS timestamp
    FROM votes WHERE feedback_text IS NOT NULL ORDER BY feedback_at DESC, rowid DESC
  `);

  function leaderboard(slug: BoardGame, mode: BoardMode): Leaderboard {
    const top = leaders.all(slug, mode).map(row => ({
      name: String(row.name), score: Number(row.score), won: Boolean(row.won),
    }));
    return { top };
  }

  return {
    leaderboard,
    submitScore(slug: BoardGame, mode: BoardMode, entry: Score & { name: string; runId: string }) {
      const { runId, name, score, won } = entry;
      const win = Number(won);
      const metric = metricFor(slug, won);
      const sortScore = won && (metric === "Time" || metric === "Turns") ? -score : score;
      post.run(runId, slug, mode, name, win, score, sortScore);
      const row = posted.get(runId)!;
      if (row.slug !== slug || row.mode !== mode || row.name !== name || row.won !== win || row.score !== score) return;
      const rank = place.get(slug, mode, win, win, sortScore, sortScore, row.id)!.rank;
      return { ...leaderboard(slug, mode), rank: Number(rank) };
    },
    cast(slug: string, { voterId, vote, feedback, authorName }: Vote) {
      const prior = previous.get(slug, voterId);
      const text = (feedback?.trim() ?? prior?.feedback_text) || null;
      // Clearing a Vote keeps Feedback. The row stays at 0 until the note is removed too.
      if (vote === 0 && !text) {
        clear.run(slug, voterId);
        return;
      }
      const name = text ? (authorName?.trim() ?? prior?.author_name) || null : null;
      const edited = text !== prior?.feedback_text || name !== prior?.author_name;
      if (!edited && prior?.vote === vote) return;

      const now = new Date().toISOString();
      // Flipping a Vote must not promote an older note in the owner's export.
      const submitted = edited ? now : prior?.feedback_at;
      cast.run(slug, voterId, vote, text, name, text ? submitted : null, now, now);
    },
    recordArcadeLoad(slug: string) {
      load.run(slug);
    },
    arcadeLoads(slug: string) {
      return Number(loads.get(slug)?.count ?? 0);
    },
    recordLaunch(slug: string) {
      launch.run(slug);
    },
    summary(slug: string, voterId?: string) {
      const counts = totals.get(slug, slug) as { up: number; down: number; net: number; launches: number };
      if (!voterId) return counts;
      const row = own.get(slug, voterId);
      return { ...counts, vote: row?.vote ?? 0, hasFeedback: Boolean(row?.hasFeedback) };
    },
    feedback: () => notes.all(),
    close: () => db.close(),
  };
}
