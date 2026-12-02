'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { intlHome, localeOfPath } from '@/lib/i18n/locales';
import { CHROME } from '@/lib/i18n/chrome';
import { Eyebrow } from '@/components/bits';
import { NotFoundTracker } from '@/components/PageTracker';

/** The 404 message, in the language of the address (/de/... in German), else in English. */
export function NotFoundBody() {
  const pathname = usePathname();
  const locale = localeOfPath(pathname);
  const missing = locale ? null : unlistedCard(pathname);
  const t = locale ? CHROME[locale.code] : null;
  useEffect(() => {
    if (locale) document.documentElement.lang = locale.tag;
  }, [locale]);
  return (
    <div className="wrap section stack" style={{ gap: 16, alignItems: 'flex-start', minHeight: '50vh' }} lang={locale?.tag} dir={locale?.dir}>
      <NotFoundTracker />
      <Eyebrow>404</Eyebrow>
      {locale && t ? (
        <>
          <h1 className="h2">{t.notFound}</h1>
          <Link href={intlHome(locale)} className="btn btn-metal">
            {t.ranking}
          </Link>
        </>
      ) : missing ? (
        <>
          <h1 className="h2">G2M doesn&apos;t list {missing} yet</h1>
          <p className="lead">If it&apos;s a crypto card, send it in and we&apos;ll add it once we&apos;ve checked its published terms.</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/submit" className="btn btn-metal">
              Submit a card
            </Link>
            <Link href="/cards" className="btn">
              See all cards
            </Link>
          </div>
        </>
      ) : (
        <>
          <h1 className="h2">This page isn&apos;t in the directory</h1>
          <p className="lead">The card or page may have moved. The full rankings are a good place to start.</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/cards" className="btn btn-metal">
              See all cards
            </Link>
            <Link href="/" className="btn">
              Home
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

/** "/cards/bitpanda" → "Bitpanda": the card a visitor looked for that G2M doesn't list (cards that exist never get here). */
function unlistedCard(pathname: string | null): string | null {
  const m = pathname?.match(/^\/cards\/([a-z0-9-]{2,40})\/?$/i);
  if (!m) return null;
  return m[1]
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}
