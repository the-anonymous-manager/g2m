'use client';

import { useState } from 'react';
import { track } from '@/lib/analytics';
import { fillNodes } from '@/lib/i18n/clientFormat';
import { submitEn } from '@/lib/i18n/ui/submit/en';

type Kind = 'new' | 'fix';

/**
 * Sends the submission to G2M, where it is saved and listed on /stats (app/(en)/api/submit). The sender also gets
 * the same message as an email they can send or copy, in English for G2M; if saving fails, that email is the way.
 * `words`: another language's pack (English when left out).
 */
export function SubmitForm({
  email,
  cards,
  initialCard,
  words = submitEn
}: {
  email: string;
  cards: { slug: string; name: string }[];
  initialCard: string;
  words?: typeof submitEn;
}) {
  const w = words;
  const [kind, setKind] = useState<Kind>(initialCard ? 'fix' : 'new');
  const [card, setCard] = useState(initialCard);
  const [name, setName] = useState('');
  const [site, setSite] = useState('');
  const [replyEmail, setReplyEmail] = useState('');
  const [telegram, setTelegram] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [ready, setReady] = useState<{ subject: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [trap, setTrap] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (status === 'sending') return;
    setError('');
    if (kind === 'new' && !name.trim()) return setError(w.errName);
    if (kind === 'fix' && !card) return setError(w.errCard);
    // A link, an email and a Telegram username are always needed (Akash, 7 Dec 2026).
    if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(site.trim())) return setError(w.errSite);
    if (details.trim().length < 10) return setError(w.errDetails);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyEmail.trim())) return setError(w.errEmail);
    const tg = telegram.trim().replace(/^(?:https?:\/\/)?(?:t\.me\/|telegram\.me\/)?@?/i, '');
    if (!/^[A-Za-z0-9_]{5,32}$/.test(tg)) return setError(w.errTelegram);
    const cardName = kind === 'fix' ? cards.find((c) => c.slug === card)?.name ?? card : name.trim();
    const subject = kind === 'new' ? `New card for G2M: ${cardName}` : `Correction for ${cardName}`;
    const body = [
      kind === 'new' ? `Card: ${cardName}` : `Card: ${cardName} (g2m.life/cards/${card})`,
      kind === 'new' ? `Website: ${site.trim()}` : `Link: ${site.trim()}`,
      `Email: ${replyEmail.trim()}`,
      `Telegram: @${tg}`,
      '',
      details.trim()
    ]
      .filter((l) => l !== null)
      .join('\n');
    setStatus('sending');
    let saved = false;
    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          card,
          name: name.trim(),
          site: site.trim(),
          email: replyEmail.trim(),
          telegram: tg,
          details: details.trim(),
          lang: /^\/([a-z]{2}(?:-[a-z]{2})?)\/submit/.exec(location.pathname)?.[1] ?? 'en',
          website: trap
        })
      });
      saved = res.ok;
      if (res.status === 429) setError(w.errLimit);
    } catch {
      saved = false;
    }
    setStatus(saved ? 'sent' : 'failed');
    setReady({ subject, body });
    track('Submit', { kind, saved });
  };

  const copy = async () => {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(`To: ${email}\nSubject: ${ready.subject}\n\n${ready.body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <form className="panel panel-pad stack" style={{ gap: 16 }} onSubmit={submit} noValidate>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="radiogroup" aria-label={w.kindAria}>
          <button type="button" role="radio" aria-checked={kind === 'new'} className={`chip ${kind === 'new' ? 'is-on' : ''}`} onClick={() => setKind('new')}>
            {w.kindNew}
          </button>
          <button type="button" role="radio" aria-checked={kind === 'fix'} className={`chip ${kind === 'fix' ? 'is-on' : ''}`} onClick={() => setKind('fix')}>
            {w.kindFix}
          </button>
        </div>

        {kind === 'new' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <div className="field">
              <label className="field-label" htmlFor="s-name">
                {w.name}
              </label>
              <input id="s-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="s-site">
                {w.site}
              </label>
              <input id="s-site" className="input" type="url" placeholder="https://" value={site} onChange={(e) => setSite(e.target.value)} maxLength={200} />
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <div className="field">
              <label className="field-label" htmlFor="s-card">
                {w.card}
              </label>
              <select id="s-card" className="select" value={card} onChange={(e) => setCard(e.target.value)}>
                <option value="">{w.pickCard}</option>
                {cards.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="s-link">
                {w.siteFix}
              </label>
              <input id="s-link" className="input" type="url" placeholder="https://" value={site} onChange={(e) => setSite(e.target.value)} maxLength={200} />
            </div>
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor="s-details">
            {kind === 'new' ? w.detailsNew : w.detailsFix}
          </label>
          <textarea id="s-details" className="textarea" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={3000} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div className="field">
            <label className="field-label" htmlFor="s-email">
              {w.email}
            </label>
            <input id="s-email" className="input" type="email" autoComplete="email" value={replyEmail} onChange={(e) => setReplyEmail(e.target.value)} maxLength={120} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="s-telegram">
              {w.telegram}
            </label>
            <div className="book-money">
              <span aria-hidden="true">@</span>
              <input
                id="s-telegram"
                className="input"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={telegram}
                onChange={(e) => setTelegram(e.target.value)}
                maxLength={80}
              />
            </div>
          </div>
        </div>
        <p className="faint" style={{ fontSize: 13, margin: '-6px 0 0' }}>
          {w.weekly}
        </p>
        {/* Hidden from people; bots that fill in every field give themselves away. */}
        <div aria-hidden="true" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap', opacity: 0 }}>
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </label>
        </div>
        {error ? (
          <p role="alert" style={{ color: 'var(--bad)', fontSize: 14 }}>
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-metal" style={{ alignSelf: 'flex-start' }} disabled={status === 'sending'}>
          {status === 'sending' ? w.sending : w.prepare}
        </button>
      </form>

      {ready ? (
        <div className="panel panel-pad stack" style={{ gap: 12 }} aria-live="polite">
          <h2 className="h3">{status === 'sent' ? w.sent : w.ready}</h2>
          {status === 'sent' ? <p className="muted">{w.sentText}</p> : null}
          <p className="muted">{fillNodes(status === 'sent' ? w.copyTo : w.sendTo, { email: <b style={{ color: 'var(--text)', userSelect: 'all' }}>{email}</b> })}</p>
          {w.englishNote ? (
            <p className="faint" style={{ fontSize: 13, margin: 0 }}>
              {w.englishNote}
            </p>
          ) : null}
          <pre className="mono" style={{ whiteSpace: 'pre-wrap', background: 'var(--surface-2)', padding: 14, borderRadius: 12, fontSize: 13, margin: 0, overflowWrap: 'anywhere' }}>
            {`Subject: ${ready.subject}\n\n${ready.body}`}
          </pre>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a className="btn btn-sm btn-metal" href={`mailto:${email}?subject=${encodeURIComponent(ready.subject)}&body=${encodeURIComponent(ready.body)}`}>
              {w.openEmail}
            </a>
            <button type="button" className="btn btn-sm" onClick={copy}>
              {copied ? w.copied : w.copy}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
