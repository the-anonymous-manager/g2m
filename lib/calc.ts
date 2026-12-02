import { z } from 'zod';
import type { CardRow, Tier } from '@/lib/types';
import { tierOffered } from '@/lib/regions';
import { billedIn, fxIn, homeFx, otherFxPct } from '@/lib/fx';
import { currencyOf } from '@/lib/currencies.mjs';
import { BASKET, BASKET_USD } from '@/lib/basket';
import { PICK } from '@/lib/tierpick';

/** The per-purchase % fee on one purchase of `usd`, at least the card's minimum fee when it has one (e.g. 1%, min $0.25). */
export function txFeeUsd(f: { txPct: number; txMinUsd?: number }, usd: number): number {
  const fee = (usd * f.txPct) / 100;
  return f.txPct > 0 && f.txMinUsd ? Math.max(fee, f.txMinUsd) : fee;
}

// Calculator inputs are validated and clamped, so bad URL params or typed values
// can never break the page: anything invalid falls back to a sensible default.
export const CALC_MODES = ['best', 'tiers', 'audit'] as const;
export type CalcMode = (typeof CALC_MODES)[number];
export const MAX_TIER_CARDS = 3;

const flag = z
  .union([z.boolean(), z.string()])
  .transform((v) => v === true || v === '1' || v === 'true')
  .catch(false);

export const CalcInputSchema = z.object({
  mode: z.enum(CALC_MODES).catch('best'),
  spend: z.coerce.number().finite().min(0).max(1_000_000).catch(1000),
  // Share of spending in US dollars (online shops, subscriptions) and in other currencies (travel), in %.
  // The rest is spent in the visitor's own currency.
  usd: z.coerce.number().finite().min(0).max(100).catch(10),
  travel: z.coerce.number().finite().min(0).max(100).catch(10),
  // Purchase sizes: the balanced $10 to $200 mix, or one size for every purchase.
  mix: z.enum(['balanced', 'custom']).catch('balanced'),
  ticket: z.coerce.number().finite().min(1).max(10_000).catch(40),
  // How rewards are valued: face value, a conservative haircut on tokens and points, or cash and stablecoins only.
  value: z.enum(['face', 'conservative', 'cash']).catch('face'),
  form: z.enum(['virtual', 'physical']).catch('virtual'),
  // Year 1 adds one-off card fees and welcome offers; year 2 onwards is the ongoing cost.
  year: z.coerce.number().int().min(1).max(2).catch(2),
  // Leaderboard: the best tier for this spend, or only the entry and free tiers.
  tiers: z.enum(['best', 'entry']).catch('best'),
  // Money the visitor will keep with a card's company to reach a tier (an average balance, a portfolio, a deposit or
  // a lock of US$-priced tokens), in US dollars. 0 = nothing: only tiers anyone gets, or pays a fee for. HOLD_ANY = no limit.
  hold: z.coerce.number().finite().min(0).max(1_000_000_000).catch(0),
  // Card fees the visitor will pay in a year: the tier's yearly (or monthly) fee plus any one-off fee to get the card
  // (issuance, activation; the physical card's when they want one). 0 = free cards only. FEE_ANY = any, if it pays off.
  feeMax: z.coerce.number().finite().min(0).max(1_000_000_000).catch(1_000_000_000),
  // Also tiers that ask for something other than money: trading volume, points, invites, VIP status, a stake counted
  // in tokens, or criteria the issuer does not publish.
  all: flag,
  card: z.string().regex(/^[a-z0-9-]{1,60}$/).nullable().catch(null),
  // Compare tiers: up to three cards side by side (`cards=coca,tria,etherfi`), each with every tier or one tier picked by
  // its real name (`cards=kast:premium,tria:pro,etherfi:luxe`). `card` alone still works. The same card can come back
  // with another tier (`cards=kast:standard,kast:premium`); an exact repeat is dropped.
  cards: z
    .union([z.string(), z.array(z.string())])
    .transform((v) => {
      const seen = new Set<string>();
      return (Array.isArray(v) ? v : v.split(','))
        .map((s) => s.trim().toLowerCase())
        .filter((s) => PICK.test(s) && !seen.has(s) && Boolean(seen.add(s)))
        .slice(0, MAX_TIER_CARDS);
    })
    .catch([]),
  tier: z.coerce.number().int().min(0).max(50).catch(0)
});

export type CalcInput = z.infer<typeof CalcInputSchema>;
export const DEFAULT_INPUT: CalcInput = {
  mode: 'best',
  spend: 1000,
  usd: 10,
  travel: 10,
  mix: 'balanced',
  ticket: 40,
  value: 'face',
  form: 'virtual',
  year: 2,
  tiers: 'best',
  hold: 0,
  feeMax: 1_000_000_000,
  all: false,
  card: null,
  cards: [],
  tier: 0
};

/**
 * Parse URL params or form values. Older links used `foreign` (the share spent in other currencies) and `ticket`
 * on its own: they still work, as travel spending and a custom purchase size.
 */
export function parseCalcInput(raw: Record<string, unknown>): CalcInput {
  const given = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined && v !== ''));
  if ('foreign' in given && !('usd' in given) && !('travel' in given)) {
    given.travel = given.foreign;
    given.usd = 0;
  }
  if ('ticket' in given && !('mix' in given)) given.mix = 'custom';
  // The address says `fee` for the yearly card fees the visitor will pay.
  if ('fee' in given && !('feeMax' in given)) given.feeMax = given.fee;
  const input = CalcInputSchema.parse({ ...DEFAULT_INPUT, ...given });
  // The two shares cannot add up to more than all spending.
  if (input.usd + input.travel > 100) input.travel = 100 - input.usd;
  return input;
}

/** The URL params for these inputs, leaving out defaults so shared links stay short. */
export function calcParams(input: CalcInput, country: string): URLSearchParams {
  const p = new URLSearchParams();
  if (input.mode !== 'best') p.set('mode', input.mode);
  if (country) p.set('country', country);
  p.set('spend', String(input.spend));
  if (input.usd !== DEFAULT_INPUT.usd) p.set('usd', String(input.usd));
  if (input.travel !== DEFAULT_INPUT.travel) p.set('travel', String(input.travel));
  p.set('mix', input.mix);
  if (input.mix === 'custom') p.set('ticket', String(input.ticket));
  if (input.value !== 'face') p.set('value', input.value);
  if (input.form !== 'virtual') p.set('form', input.form);
  if (input.year !== 2) p.set('year', String(input.year));
  if (input.mode === 'best' && input.tiers !== 'best') p.set('tiers', input.tiers);
  if (input.mode === 'best' && input.all) p.set('all', '1');
  if (input.mode === 'best' && input.hold > 0) p.set('hold', String(input.hold));
  if (input.mode === 'best' && input.feeMax < FEE_ANY) p.set('fee', String(input.feeMax));
  if (input.mode === 'tiers' && (input.cards.length > 1 || input.cards.some((c) => c.includes(':')))) p.set('cards', input.cards.join(','));
  else if (input.mode !== 'best' && input.card) p.set('card', input.card);
  if (input.mode === 'audit') p.set('tier', String(input.tier));
  return p;
}

// ---------- Cashback ----------

export type BandLine = { from: number; to: number | null; pct: number; amount: number };

/**
 * Monthly cashback for one tier at a given monthly spend, before and after the monthly cap, with the amount earned
 * in each spending band. `gross` is null when there is no published rate.
 */
export function cashbackBreakdown(tier: Tier, spend: number): { gross: number | null; capped: number | null; bands: BandLine[] } {
  const bands: BandLine[] = [];
  let gross: number | null = null;
  if (tier.bands && tier.bands.length) {
    let remaining = spend;
    let floor = 0;
    gross = 0;
    for (const band of tier.bands) {
      const ceiling = band.uptoUsd ?? Infinity;
      const portion = Math.max(0, Math.min(remaining, ceiling - floor));
      const amount = (portion * band.pct) / 100;
      bands.push({ from: floor, to: band.uptoUsd ?? null, pct: band.pct, amount });
      gross += amount;
      remaining -= portion;
      floor = ceiling;
      if (remaining <= 0) break;
    }
  } else if (tier.cashbackPct != null) {
    gross = (spend * tier.cashbackPct) / 100;
    bands.push({ from: 0, to: null, pct: tier.cashbackPct, amount: gross });
  }
  const capped = gross != null && tier.capMonthlyUsd != null ? Math.min(gross, tier.capMonthlyUsd) : gross;
  return { gross, capped, bands };
}

/** Monthly cashback in USD for one tier at a given monthly spend, after the monthly cap. null = no published rate. */
export function monthlyCashback(tier: Tier, spend: number): number | null {
  return cashbackBreakdown(tier, spend).capped;
}

type SmallFee = NonNullable<CardRow['fees']['smallPurchase']>;

/** Whether a purchase of `size` USD pays the small-purchase fee: under the limit, or at or under it when inclusive. */
export const isSmallPurchase = (sp: Pick<SmallFee, 'underUsd' | 'inclusive'>, size: number) =>
  sp.inclusive ? size <= sp.underUsd : size < sp.underUsd;

/** Cashback one purchase of `size` USD loses to a per-purchase cap (e.g. Kolo: at most $1 a purchase). */
export function perPurchaseCut(tier: Tier, maxPerTxUsd: number | null | undefined, size: number): number {
  if (!maxPerTxUsd) return 0;
  const pct = tier.cashbackPct ?? tier.bands?.[0]?.pct ?? null;
  return pct == null ? 0 : Math.max(0, (size * pct) / 100 - maxPerTxUsd);
}

export type PayoutKind = 'cash' | 'major' | 'token' | 'points' | 'unknown';

/** What rewards are paid in, from the card's "Cashback paid in" text (e.g. "USDC", "BTC, daily", "CRO", "Points"). */
export function payoutKind(payout: string | null | undefined): PayoutKind {
  const p = (payout ?? '').trim();
  if (!p) return 'unknown';
  if (/^(USD|USDC|USDT|EUR|stablecoin|cash)/i.test(p)) return 'cash';
  if (/\b(BTC|ETH|bitcoin|ether)\b/i.test(p)) return 'major';
  if (/points?/i.test(p)) return 'points';
  return 'token';
}

/** The share of face value a reward counts for under each valuation. */
export function payoutFactor(kind: PayoutKind, value: CalcInput['value']): number {
  if (value === 'face') return 1;
  if (value === 'cash') return kind === 'cash' ? 1 : 0;
  return { cash: 1, major: 1, token: 0.75, points: 0.5, unknown: 0.75 }[kind];
}

// ---------- Purchases ----------

/** Purchases a year, and how many of them are below a size limit (for small-purchase fees). */
export function purchasesPerYear(input: Pick<CalcInput, 'spend' | 'mix' | 'ticket'>, under?: number): number {
  const yearSpend = input.spend * 12;
  if (yearSpend <= 0) return 0;
  if (input.mix === 'custom') return under == null || input.ticket < under ? yearSpend / input.ticket : 0;
  // Balanced mix: the same share of spending in each purchase size as the $1,000 test basket (20% each).
  return BASKET.filter((b) => under == null || b.usd < under).reduce((s, b) => s + (yearSpend * ((b.usd * b.count) / BASKET_USD)) / b.usd, 0);
}

/** One slice of a year's spending: which currency group, the purchase size, and how much (USD a year). */
export type Segment = { part: 'home' | 'usd' | 'travel'; size: number; spendYear: number };

/** The year's spending as slices: own currency / US dollars online / travel, times the purchase sizes. */
export function buildSegments(input: Pick<CalcInput, 'spend' | 'usd' | 'travel' | 'mix' | 'ticket'>): Segment[] {
  const yearSpend = input.spend * 12;
  const usd = input.usd / 100;
  const travel = input.travel / 100;
  const shares = { home: Math.max(0, 1 - usd - travel), usd, travel };
  const sizes =
    input.mix === 'custom'
      ? [{ size: input.ticket, share: 1 }]
      : BASKET.map((b) => ({ size: b.usd, share: (b.usd * b.count) / BASKET_USD }));
  return (['home', 'usd', 'travel'] as const).flatMap((part) =>
    sizes.map((z) => ({ part, size: z.size, spendYear: yearSpend * shares[part] * z.share }))
  );
}

// ---------- One tier's year ----------

export type SpendPart = {
  key: 'home' | 'usd' | 'travel';
  /** Share of spending, 0 to 1. */
  share: number;
  currency: string | null;
  /** FX % this card charges on it. null = not published. */
  fxPct: number | null;
  /** True when the card does not bill in this currency, so foreign-only fees apply. */
  foreign: boolean;
  /** FX cost in USD a year. */
  fx: number;
};

export type TierResult = {
  tier: Tier;
  index: number;
  offered: boolean;
  /** Cashback earned on ongoing rates, before the cap. */
  gross: number;
  /** Lost to the monthly cap. */
  capCut: number;
  /** Lost to a per-purchase cap (e.g. at most $1 a purchase). */
  txCapCut: number;
  /** Extra from a welcome offer (year 1 only). */
  intro: number;
  /** Taken off for rewards paid in tokens or points (valuation setting). */
  valueCut: number;
  /** Rewards counted: gross - capCut + intro - valueCut. */
  cashback: number;
  bands: BandLine[];
  fee: number;
  /** One-off card or shipping fee (year 1 only). */
  oneTime: number;
  parts: SpendPart[];
  fx: number;
  txPct: number;
  txFlat: number;
  small: number;
  smallCount: number;
  topUp: number;
  /** Per-purchase, small-purchase and top-up fees together. */
  tx: number;
  net: number;
  /** Net as a % of yearly spend. */
  yieldPct: number;
  purchases: number;
  flags: string[];
  /** Which note in `flags` describes the tier's token stake (for its live USD value). -1 = none. */
  stakeFlag: number;
};

/** Live USD value of a tier's token stake. null when there is no stake, no amount or no price. */
export function stakeUsd(tier: Tier, prices: Record<string, number>): number | null {
  const s = tier.stake;
  const p = s?.coingeckoId ? prices[s.coingeckoId] : undefined;
  return s && s.amount != null && p != null ? s.amount * p : null;
}

const mentions = (text: string, token: string) => new RegExp(`\\b${token.replace(/[^A-Za-z0-9]/g, '')}\\b`, 'i').test(text);

/**
 * One tier's year for this spending profile. With `country`, spending at home is in that country's currency and pays
 * the card's FX fee unless the card bills in it; US-dollar spending is free of FX only on cards billed in dollars;
 * other currencies always pay the card's usual FX fee. Foreign-only fees follow the same rule.
 */
export function tierValue(
  card: CardRow,
  tier: Tier,
  input: CalcInput,
  index = 0,
  country?: string | null,
  /** Only these slices of spending go on this card (e.g. one card of a two-card wallet). Default: all of it. */
  only?: Segment[]
): TierResult {
  const flags: string[] = [];
  const segs = only ?? buildSegments(input);
  const yearSpend = segs.reduce((s, g) => s + g.spendYear, 0);
  const monthSpend = yearSpend / 12;
  const offered = !country || tierOffered(tier, country);

  // Rewards
  const month = cashbackBreakdown(tier, monthSpend);
  if (month.gross == null) flags.push('Cashback rate not published');
  const gross = (month.gross ?? 0) * 12;
  // A per-purchase cap first (on each purchase size), then the monthly cap on what is left.
  const maxPerTx = card.cashback.maxPerTxUsd;
  const txCapCut = segs.reduce((s, g) => s + (g.size > 0 ? (g.spendYear / g.size) * perPurchaseCut(tier, maxPerTx, g.size) : 0), 0);
  const afterTx = Math.max(0, (month.gross ?? 0) - txCapCut / 12);
  const cappedMonth = month.gross == null ? 0 : tier.capMonthlyUsd != null ? Math.min(afterTx, tier.capMonthlyUsd) : afterTx;
  const capCut = (afterTx - cappedMonth) * 12;
  let intro = 0;
  const welcome = card.cashback.intro;
  if (input.year === 1 && welcome && index === 0) {
    const months = Math.min((welcome.days / 365) * 12, 12);
    const introMonth = Math.min((monthSpend * welcome.pct) / 100, tier.capMonthlyUsd ?? Infinity);
    intro = Math.max(0, (introMonth - cappedMonth) * months);
  }
  const kind = payoutKind(card.cashback.payout);
  const factor = payoutFactor(kind, input.value);
  if (factor < 1 && kind === 'unknown') flags.push('Reward currency not published');
  const earned = gross - txCapCut - capCut + intro;
  const valueCut = earned * (1 - factor);
  const cashback = earned - valueCut;

  // Plan and one-off fees
  if (tier.feeUsdYear == null) flags.push('Tier price not published');
  const fee = tier.feeUsdYear ?? 0;
  let oneTime = 0;
  if (input.year === 1) {
    if (input.form === 'physical') {
      if (card.fees.physicalCardFeeUsd == null) flags.push('Physical card price not published');
      oneTime = card.fees.physicalCardFeeUsd ?? 0;
    } else {
      oneTime = card.fees.cardFeeUsd ?? 0;
    }
  }

  // FX by currency
  const local = country ? currencyOf(country) : null;
  const partSpend = (k: Segment['part']) => segs.filter((g) => g.part === k).reduce((s, g) => s + g.spendYear, 0);
  const share = (k: Segment['part']) => (yearSpend > 0 ? partSpend(k) / yearSpend : 0);
  const home = country ? homeFx(card, tier, country) : null;
  const other = otherFxPct(card, tier);
  const parts: SpendPart[] = [
    // No country: home spending is in the card's own currency.
    { key: 'home', share: share('home'), currency: local, fxPct: home ? home.pct : 0, foreign: Boolean(country) && !billedIn(card, local, local), fx: 0 },
    { key: 'usd', share: share('usd'), currency: 'USD', fxPct: fxIn(card, tier, 'USD', local), foreign: !billedIn(card, 'USD', local), fx: 0 },
    { key: 'travel', share: share('travel'), currency: null, fxPct: other, foreign: true, fx: 0 }
  ];
  for (const p of parts) p.fx = (partSpend(p.key) * (p.fxPct ?? 0)) / 100;
  if (parts.some((p) => p.share > 0 && p.fxPct == null)) flags.push('FX fee not published');
  if (home && !home.known && home.pct && share('home') > 0) {
    flags.push(`Billing currency not published, so FX is counted on your ${home.currency ?? 'local'} spending too`);
  }
  const fx = parts.reduce((s, p) => s + p.fx, 0);

  // Per-purchase fees
  const count = (g: Segment) => (g.size > 0 ? g.spendYear / g.size : 0);
  const purchases = segs.reduce((s, g) => s + count(g), 0);
  // Each purchase pays the % fee or the card's minimum fee, whichever is more (segment by segment, by purchase size).
  const txPct = card.fees.txMinUsd ? segs.reduce((s, g) => s + count(g) * txFeeUsd(card.fees, g.size), 0) : (yearSpend * card.fees.txPct) / 100;
  const txFlat = card.fees.txFlatUsd * purchases;
  const sp = card.fees.smallPurchase;
  let smallCount = 0;
  if (sp) {
    // Purchases under the limit, in the currencies the fee applies to (all of them, or only foreign ones).
    const foreign = new Set(parts.filter((p) => p.foreign).map((p) => p.key));
    const counted = segs
      .filter((g) => isSmallPurchase(sp, g.size) && (!sp.foreignOnly || foreign.has(g.part)))
      .reduce((s, g) => s + count(g), 0);
    // Some issuers waive the first few small purchases each month (e.g. RedotPay: first 5).
    smallCount = Math.max(0, counted - (sp.freePerMonth ?? 0) * 12);
  }
  const small = sp ? sp.feeUsd * smallCount : 0;

  // Top-up fee: to spend this much and cover the fees, you load (spend + fees) / (1 - top-up %).
  const loadPct = card.fees.topUpPct;
  if (loadPct == null) flags.push('Top-up fee not published');
  const lp = Math.min((loadPct ?? 0) / 100, 0.5);
  const needed = yearSpend + fx + txPct + txFlat + small;
  const topUp = lp > 0 ? (needed * lp) / (1 - lp) : 0;

  const tx = txPct + txFlat + small + topUp;
  const net = cashback - fee - oneTime - fx - tx;

  const req = tier.requirement?.trim();
  let stakeFlag = -1;
  if (req && !req.startsWith('$')) {
    if (/^not published$/i.test(req)) flags.push('How to qualify is not published');
    else {
      flags.push(index === 0 ? req : `Needs: ${req}`);
      // "Hold 300 COCA" already says what to stake: don't repeat it as a second note.
      if (tier.stake && mentions(req, tier.stake.token)) stakeFlag = flags.length - 1;
    }
  }
  if (tier.stake && stakeFlag < 0) {
    const amount = tier.stake.amount != null ? tier.stake.amount.toLocaleString('en-US') : 'some';
    flags.push(`${req?.startsWith('$') ? 'Or hold' : 'Hold'} ${amount} ${tier.stake.token}`);
    stakeFlag = flags.length - 1;
  }
  if (!offered && country) flags.push('Not offered where you live');

  return {
    tier,
    index,
    offered,
    gross,
    capCut,
    txCapCut,
    intro,
    valueCut,
    cashback,
    bands: month.bands.map((b) => ({ ...b, amount: b.amount * 12 })),
    fee,
    oneTime,
    parts,
    fx,
    txPct,
    txFlat,
    small,
    smallCount,
    topUp,
    tx,
    net,
    yieldPct: yearSpend > 0 ? (net / yearSpend) * 100 : 0,
    purchases,
    flags,
    stakeFlag
  };
}

// ---------- Mode 1: best card ----------

/** Tiers shown by default: the entry tier, open tiers, and tiers you can simply pay for. */
/** No limit on the money a visitor will hold (the "Any amount" choice). */
export const HOLD_ANY = 1_000_000_000;
/** The choices for "money you will keep with a card's company", in US dollars. */
export const HOLD_STEPS = [0, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 500000, HOLD_ANY];
/** No limit on card fees (the "Any, if it pays off" choice). */
export const FEE_ANY = 1_000_000_000;
/** The choices for "card fees you will pay a year", in US dollars. */
export const FEE_STEPS = [0, 25, 50, 100, 200, 500, 1000, FEE_ANY];

/**
 * What a tier costs to have in a year: its yearly fee plus the one-off fee to get the card (the physical card's when
 * the visitor wants one). null = the tier's price is not published.
 */
export function tierFeesUsd(card: Pick<CardRow, 'fees'>, tier: Pick<Tier, 'feeUsdYear'>, form: CalcInput['form'] = 'virtual'): number | null {
  if (tier.feeUsdYear == null) return null;
  const once = form === 'physical' ? (card.fees.physicalCardFeeUsd ?? card.fees.cardFeeUsd ?? 0) : (card.fees.cardFeeUsd ?? 0);
  return tier.feeUsdYear + once;
}

/** What one part of a tier's requirement asks for. */
export type Need =
  | { kind: 'ok' }
  | { kind: 'fee' }
  | { kind: 'hold'; usd: number }
  | { kind: 'spend'; usd: number }
  | { kind: 'other' };

const FX_GUESS: Record<string, number> = { '€': 1.1, '£': 1.3 };
/** The first amount of money in a text, in US dollars ("US$50,000", "€200", "$1M", "$15K"). */
function moneyIn(s: string): number | null {
  const m = s.match(/(US\$|\$|€|£)\s?([\d,]+(?:\.\d+)?)\s*(k|m)?\b/i);
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, '')) * (m[3] ? (m[3].toLowerCase() === 'k' ? 1e3 : 1e6) : 1);
  return Number.isFinite(n) ? n * (FX_GUESS[m[1]] ?? 1) : null;
}

/** One clause of a requirement ("$15K in Liquid", "spend $10,000 over 30 days", "30K ETHFI staked"). */
function needOf(clause: string): Need {
  const c = clause.trim().replace(/^(or|then|and)\s+/i, '');
  if (!c) return { kind: 'ok' };
  // Not money held: an ID check, a one-off load, where it can be used, a rule about cashback.
  if (/identity verification|no id check|no kyc|no minimum|one load of|merchants|shipping|cashback only/i.test(c)) return { kind: 'ok' };
  if (/not published|amount shown/i.test(c)) return { kind: 'other' };
  if (/^(US)?(\$|€|£)[\d,.]+\s*(k\b)?\s*(a year|a month|\/\s*(year|month)|per (year|month)|the first year)/i.test(c)) return { kind: 'fee' };
  if (/trading volume|referral|invite|points|\bVIP\b|membership|credit approval/i.test(c)) return { kind: 'other' };
  const usd = moneyIn(c);
  if (usd != null && /\bspend/i.test(c)) return { kind: 'spend', usd };
  if (usd != null && /balance|portfolio|assets|\bhold\b|\block\b|liquid|deposit|staked|average|\bin (USD|ENA)\b|\bof [A-Z]{2,}/i.test(c)) return { kind: 'hold', usd };
  if (/% of it in/i.test(c)) return { kind: 'ok' };
  if (/\b(stake|staked|lock|hold)\b|token/i.test(c)) return { kind: 'other' };
  if (/^(free|every|all members|anyone|no subscription|no id check|no kyc|email|identity verification|new users|card purchases funded with usdt)|residents|kyc/i.test(c)) return { kind: 'ok' };
  return { kind: 'other' };
}

/**
 * A tier's requirement as alternatives, each a list of things all needed. "A, B, C or D" lists alternatives (ether.fi:
 * "$199/year, 5K points a month, $15K in Liquid or 30K ETHFI staked"); without "or", commas, semicolons and "and"
 * join things all needed (Nexo: "$5,000+ portfolio, 1% of it in NEXO"; Hyperbeat: "Hold $10,000 in USD or USD+ and
 * spend $10,000 over a rolling 30 days", where "or USD+" is not a new alternative).
 */
export function tierNeeds(tier: Pick<Tier, 'requirement' | 'stake'>): Need[][] {
  const r = (tier.requirement ?? '').replace(/\([^)]*\)/g, ' ').trim();
  if (!r) return [[tier.stake ? { kind: 'other' } : { kind: 'ok' }]];
  const start = '(?=(?:US)?\\$|€|£|\\d|lock\\b|hold\\b|stake\\b|invite\\b|spend\\b|new users\\b)';
  const orSplit = new RegExp(`\\s+or\\s+${start}`, 'i');
  const alternatives = orSplit.test(r) ? r.split(/,\s+/).flatMap((part) => part.split(orSplit)) : [r];
  return alternatives.map((alt) => alt.split(/;\s*|,\s+|\s+and\s+/i).map(needOf));
}

/**
 * Whether a tier is open to this visitor: within the money they will hold, their monthly spend and, unless they tick
 * "all", asking nothing but money. A starting tier's other conditions (a VIP level, a membership) belong to the card
 * itself and don't hide it; money it asks to hold still counts (Nexo, Krak).
 */
export function tierAllowed(
  tier: Tier,
  index: number,
  input: Pick<CalcInput, 'hold' | 'all' | 'spend'> & Partial<Pick<CalcInput, 'feeMax' | 'form'>>,
  card?: Pick<CardRow, 'fees'>
): boolean {
  if (tier.comingSoon) return false;
  // Within the card fees the visitor will pay (a tier with no published price only when any fee is fine).
  if (card && input.feeMax != null && input.feeMax < FEE_ANY) {
    const fees = tierFeesUsd(card, tier, input.form);
    if (fees == null || fees > input.feeMax) return false;
  }
  return tierNeeds(tier).some((alt) => {
    const held = alt.reduce((s, n) => s + (n.kind === 'hold' ? n.usd : 0), 0);
    if (held > input.hold) return false;
    return alt.every((n) =>
      n.kind === 'spend' ? input.spend >= n.usd : n.kind === 'other' ? input.all || index === 0 : true
    );
  });
}

/** The money a tier asks you to hold on its cheapest route, or 0 (fee or nothing), or null (only non-money routes). */
export function tierHoldUsd(tier: Tier): number | null {
  const routes = tierNeeds(tier).filter((alt) => alt.every((n) => n.kind !== 'other'));
  if (!routes.length) return null;
  return Math.min(...routes.map((alt) => alt.reduce((s, n) => s + (n.kind === 'hold' ? n.usd : 0), 0)));
}

/** The entry tier, and other tiers that are free with nothing to hold or qualify for. */
export function isEntryTier(tier: Tier, index: number): boolean {
  if (tier.comingSoon) return false;
  return index === 0 || (tier.feeUsdYear === 0 && !tier.stake && !tier.requirement);
}

export type CardResult = TierResult & { card: CardRow };

/** Whether a card is offered as a physical card. */
export const hasPhysical = (card: Pick<CardRow, 'forms'>) => card.forms.includes('physical') || card.forms.includes('metal');

/**
 * Best tier per card for this spending profile, sorted by what you keep a year. With a country, tiers only offered
 * elsewhere (e.g. a US-only plan for someone in India) are left out and FX follows that country's currency.
 */
export function rankByValue(cards: CardRow[], input: CalcInput, country?: string | null): CardResult[] {
  return cards
    .map((card) => {
      const options = card.tiers
        .map((t, i) => ({ t, i }))
        .filter(({ t }) => !country || tierOffered(t, country))
        .filter(({ t, i }) => (input.tiers === 'entry' ? isEntryTier(t, i) : tierAllowed(t, i, input, card)))
        .map(({ t, i }) => tierValue(card, t, input, i, country));
      const fallback = card.tiers.find((t) => !country || tierOffered(t, country)) ?? card.tiers[0];
      const best = options.sort((a, b) => b.net - a.net)[0] ?? tierValue(card, fallback, input, card.tiers.indexOf(fallback), country);
      return { ...best, card };
    })
    .sort((a, b) => b.net - a.net);
}

// ---------- Mode 2: tiers of one card ----------

export type BreakEven = {
  from: TierResult;
  to: TierResult;
  /** Monthly spend from which `to` keeps you more than `from`. null = never (up to the search limit). 0 = always. */
  beatsFrom: number | null;
  /** Monthly spend from which `from` is ahead again (e.g. once a cap kicks in). null = it stays ahead. */
  until: number | null;
};

export const BREAK_EVEN_LIMIT = 100_000;

/**
 * Each tier against the one before it: the monthly spend where the dearer tier starts to keep you more money, with
 * all other settings unchanged. Found on a $10 grid, then narrowed down to the dollar.
 */
export function breakEvens(
  card: CardRow,
  input: CalcInput,
  country?: string | null,
  /** Compare each tier with the one before it, or every tier with the entry tier. */
  against: 'previous' | 'entry' = 'previous'
): BreakEven[] {
  const usable = card.tiers.map((t, i) => ({ t, i })).filter(({ t }) => !t.comingSoon && (!country || tierOffered(t, country)));
  const out: BreakEven[] = [];
  for (let k = 1; k < usable.length; k++) {
    const a = against === 'entry' ? usable[0].i : usable[k - 1].i;
    const b = usable[k].i;
    out.push({
      from: tierValue(card, card.tiers[a], input, a, country),
      to: tierValue(card, card.tiers[b], input, b, country),
      ...payoffEdges(card, input, a, b, country)
    });
  }
  return out;
}

/**
 * The monthly spend from which tier `b` keeps you more than tier `a` (beatsFrom), and from which `a` is ahead again
 * (until), with all other settings unchanged. Found on a $10 grid, then narrowed down to the dollar.
 */
export function payoffEdges(
  card: CardRow,
  input: CalcInput,
  a: number,
  b: number,
  country?: string | null
): { beatsFrom: number | null; until: number | null } {
  const at = (i: number, spend: number) => tierValue(card, card.tiers[i], { ...input, spend }, i, country).net;
  const ahead = (s: number) => at(b, s) > at(a, s) + 0.005;
  const edge = (lo: number, hi: number, want: boolean) => {
    // First spend in (lo, hi] where ahead() === want.
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (ahead(mid) === want) hi = mid;
      else lo = mid;
    }
    return hi;
  };
  let beatsFrom: number | null = ahead(0) ? 0 : null;
  let until: number | null = null;
  let prev = 0;
  for (let s = 10; s <= BREAK_EVEN_LIMIT; s += s < 20_000 ? 10 : 100) {
    const now = ahead(s);
    if (beatsFrom == null && now) beatsFrom = edge(prev, s, true);
    else if (beatsFrom != null && until == null && !now) {
      until = edge(prev, s, false);
      break;
    }
    prev = s;
  }
  return { beatsFrom, until };
}

// ---------- Which tier pays off (card page) ----------

/**
 * Tiers that are alternatives for the same people: a card with a separate US or Thailand line-up gets one group per
 * line-up, so a US tier is never weighed against the Global entry tier. Coming-soon tiers are left out.
 */
export function tierGroups(card: CardRow): number[][] {
  const groups = new Map<string, number[]>();
  card.tiers.forEach((t, i) => {
    if (t.comingSoon) return;
    const key = JSON.stringify([t.countries ?? null, t.exceptCountries ?? null]);
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  return [...groups.values()];
}

/**
 * Monthly card spending a tier asks for, read from its published requirement ("spend $10,000 over a rolling 30
 * days"). null = none stated. Only a plain "spend $X" counts, not "or $200 of spending" alternatives.
 */
export function tierMinSpend(tier: Tier): number | null {
  const m = tier.requirement?.match(/\bspend\s+(?:at least\s+)?\$([\d,]+(?:\.\d+)?)\s*(k\b)?/i);
  if (!m || /\bor\s+spend\b/i.test(tier.requirement!)) return null;
  const n = Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * What a tier asks of you beyond its price: holding money or tokens, trading volume, spending, referrals. null when
 * the requirement is only the price ("$109 a year", "$199/year, ... or 30K ETHFI staked" counts the fee route) or
 * says anyone can have it.
 */
export function tierCondition(tier: Tier): string | null {
  const r = tier.requirement?.trim();
  if (!r || /^(US)?\$[\d,.]+\s*(a year|a month|\/\s*year|per year|the first year)/i.test(r) || /^(free|every|all members|anyone|no subscription)/i.test(r)) return null;
  return r;
}

export type TierPayoff = {
  /** Index of the tier this one is weighed against (its group's entry tier). */
  entry: number;
  /** Monthly spend from which it keeps you more than the entry tier, minimum spend included. null = never. */
  from: number | null;
  /** Monthly spend above which the entry tier is ahead again. */
  until: number | null;
  /** Monthly spend the tier asks for, when it states one. */
  minSpend: number | null;
  /** Something the tier asks of you beyond its price (not counted in money). */
  condition: string | null;
  /** True when the tier's price is not published, so no money comparison is possible. */
  unpriced: boolean;
  /** True when this tier's or its starting tier's cashback rate is not published (no comparison either). */
  noRate: boolean;
};

/** Whether a tier has a published cashback rate. */
export const hasRate = (t: Tier) => t.cashbackPct != null || (t.bands?.length ?? 0) > 0;

const payoffInput = (abroadPct: number, spend = 0) => parseCalcInput({ usd: 0, travel: abroadPct, all: true, spend });

/**
 * Every tier against its group's entry tier for one share of spending in other currencies: the monthly spend from
 * which it pays off, with cashback bands and caps, the yearly fee, the tier's own FX fee and the card's other fees all
 * counted. A tier's minimum spend moves its pay-off point up; other conditions are shown, not priced.
 */
export function tierPayoffs(card: CardRow, abroadPct: number): Map<number, TierPayoff> {
  const input = payoffInput(abroadPct);
  const out = new Map<number, TierPayoff>();
  for (const group of tierGroups(card)) {
    if (group.length < 2) continue;
    const e = group[0];
    for (const i of group) {
      const tier = card.tiers[i];
      const unpriced = tier.feeUsdYear == null || card.tiers[e].feeUsdYear == null;
      const noRate = !hasRate(tier) || !hasRate(card.tiers[e]);
      const minSpend = i === e ? null : tierMinSpend(tier);
      let from: number | null = null;
      let until: number | null = null;
      if (i !== e && !unpriced && !noRate) {
        ({ beatsFrom: from, until } = payoffEdges(card, input, e, i));
        if (from != null && minSpend != null) {
          from = Math.max(from, minSpend);
          if (until != null && until <= from) [from, until] = [null, null];
        }
      }
      out.set(i, { entry: e, from, until, minSpend, condition: i === e ? null : tierCondition(tier), unpriced, noRate });
    }
  }
  return out;
}

/** One tier's month at this spend and share abroad (all amounts per month). */
export function tierMonth(card: CardRow, i: number, spend: number, abroadPct: number) {
  const r = tierValue(card, card.tiers[i], payoffInput(abroadPct, spend), i);
  const m = (n: number) => n / 12;
  return { cashback: m(r.cashback), fx: m(r.fx), fee: m(r.fee), other: m(r.tx), net: m(r.net), capCut: m(r.capCut) };
}
