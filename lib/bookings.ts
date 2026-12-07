import 'server-only';
import { getDb, type D1 } from '@/lib/stats/server';
import { changes, sameSenderSql } from '@/lib/formLimit';

// Requests from card issuers to book a spot in "Our picks" or the top spot (the form under the picks on the home
// page). Stored in the same D1 database as the stats (table `booking`) and listed on the private /stats page.
// A request is only a request: nothing goes live until Akash confirms and adds it to the sheet's Picks or Sponsor tab.

export const SPOTS = ['any', 'slot1', 'slot2', 'slot3', 'top'] as const;
export type Spot = (typeof SPOTS)[number];
export const SPOT_LABEL: Record<Spot, string> = {
  any: 'Any of the three picks',
  slot1: 'Pick 1',
  slot2: 'Pick 2',
  slot3: 'Pick 3',
  top: 'Top spot on the home page'
};
export const MONTHS = [1, 3, 6, 12] as const;

export type BookingInput = {
  card: string; // a listed card's slug, or the name of a card not on G2M yet
  listed: boolean;
  spot: Spot;
  budgetUsd: number; // what they want to pay a month
  months: number;
  start: string; // YYYY-MM, or '' for as soon as possible
  company: string;
  site: string; // the company's website
  name: string;
  email: string;
  telegram: string; // username without the @
  note: string;
  lang: string;
};

export type Booking = BookingInput & { id: number; ts: number };

let schema: Promise<unknown> | null = null;
function ensure(db: D1) {
  schema ??= (async () => {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS booking (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, card TEXT, listed INTEGER,
          spot TEXT, budget INTEGER, months INTEGER, start TEXT, company TEXT, name TEXT, email TEXT, telegram TEXT, note TEXT,
          lang TEXT, who TEXT, site TEXT)`
      )
      .run();
    // Tables made before the company website was asked for (7 Dec 2026) get the column; it fails once it exists.
    await db.prepare('ALTER TABLE booking ADD COLUMN site TEXT').run().catch(() => undefined);
  })().catch((e) => {
    schema = null;
    throw e;
  });
  return schema;
}

/**
 * Saves a request. Returns 'saved', 'limit' (the same person already sent one in the last 7 days: same connection,
 * email or Telegram; see lib/formLimit.ts) or 'offline' (no database, e.g. `next dev`). The check and the insert are
 * one statement, so requests sent at the same moment can't both get in.
 */
export async function saveBooking(b: BookingInput, who: string, codes: string[]): Promise<'saved' | 'limit' | 'offline'> {
  const db = getDb();
  if (!db) return 'offline';
  await ensure(db);
  const same = sameSenderSql(codes, b.email, b.telegram, 'email');
  const result = await db
    .prepare(
      `INSERT INTO booking (ts, card, listed, spot, budget, months, start, company, site, name, email, telegram, note, lang, who)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM booking WHERE ${same.sql})`
    )
    .bind(Date.now(), b.card, b.listed ? 1 : 0, b.spot, b.budgetUsd, b.months, b.start, b.company, b.site, b.name, b.email, b.telegram, b.note, b.lang, who, ...same.values)
    .run();
  return changes(result) ? 'saved' : 'limit';
}

/** The latest requests, newest first, for /stats. */
export async function listBookings(db: D1, limit = 50): Promise<Booking[]> {
  await ensure(db);
  const { results } = await db
    .prepare(
      'SELECT id, ts, card, listed, spot, budget AS budgetUsd, months, start, company, site, name, email, telegram, note, lang FROM booking ORDER BY ts DESC LIMIT ?'
    )
    .bind(limit)
    .all<Omit<Booking, 'listed'> & { listed: number }>();
  return results.map((r) => ({ ...r, listed: Boolean(r.listed) }));
}
