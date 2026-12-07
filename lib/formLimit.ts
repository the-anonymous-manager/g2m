import 'server-only';

// One request a week per person on each form ("Book a spot" /book and "Add a card or fix one" /submit; Akash,
// 7 Dec 2026). A person is the same connection, the same email or the same Telegram username in the last 7 days.
// The connection is stored only as a one-way code that changes every day (senderCode), so the check looks for any of
// the codes the same connection had over the last 8 dates.

export const WEEK_MS = 7 * 24 * 3600 * 1000;
const DAYS = 8;

async function sha(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

const salt = () => process.env.ANALYTICS_SALT || process.env.STATS_PASSWORD || 'g2m';
const day = (offset: number) => new Date(Date.now() - offset * 24 * 3600 * 1000).toISOString().slice(0, 10);

/** A one-way code of the sender's connection for today, only to stop one sender from flooding the lists. */
export const senderCode = (ip: string) => sha(`book|${day(0)}|${ip}|${salt()}`);

/** The codes the same connection had today and on each of the last 7 dates. */
export const senderCodesThisWeek = (ip: string) => Promise.all(Array.from({ length: DAYS }, (_, i) => sha(`book|${day(i)}|${ip}|${salt()}`)));

/** The SQL that finds an earlier request from the same person this week, with its values (codes, email, Telegram). */
export function sameSenderSql(codes: string[], email: string, telegram: string, emailCol: string) {
  return {
    sql: `ts > ? AND (who IN (${codes.map(() => '?').join(',')}) OR lower(${emailCol}) = ? OR lower(telegram) = ?)`,
    values: [Date.now() - WEEK_MS, ...codes, email.toLowerCase(), telegram.toLowerCase()]
  };
}

/** Rows a D1 INSERT changed (0 when the WHERE NOT EXISTS check found an earlier request). */
export const changes = (r: unknown) => Number((r as { meta?: { changes?: number } } | null)?.meta?.changes ?? 0);

/** Web addresses only: http(s), a dot in the host, no spaces. */
export const isLink = (s: string) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(s);
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const isTelegram = (s: string) => /^[A-Za-z0-9_]{5,32}$/.test(s);
/** "@name", "t.me/name" or "name" all become "name". */
export const telegramName = (s: string) => s.replace(/^(?:https?:\/\/)?(?:t\.me\/|telegram\.me\/)?@?/i, '');
