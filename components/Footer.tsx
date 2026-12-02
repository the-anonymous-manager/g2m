import Link from 'next/link';
import { LogoMark } from '@/components/Logo';
import { site, socialLinks, type SocialLink } from '@/lib/site';
import { fmtDate } from '@/lib/format';

// Brand marks for G2M's profiles (24 x 24, one path each, drawn in the text colour).
const ICONS: Record<SocialLink['icon'], string> = {
  x: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z',
  youtube:
    'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  telegram:
    'M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z'
};

type FooterWords ={ about: string; links: { href: string; label: string }[]; label: string; disclaimer: string };

/** `words`: the same footer in another language (its text, links and the date already filled in); English when left out. */
export function Footer({ updated, words }: { updated: string; words?: FooterWords }) {
  return (
    <footer className="site-footer">
      <div className="wrap stack" style={{ gap: 28 }}>
        <div className="footer-grid">
          <div className="stack" style={{ gap: 12, maxWidth: 420 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <LogoMark size={32} id="ftr" />
              <span style={{ fontWeight: 800, letterSpacing: '-0.5px', fontSize: 18 }}>
                G2M <span className="faint" style={{ fontWeight: 500 }}>· Gwei 2 Merchant</span>
              </span>
            </div>
            <p className="muted" style={{ fontSize: 14 }}>
              {words ? words.about : `${site.tagline} ${site.subline} Independent crypto card rankings, built from published card terms.`}
            </p>
            {socialLinks().length > 0 && (
              <div className="footer-social">
                {socialLinks().map((l) => (
                  <a key={l.icon} href={l.href} target="_blank" rel="noopener noreferrer me" aria-label={l.label} title={l.label}>
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                      <path fill="currentColor" d={ICONS[l.icon]} />
                    </svg>
                  </a>
                ))}
              </div>
            )}
          </div>
          <nav aria-label={words?.label ?? 'Footer'} className="footer-links">
            {words ? (
              words.links.map((l) => (
                <Link key={l.href} href={l.href}>
                  {l.label}
                </Link>
              ))
            ) : (
              <>
            <Link href="/cards?country=all">All cards</Link>
            <Link href="/finder">Card finder</Link>
            <Link href="/calculator">Rewards calculator</Link>
            <Link href="/wallet">Wallet builder</Link>
            <Link href="/receipt">Swipe receipt</Link>
            <Link href="/corridors">Corridor finder</Link>
            <Link href="/compare">Compare</Link>
            <Link href="/guides">Guides</Link>
            <Link href="/updates">Updates</Link>
            <Link href="/methodology">Methodology</Link>
            <Link href="/submit">Submit a card</Link>
              </>
            )}
          </nav>
        </div>
        <p className="faint" style={{ fontSize: 13, maxWidth: '90ch' }}>
          {words ? (
            words.disclaimer
          ) : (
            <>
              Not financial advice. Card terms change often, so check the issuer&apos;s site before you apply. Some links may
              earn G2M a referral fee; that never changes a card&apos;s rank. Data last checked {fmtDate(updated)}.
            </>
          )}
        </p>
      </div>
    </footer>
  );
}
