import {
  checkPasscode,
  clearFailures,
  COOKIE,
  COOKIE_MAX_AGE,
  isLockedOut,
  newSession,
  recordFailure
} from '@/lib/server/catadmanSpAccess'
import { NextResponse, type NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'

const clientIp = (request: NextRequest) =>
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
  request.headers.get('x-real-ip') ||
  'unknown'

/** POST { code } -> sets the session cookie when the passcode is right. */
export async function POST(request: NextRequest) {
  const ip = clientIp(request)
  if (isLockedOut(ip)) {
    return NextResponse.json(
      { error: 'Too many wrong tries. Please wait 15 minutes.' },
      { status: 429 }
    )
  }

  const body = await request.json().catch(() => ({}))
  const code = typeof body?.code === 'string' ? body.code : ''
  if (!checkPasscode(code)) {
    recordFailure(ip)
    // A small delay makes guessing slower.
    await new Promise((r) => setTimeout(r, 600))
    return NextResponse.json({ error: 'Wrong passcode.' }, { status: 401 })
  }

  clearFailures(ip)
  const res = NextResponse.json({ ok: true })
  res.cookies.set(COOKIE, newSession(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: COOKIE_MAX_AGE
  })
  return res
}

/** DELETE -> signs out. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.set(COOKIE, '', { path: '/', maxAge: 0 })
  return res
}
