import { NextResponse, type NextRequest } from 'next/server';
import { fiatPerUsdOn } from '@/lib/prices';
import { RATES_FROM } from '@/lib/receipt-params';

// Past exchange rates for the swipe receipt's "Purchase date" (components/SwipeReceipt.tsx): /api/rates?date=2026-07-07
// answers { date, perUsd } with every currency per 1 US dollar on that day. A past day never changes, so it is cached.

export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get('date') ?? '';
  const today = new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < RATES_FROM || date > today) {
    return NextResponse.json({ error: 'date' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const perUsd = await fiatPerUsdOn(date);
  if (!perUsd) return NextResponse.json({ error: 'missing' }, { status: 404, headers: { 'Cache-Control': 'public, max-age=600' } });
  return NextResponse.json(
    { date, perUsd },
    { headers: { 'Cache-Control': date < today ? 'public, max-age=86400, s-maxage=604800' : 'public, max-age=3600' } }
  );
}
