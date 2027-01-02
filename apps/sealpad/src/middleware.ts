import { NextResponse, type NextRequest } from 'next/server';
import { Limiter, visitor } from '@/server/limit';

const MINUTE = 60_000;
const reads = new Limiter(300, MINUTE);
const solana = new Limiter(150, MINUTE);
const writes = new Limiter(30, 60 * MINUTE);

/** Rate limits for /api. Fly sets fly-client-ip itself, so a visitor cannot fake it; elsewhere there is no limit. */
export function middleware(req: NextRequest) {
  const ip = req.headers.get('fly-client-ip');
  if (!ip) return NextResponse.next();
  const limiter =
    req.method === 'GET' || req.method === 'HEAD'
      ? reads
      : req.nextUrl.pathname.startsWith('/api/rpc/')
        ? solana
        : writes;
  const wait = limiter.take(visitor(ip));
  if (!wait) return NextResponse.next();
  return NextResponse.json(
    { error: 'Too many requests. Wait a little and try again.' },
    { status: 429, headers: { 'retry-after': String(wait) } },
  );
}

export const config = { matcher: '/api/:path*' };
