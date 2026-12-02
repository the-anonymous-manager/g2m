import { NextResponse, type NextRequest } from 'next/server';
import { REGION_COOKIE } from '@/lib/regions';
import updates from '@/data/updates.json';

const UPDATE_SLUGS: string[] = (updates as { slug: string }[]).map((u) => u.slug);

/**
 * A cut-off Updates address (e.g. from a search result or a chat app that shortened it) goes to the one post it can
 * mean: keep the part up to the first character a post address can't have, then accept it if it is the start of
 * exactly one post's address. Updates pages are built ahead of time, so this can't happen on the page itself.
 */
function fullUpdatePath(pathname: string): string | null {
  const m = pathname.match(/^(\/[a-z]{2}(?:-[a-z]{2})?)?\/updates\/([^/]+)\/?$/);
  if (!m) return null;
  let s = m[2];
  try {
    s = decodeURIComponent(s);
  } catch {
    // keep it as it came
  }
  const start = s.toLowerCase().match(/^[a-z0-9-]*/)![0].replace(/-+$/, '');
  if (start.length < 12 || UPDATE_SLUGS.includes(m[2])) return null;
  const matches = UPDATE_SLUGS.filter((slug) => slug.startsWith(start));
  return matches.length === 1 ? `${m[1] ?? ''}/updates/${matches[0]}` : null;
}

// Reads the visitor's country from the host's geo header and stores it in a cookie,
// so the site can default to cards available where they live.
// Vercel sends x-vercel-ip-country, Cloudflare sends cf-ipcountry, Netlify sends x-country.
// It is refreshed on every page load, so travelling or switching a VPN takes effect at once.
export function middleware(req: NextRequest) {
  const full = fullUpdatePath(req.nextUrl.pathname);
  if (full) {
    const url = req.nextUrl.clone();
    url.pathname = full;
    return NextResponse.redirect(url, 308);
  }
  const res = NextResponse.next();
  const country = (
    req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || req.headers.get('x-country') || ''
  ).toUpperCase();
  if (/^[A-Z]{2}$/.test(country) && country !== 'XX' && req.cookies.get(REGION_COOKIE)?.value !== country) {
    res.cookies.set(REGION_COOKIE, country, {
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
      sameSite: 'lax',
      secure: req.nextUrl.protocol === 'https:'
    });
  }
  return res;
}

export const config = {
  // Pages only: skip static files, images, the API-style /go redirects and metadata files.
  matcher: ['/((?!_next/|go/|api/|favicon|icon|apple-icon|opengraph-image|robots.txt|sitemap.xml|.*\\..*).*)']
};
