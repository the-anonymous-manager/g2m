import { NextResponse, type NextRequest } from 'next/server';
import { saveSubmission, type SubmissionInput } from '@/lib/submissions';
import { isEmail, isLink, isTelegram, senderCode, senderCodesThisWeek, telegramName } from '@/lib/formLimit';
import { isBot } from '@/lib/stats/server';
import { getCards } from '@/lib/cards';

// Receives the "Add a card or fix one" form (components/SubmitForm.tsx) and stores it for /stats.

const text = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req: NextRequest) {
  let raw: Record<string, unknown>;
  try {
    raw = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'bad' }, 400);
  }
  // A field people never see: forms filled in by bots fill it in.
  if (text(raw.website, 10) || isBot(req.headers.get('user-agent') ?? '')) return json({ ok: true });

  const kind = raw.kind === 'fix' ? 'fix' : 'new';
  const slug = text(raw.card, 60);
  const card = kind === 'fix' ? (getCards().some((c) => c.slug === slug) ? slug : '') : text(raw.name, 80);
  // A new card's official website, or for a fix the link that shows it.
  const site = text(raw.site, 200);
  const s: SubmissionInput = {
    kind,
    card,
    site: isLink(site) ? site : '',
    reply: text(raw.email, 120),
    telegram: telegramName(text(raw.telegram, 80)),
    details: typeof raw.details === 'string' ? raw.details.trim().slice(0, 3000) : '',
    lang: text(raw.lang, 8) || 'en'
  };
  // Every submission needs a link, an email and a Telegram username (Akash, 7 Dec 2026).
  if (!s.card || s.details.length < 10 || !s.site || !isEmail(s.reply) || !isTelegram(s.telegram)) return json({ ok: false, error: 'invalid' }, 400);

  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
  try {
    const result = await saveSubmission(s, await senderCode(ip), await senderCodesThisWeek(ip));
    if (result === 'saved') return json({ ok: true });
    if (result === 'limit') return json({ ok: false, error: 'limit' }, 429);
    return json({ ok: false, error: 'offline' }, 503);
  } catch (e) {
    console.error('submit: could not save', e);
    return json({ ok: false, error: 'offline' }, 503);
  }
}
