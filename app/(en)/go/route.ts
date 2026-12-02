import { NextResponse, type NextRequest } from 'next/server';

// "/go" with no card after it (a link cut short, or someone trimming the address) goes to the rankings.
export function GET(req: NextRequest) {
  return NextResponse.redirect(new URL('/cards', req.url), 308);
}
