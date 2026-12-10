# G2M · Gwei 2 Merchant (g2m.life)

The crypto card directory: every crypto card ranked on rewards, fees and where it works.
Tagline "Spend your bags better." Sub-line "From on-chain to checkout."

Read `docs/HANDOFF.md` for every decision made so far (brand, research, what is built, open items, v2 ideas).

The owner is not a developer. Explain changes in plain words, do the technical steps yourself,
and confirm what changed on the site (not which files moved).

## Stack

- Next.js 15 App Router, React 19, TypeScript 5.9, Zod. Keep TypeScript on 5.x: Next 15 cannot type-check with TypeScript 7.
- No database. All card data lives in `data/cards.json`; schema in `lib/card-schema.mjs`.
- Hosted on Cloudflare Workers (OpenNext adapter, `npm run cf:build`) from this repo's `main` branch; every push to `main`
  deploys g2m.life. Vercel stopped serving the site on 25 Oct 2026 (its old project can be disconnected).

## Commands

- `npm install` then `npm run dev` (http://localhost:3000)
- `npm run validate` checks `data/cards.json` (run after every data edit)
- `npm run build` runs validate, then the production build. Run it before pushing code changes.

## Editing card data (most requests)

- Once `data/sheet.json` has a sheet id, the Google Sheet is the master copy: an hourly GitHub Action copies it
  into `data/cards.json` and `data/sponsor.json` (see README "Edit cards in the Google Sheet"). Make data edits in
  the sheet (Google Sheets connector), not in the JSON, or the next sync overwrites them. The rules below still apply.
- Without a sheet, edit `data/cards.json` only. Never hard-code card facts in pages or components.
- Use `null` for anything the issuer does not publish. Never guess a fee, rate or country.
- Every change needs a source: add or update an entry in that card's `sources` (label, url, verified date)
  and set `lastChecked` to today (YYYY-MM-DD).
- `coverage.markets` values are only `yes`, `no` or `unknown` for IN, AE, US, GB, EU (checked for every card).
- `coverage.countryList` holds the issuer's own country list when it publishes one: `yes`, `no` and `unclear`
  arrays of ISO codes (e.g. `JP`), and `others` for every country not listed (`no` for a complete list).
  It must agree with `markets`; the validator checks. https://cardmap.org compiles issuer lists
  (see its data-official.js): use the issuer URL it cites as the source, never an aggregator-only list.
- A tier only offered in some countries gets `countries` (e.g. `["TH"]`, `"EEA"` for all 30 EEA countries), or
  `exceptCountries` (e.g. a "Global" tier when the US has its own). Country scores use these.
- `fees.fxByCurrency` (sheet "No-FX currencies", e.g. `USD 0; EUR 0.2`) and `fees.fxHome` ("Billed in your own
  currency") say which spending carries no FX fee; only from issuer sources, else leave empty. `fees.fxPct` stays the
  fee on all other currencies. Country currencies live in `lib/currencies.mjs`.
- Fees: when the issuer publishes its fees and lists no top-up or per-purchase fee, that fee is 0, not empty. Empty
  (not published) only when there is no fee list at all, or a fee is said to apply without the amount.
- Banking features (`ecosystem`; sheet columns "IBAN / bank account" named/shared/none, "Bank payout currencies" a
  number, "Fiat on/off-ramp" both/on/off/none, "Crypto-backed credit" and "Yield on balance" yes/no): issuer sources
  only; empty = not confirmed (scores 0).
- Bank rails ("Banking rails", `bankRails`): `EUR_SEPA in+out (fee or note); SWIFT out ($25)`; `none` = none offered,
  empty = not confirmed. "Bank account for non-residents": yes/no/empty. Issuer sources only.
- ID rules for nomad mode ("KYC eligibility rule", `kycRule`: `residency_id` / `passport_strict` / `both` / empty;
  "Restricted passports", `restrictedPassports`: `US; IR`, `none` = nationality does not matter, empty = not published).
  Issuer sources only. `/cards` and `/finder` use them with "My passport" + "Where I live" (`lib/nomad.ts`).
- "No ID check" (`noIdCheck`, last column): what you can get with no identity verification at all, per the issuer:
  `yes` = the whole card, else the option's name (e.g. SolCard `Virtual card`); empty = ID needed or not stated.
  Shown to visitors as "No KYC" (Akash, 2 Dec 2026; the sheet column keeps its name): a badge on the card page and next to
  the name in the rankings list, a "No KYC" rankings filter and a compare row. Never changes the score.
- Per-purchase limits: "Max cashback per purchase $" (`cashback.maxPerTxUsd`, e.g. Kolo 1); "Small purchase limit
  included" (`fees.smallPurchase.inclusive`: yes = "$1.00 or less", empty = "under $1"); "Free small purchases a month"
  (`fees.smallPurchase.freePerMonth`); "Minimum fee per purchase $" (`fees.txMinUsd`): the least the "Fee on every
  purchase %" can be, e.g. Oobit 1% with a $0.25 minimum (each purchase pays the larger). Scores, calculator and receipt
  all use them.
- "Exchange-rate spread % (measured)" (`fees.fxSpreadPct`, last Cards column): how far the card's own rate on foreign
  purchases sits above the mid-market rate before its FX fee, measured from real app receipts (e.g. Solid 0.6, Akash's
  INR purchases, 29 Nov 2026; KAST "0.1 to 0.2", a range, from two INR purchases on 7 Jul 2026) or an issuer's own
  statement, with a source row. A range is shown as a range and worked out at its middle. The swipe receipt shows it as its own
  line ("measured by G2M"); "Match a real swipe" works it out from the user's app ("from your app"); without a value the
  receipt notes that the card's rate often adds 0.2 to 0.6%. Never used in scores (Akash, 1 Dec 2026).
- Welcome rates ("Intro cashback %" and "Intro offer days", `cashback.intro`): only short published welcome offers on
  the entry tier; the calculator's Year 1 uses them, scores never do.
- Lounges: a perk that mentions a lounge counts as lounge access (rankings filter, finder, wallet, lounge guide), unless it
  says "coming soon" (not live yet) or "at fixed prices" (a pay-per-visit offer such as Visa Airport Companion on Visa Signature cards; `lib/perks.ts`).
- Real card pictures: "Card image" link in the sheet (`image.source`); the sync stores the files in
  `public/card-images/`. Only use issuer press-kit images or ones an issuer sent; never copy from other sites.
- Referral links go in `links.affiliate`; all "Get the card" buttons use `/go/<slug>`, which picks it up.
- "Sign-up bonus" (`signupBonus`) and "Referral code" (`referralCode`), the last two Cards columns: what someone gets
  for joining through G2M's link, in the issuer's own published terms (amount, spend needed, time limit), with a
  source row; and the code to type in the app. Both need a referral link. Shown in a box on the card page, a line on
  the home page tiles, a "Sign-up bonus" rankings filter and a compare row. Never changes a score or rank. Bonuses
  only the referrer gets (e.g. "you get $5 when your friend spends $50") don't count.
- Always word sign-up bonuses and referral offers as "through G2M's link" (Akash, 22 Nov 2026): they only apply to
  people who join through our link or code, so never write "no code needed" or imply anyone gets them. Offers every
  cardholder gets anyway (e.g. a promotion for all Pro members) are not link-only and must not be worded as if they were.
- Time-limited sign-up bonuses (Black Friday, a November welcome offer): "Limited-time bonus" and "Limited-time bonus
  ends" (YYYY-MM-DD), the last two Cards columns (`limitedBonus`). While it runs, the site shows it in place of the
  regular sign-up bonus everywhere, marked "Limited time, until <date>" on the card page; the day after it ends the
  card page drops it and the sync removes it, so the regular bonus (or none) comes back by itself. Pair it with an
  Updates post (Type Offer or Bonus, Ends set) for the details.
- Tier requirements (sheet Tiers "Requirement") are read as money to hold, a fee, a monthly spend or other conditions
  (`tierNeeds` in `lib/calc.ts`): write them as "$2,000 average balance over 30 days", "$199/year", "Lock $2,000 in
  ENA", "Hold $10,000 in USD and spend $10,000 over 30 days", alternatives as "A, B or C". The wallet builder and the
  calculator use a tier only within "Money you will keep with a card company" (default nothing); trading volume,
  points, invites and token-count stakes need the "Also include tiers..." box.
- Scores and ranks are computed (`lib/score.ts`). Never edit a rank or score by hand, and never change
  a card's position because of a referral deal.
- Run `npm run validate` and fix every error before committing.
- Home page top spot: the sheet's Sponsor tab (Card ID, Start, End as YYYY-MM-DD, Type), synced to `data/sponsor.json`.
  Type "Featured" (or empty) = paid: needs both dates, shown with a visible "Sponsored" note (paid placements must
  always be disclosed). Type "Our pick" = Akash's own choice, nobody paid: no "Sponsored" note, dates optional
  (none = always). Never mark an unpaid card as Featured. Empty row = the top-ranked card. Never changes a score or rank.
- Our picks (home page, 3 slots): the sheet's Picks tab (Slot 1-3, Card ID, Type "Our pick"/"Featured", Why, Start,
  End; Featured = paid, needs both dates, shows "Sponsored"), synced to `data/picks.json` (`lib/picks.ts`).
  Card issuers ask for a spot on its own page, `/book` (`/de/book` ...; "Book a spot" under the picks and "Book this spot"
  on the top card, which adds `?spot=top`; `components/BookPage.tsx` + `BookSpotForm.tsx`, words in `lib/i18n/ui/book/`): card, spot, monthly budget, months, start, company, company website, Telegram and email (all three required). It posts to `/api/book`,
  is saved in the D1 table `booking` (`lib/bookings.ts`, 1 a week per person: same connection, email or Telegram; `lib/formLimit.ts`) and listed on `/stats`. A request never
  goes live by itself: Akash replies, then adds it to the Picks or Sponsor tab.
  Unbooked slots show cards listed in the last 30 days as "New on G2M", then the automatic picks (top ranked, best no
  annual fee, best non-custodial). Never changes a score or rank.
- Updates (header link "Updates", `/updates`, `/de/updates` ...): card news, offers and sign-up bonuses Akash writes in
  the sheet's Updates tab (Date, Title, Card ID, Type News/Offer/Bonus, Summary, Full text, Ends, Source link,
  Sponsored), synced to `data/updates.json` (`lib/updates.ts`, `components/UpdatesView.tsx`), each with its own page
  and an RSS feed (`/updates/feed.xml`). A post with a Card ID shows that card's "Get the card" (`/go/<slug>`, the
  referral link), bonus and code. Paid posts (Sponsored "yes") always show "Sponsored". Posts never change a score or
  rank. "Full text" takes paragraphs (blank line), "- " lists, "## "/"### " headings, **bold** and
  [link text](https://... or /cards/kast). Their text is translated in `data/i18n` like other sheet text (`npm run i18n:missing` lists it, split by
  paragraph); a post gets its own page in a language once its title and summary are translated, until then that
  language's list shows it in English and links to the English post. Only state facts from the issuer; add a source link.
- Closed cards (the issuer stopped the card): put the day it stopped in "Closed on" (YYYY-MM-DD, last Cards column,
  `closed`), with a source row and an Updates post (Akash, 25 Nov 2026: "keep mexc with closed"). The card keeps its
  page, marked "Closed" with cards to use instead, but leaves the rankings, country scores, tools, compare, guides and
  sponsored spots; its "Get the card" link, alternatives, referral-code and "X vs Y" addresses go to its page. Never
  delete a closed card's row.
- New cards: nothing to date. The sync sets `addedOn` to the day a Card ID first reaches the site and keeps it after
  (no sheet column). Without a sheet, set `addedOn` (YYYY-MM-DD) in `data/cards.json` when listing a card.

## Brand

- Rose gold metal on pearl (light) or obsidian (dark). Tokens at the top of `app/globals.css`.
- Fonts: Inter Tight (UI), Roboto Mono (labels and data).
- Logo: "Coin x Card" mark in `components/Logo.tsx`; files in `public/brand/`.
- Copy style: plain, short sentences, no hype, no "#1" claims.
- Say "non-custodial", never "self-custodial", to visitors (Akash's call, 4 Nov 2026). The sheet's Custody column still
  holds the internal value `self-custodial`; it is shown as "Non-custodial". Write "non-custodial" in summaries, pros and notes.

## Map

- Two root layouts: English pages live in `app/(en)/` (the group name is not in the address), the other languages in
  `app/[lang]/` with their own `<html lang dir>`; both use `components/SiteDocument.tsx`. Addresses that match nothing
  get `app/global-not-found.tsx`.
- `app/(en)/` pages: home, `/updates` and `/updates/[slug]` (card news, from the sheet), `/cards`, `/cards/[slug]`, `/cards/[slug]/alternatives` (`lib/alternatives.ts`), `/cards/[slug]/referral-code` (`lib/referral.ts`), `/compare`, `/compare/[pair]` ("a-vs-b" SEO pages, `lib/verdict.ts`), `/guides` (country and topic guides, `lib/guides.ts`), `/finder`, `/calculator`, `/methodology`, `/submit`
- Guides, "X vs Y", alternatives and referral-code pages are built ahead of time at each deploy (`generateStaticParams`,
  served from static files, see `open-next.config.ts`): they must not read cookies, headers or the time of the request.
- Other languages (`lib/i18n/`): German, French, Spanish, Polish, Turkish, Russian, Arabic (right to left) and
  Traditional Chinese (Hong Kong) at `/de`, `/fr`, `/es`, `/pl`, `/tr`, `/ru`, `/ar`, `/zh-hk`. Each has a home page
  (`app/[lang]`), card pages (`/de/cards/kast`, plus `/alternatives` and `/referral-code`), the compare tool (`/de/compare`), the calculator (`/de/calculator`), the finder (`/de/finder`), the wallet builder, swipe receipt and corridor finder (`/de/wallet`, `/de/receipt`, `/de/corridors`), the submit form (`/de/submit`), "X vs Y"
  (`/de/compare/a-vs-b`), guides (`/de/guides`, `/de/guides/<topic>`, the fees guide `/de/guides/crypto-card-fees-explained` with its text in
  `lib/i18n/fees/<code>.ts` and numbers from `lib/feesGuide.ts`), country pages (`/de/best-crypto-cards/germany`)
  and `/de/methodology`. Every word comes from that language's dictionary (`lib/i18n/dict/<code>.ts`, same keys as
  `en.ts`) and every value from the card data; numbers, money, dates and country names come from Intl. Text typed in
  the sheet (summary, pros, cons, bonus, and the card page's coverage, cashback, fee, perk and tier notes) and the guide text are translated in `data/i18n/<code>.json` (exact English
  text → translation; `lib/i18n/notes.ts`). After a sheet edit changes that text, run `npm run i18n:missing` and add
  the new lines to all eight files (keep every number as in the English); until then the page shows the English,
  marked as English. Amounts in translations stay English-style ("$2,000") so numbers can be checked; `localAmounts`
  rewrites them per language. Never put English sheet text in a translated title or description. A new label needs a line in
  all nine dictionary files. The header's language menu (`components/LanguageMenu.tsx`) maps each page to its
  translation with `pathIn` in `locales.ts`: a new translated page type needs a line there.
- Interactive tools in other languages ("whole site in each language", Akash 11 Nov 2026, in stages): the words of a
  tool live in a language pack, `lib/i18n/ui/<code>.ts` (same keys as `en.ts`, sent to the browser, one language per
  page); numbers and country names come from `intlFmt` (`lib/i18n/clientFormat.tsx`), with country names passed down
  from the server so the server HTML and the browser agree. Components take `ui`/`tag`/`prefix` props and stay exactly
  as before in English when left out. Done: the rankings table (`/de/cards`) and the full card page (`/de/cards/kast`,
  one component for every language: `components/CardReview.tsx`, words in `lib/i18n/ui/card/<code>.ts`) and the compare
  tool (`/de/compare`, `components/CompareClient.tsx` + `compareRows.tsx`, words in `lib/i18n/ui/compare/<code>.ts`; the
  sheet text it shows is translated on the server in `app/[lang]/compare/page.tsx`) and the rewards calculator (`/de/calculator`,
  `components/CalculatorClient.tsx` + `calcText.tsx`, words in `lib/i18n/ui/calc/<code>.ts`; `lib/calc.ts` still writes its
  notes in English and `noteText` swaps in the translation, so a new calc note needs a line there and in every pack)
  and the card finder (`/de/finder`, `components/FinderClient.tsx`, words in `lib/i18n/ui/finder/<code>.ts`; `lib/finder.ts`
  gives each pick's reasons as facts (`Why`), worded by `whyEn` in English and `whyText` in other languages, so a new
  reason needs both and a line in every pack), and the wallet builder, swipe receipt and corridor finder (words in
  `lib/i18n/ui/wallet|receipt|corridor/<code>.ts`; `lib/combo.ts` `sliceParts` and `lib/swipe.ts` line `vars` and
  `noteParts` give facts that each language words; the corridor finder's bank rail fee notes are translated in
  data/i18n like other sheet text). The receipt picture (`/receipt/image`) stays English: its font has no Arabic or
  Chinese letters. The submit form's words are in `lib/i18n/ui/submit/<code>.ts`. Every submission is saved
  (`/api/submit`, D1 table `submission`, `lib/submissions.ts`; a link (new card's website, or the page that shows a fix), email and
  Telegram are required, 1 a week per person, `lib/formLimit.ts`) and listed on `/stats` under "Card
  submissions"; the sender also gets the message as an English email they can send or copy. The whole site is now in every language. Translated pages use the English header and footer
  (`components/Header.tsx`, `Footer.tsx` with `words`; filled in `components/IntlFrame.tsx` from `lib/i18n/chrome.ts`): same
  links in the same order, so a new header or footer link needs its word in chrome.ts too. Header link names are
  kept short so each language fits one row at 1,200 px like English. Arabic pages switch off letter spacing in page
  content (it pulls Arabic letters apart). To add a language: `LOCALES` in `locales.ts`, a `chrome.ts`
  entry, a dictionary file, and its line in `dict/index.ts`.
- `app/go/[slug]` outbound redirect with UTM tags; `/stats` (private) counts only people: crawler hits are stored as
  `auto:<event>` (`isAutomated` in `lib/stats/server.ts`)
- `components/` UI, `lib/` logic (score, table engine, calculator, finder, regions), `middleware.ts` geo cookie
- `components/motion/` hero glyph field, scroll reveals, tilt; all off under reduced motion (no custom cursor)
- Settings via env vars, see `.env.example` and `README.md`
- SEO: every page's metadata goes through `lib/site.ts`: `metaDescription()` (fits Google's ~160 characters, ~80 for
  Chinese, cutting at a sentence), `metaTitle()` (drops " · G2M" when the title is long) and `shareMeta()` (share
  previews with og:locale from the address). A new page needs all three plus `alternates` with `languageLinks`.
- Bing: each deploy sends new and changed sitemap pages to IndexNow (`scripts/indexnow.mjs`, key file in `public/`).
