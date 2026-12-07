import 'server-only';
import { getDb, type D1 } from '@/lib/stats/server';
import { changes, sameSenderSql } from '@/lib/formLimit';

// "Add a card or fix one" (/submit): every submission is stored in the same D1 database as the stats (table
// `submission`) and listed on the private /stats page, so none is lost when a sender doesn't press Send in their
// email app (Akash, 28 Nov 2026). A submission is only a tip: nothing changes on the site until it is checked against
// the issuer's own terms and edited in the sheet.

export type SubmissionInput = {
  kind: 'new' | 'fix';
  card: string; // a listed card's slug (fix), or the name of a new card
  site: string; // official website of a new card, or a link that shows the fix
  reply: string; // email to reply to
  telegram: string; // Telegram username without the @
  details: string;
  lang: string;
};

export type Submission = SubmissionInput & { id: number; ts: number };

let schema: Promise<unknown> | null = null;
function ensure(db: D1) {
  schema ??= (async () => {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS submission (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT, card TEXT,
          site TEXT, reply TEXT, details TEXT, lang TEXT, who TEXT, telegram TEXT)`
      )
      .run();
    // Tables made before Telegram was asked for (7 Dec 2026) get the column; it fails once it exists.
    await db.prepare('ALTER TABLE submission ADD COLUMN telegram TEXT').run().catch(() => undefined);
  })().catch((e) => {
    schema = null;
    throw e;
  });
  return schema;
}

/**
 * Saves a submission. Returns 'saved', 'limit' (the same person already sent one in the last 7 days: same connection,
 * email or Telegram; see lib/formLimit.ts) or 'offline' (no database, e.g. `next dev`).
 */
export async function saveSubmission(s: SubmissionInput, who: string, codes: string[]): Promise<'saved' | 'limit' | 'offline'> {
  const db = getDb();
  if (!db) return 'offline';
  await ensure(db);
  const same = sameSenderSql(codes, s.reply, s.telegram, 'reply');
  const result = await db
    .prepare(
      `INSERT INTO submission (ts, kind, card, site, reply, telegram, details, lang, who)
        SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM submission WHERE ${same.sql})`
    )
    .bind(Date.now(), s.kind, s.card, s.site, s.reply, s.telegram, s.details, s.lang, who, ...same.values)
    .run();
  return changes(result) ? 'saved' : 'limit';
}

/** The latest submissions, newest first, for /stats. */
export async function listSubmissions(db: D1, limit = 50): Promise<Submission[]> {
  await ensure(db);
  const { results } = await db
    .prepare('SELECT id, ts, kind, card, site, reply, telegram, details, lang FROM submission ORDER BY ts DESC LIMIT ?')
    .bind(limit)
    .all<Submission>();
  return results;
}
