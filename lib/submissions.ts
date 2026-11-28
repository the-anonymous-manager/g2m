import 'server-only';
import { getDb, type D1 } from '@/lib/stats/server';

// "Add a card or fix one" (/submit): every submission is stored in the same D1 database as the stats (table
// `submission`) and listed on the private /stats page, so none is lost when a sender doesn't press Send in their
// email app (Akash, 28 Nov 2026). A submission is only a tip: nothing changes on the site until it is checked against
// the issuer's own terms and edited in the sheet.

export type SubmissionInput = {
  kind: 'new' | 'fix';
  card: string; // a listed card's slug (fix), or the name of a new card
  site: string; // official website of a new card
  reply: string; // email or X handle to reply to, may be empty
  details: string;
  lang: string;
};

export type Submission = SubmissionInput & { id: number; ts: number };

let schema: Promise<unknown> | null = null;
function ensure(db: D1) {
  schema ??= db
    .prepare(
      `CREATE TABLE IF NOT EXISTS submission (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT, card TEXT,
        site TEXT, reply TEXT, details TEXT, lang TEXT, who TEXT)`
    )
    .run()
    .catch((e) => {
      schema = null;
      throw e;
    });
  return schema;
}

/** Saves a submission. Returns 'saved', 'limit' (10 a day from one sender) or 'offline' (no database, e.g. `next dev`). */
export async function saveSubmission(s: SubmissionInput, who: string): Promise<'saved' | 'limit' | 'offline'> {
  const db = getDb();
  if (!db) return 'offline';
  await ensure(db);
  const since = Date.now() - 24 * 3600 * 1000;
  const recent = await db.prepare('SELECT COUNT(*) AS n FROM submission WHERE who = ? AND ts > ?').bind(who, since).first<{ n: number }>();
  if (Number(recent?.n ?? 0) >= 10) return 'limit';
  await db
    .prepare('INSERT INTO submission (ts, kind, card, site, reply, details, lang, who) VALUES (?,?,?,?,?,?,?,?)')
    .bind(Date.now(), s.kind, s.card, s.site, s.reply, s.details, s.lang, who)
    .run();
  return 'saved';
}

/** The latest submissions, newest first, for /stats. */
export async function listSubmissions(db: D1, limit = 50): Promise<Submission[]> {
  await ensure(db);
  const { results } = await db
    .prepare('SELECT id, ts, kind, card, site, reply, details, lang FROM submission ORDER BY ts DESC LIMIT ?')
    .bind(limit)
    .all<Submission>();
  return results;
}
