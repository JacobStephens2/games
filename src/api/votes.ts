import { DatabaseSync } from "node:sqlite";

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
    CREATE TABLE IF NOT EXISTS launches (
      slug TEXT NOT NULL PRIMARY KEY,
      count INTEGER NOT NULL CHECK (count >= 0)
    ) STRICT;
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

  return {
    cast(slug: string, { voterId, vote, feedback, authorName }: Vote) {
      const prior = previous.get(slug, voterId);
      const text = (feedback?.trim() ?? prior?.feedback_text) || null;
      // Clearing a Vote keeps its note: the row stays at 0 until the note is removed too.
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
    recordLaunch(slug: string) {
      launch.run(slug);
    },
    summary(slug: string, voterId?: string) {
      const counts = totals.get(slug, slug);
      if (!voterId) return counts;
      const row = own.get(slug, voterId);
      return { ...counts, vote: row?.vote ?? 0, hasFeedback: Boolean(row?.hasFeedback) };
    },
    feedback: () => notes.all(),
    close: () => db.close(),
  };
}
