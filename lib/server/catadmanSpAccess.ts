import { createHmac, timingSafeEqual } from 'crypto'
import { createClient } from '@supabase/supabase-js'

/**
 * Passcode gate for the public /catadman-sp page (server only).
 *
 * The page has no Google sign-in: whoever knows the passcode can see the
 * barangay's voters and change their SP. A correct passcode sets an httpOnly
 * cookie holding an HMAC of the passcode, so changing the passcode (env
 * CATADMAN_SP_PASSCODE) signs everyone out.
 */
export const BARANGAY = 'CATADMAN-MANABAY'
export const TOWN = 'OZAMIZ CITY'
export const COOKIE = 'catadman_sp'
export const COOKIE_MAX_AGE = 60 * 60 * 12 // 12 hours

const passcode = () => process.env.CATADMAN_SP_PASSCODE || '823912'

const sessionToken = () => {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set')
  return createHmac('sha256', secret)
    .update(`catadman-sp:${passcode()}`)
    .digest('hex')
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export const checkPasscode = (code: string) => same(code.trim(), passcode())
export const newSession = () => sessionToken()
export const isValidSession = (cookie: string | undefined) =>
  !!cookie && same(cookie, sessionToken())

// Basic brute-force brake: 8 wrong codes per IP per 15 minutes. In memory,
// so it is per server instance — a speed bump, not a lock.
const failures = new Map<string, { count: number; until: number }>()
const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 8

export const isLockedOut = (ip: string) => {
  const f = failures.get(ip)
  if (!f) return false
  if (Date.now() > f.until) {
    failures.delete(ip)
    return false
  }
  return f.count >= MAX_FAILURES
}

export const recordFailure = (ip: string) => {
  const f = failures.get(ip)
  if (!f || Date.now() > f.until) {
    failures.set(ip, { count: 1, until: Date.now() + WINDOW_MS })
  } else {
    f.count += 1
  }
}

export const clearFailures = (ip: string) => failures.delete(ip)

/** public.adm_service_providers lives in the ADM project (server-only keys). */
export function getAdmClient() {
  const url = process.env.ADM_SUPABASE_URL
  const key = process.env.ADM_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new Error('ADM_SUPABASE_URL / ADM_SUPABASE_ANON_KEY are not set')
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
}

type AdmProvider = {
  id: number
  barangay: string | null
  firstname: string | null
  middlename: string | null
  lastname: string | null
  replacement_firstname: string | null
  replacement_middlename: string | null
  replacement_lastname: string | null
}

export const ADM_COLUMNS =
  'id, barangay, firstname, middlename, lastname, replacement_firstname, replacement_middlename, replacement_lastname'

/** "LASTNAME, FIRSTNAME MIDDLENAME", the same format as the SP Guide printable. */
const formatName = (last?: string | null, first?: string | null, middle?: string | null) => {
  const rest = [first?.trim(), middle?.trim()].filter(Boolean).join(' ')
  return [last?.trim(), rest].filter(Boolean).join(', ')
}

/** The replacement SP's name when the SP was replaced, else the SP's own. */
export const spName = (p: AdmProvider) =>
  formatName(p.replacement_lastname, p.replacement_firstname, p.replacement_middlename) ||
  formatName(p.lastname, p.firstname, p.middlename) ||
  `SP #${p.id}`

export type { AdmProvider }
