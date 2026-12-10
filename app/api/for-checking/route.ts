import { isOwner } from '@/lib/constants'
import { getSupabaseAdmin } from '@/lib/supabase/admin'
import { NextResponse, type NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Families marked "for checking" (asenso.families.for_checking).
 *
 * The AR (Ozamiz, Prov, Cong) PDFs leave these families out while /reports
 * counts them. Here the owner looks at each one and clears the mark.
 *
 * Owner only (OWNER_EMAILS). Only families.for_checking is ever written.
 */

type Admin = ReturnType<typeof getSupabaseAdmin>

async function requireOwner(request: NextRequest, admin: Admin) {
  const token = request.headers
    .get('authorization')
    ?.replace(/^Bearer\s+/i, '')
  if (!token) return false
  const { data, error } = await admin.auth.getUser(token)
  return !error && isOwner(data.user?.email)
}

type Member = {
  id: number
  fullname: string | null
  relation: string | null
  voter_id: number | null
  is_ap_member: boolean | null
}

type FamilyRow = {
  id: number
  household_id: number
  husband_id: number | null
  husband_name: string | null
  is_husband_ap_member: boolean | null
  wife_id: number | null
  wife_name: string | null
  is_wife_ap_member: boolean | null
  all_nr: boolean | null
  family_members: Member[] | null
  households: {
    name: string | null
    address: string | null
    barangay: string | null
    purok: string | null
    location_id: number | null
    service_providers: { name: string | null } | null
  }
}

const COLUMNS =
  'id, household_id, husband_id, husband_name, is_husband_ap_member, ' +
  'wife_id, wife_name, is_wife_ap_member, all_nr, ' +
  'family_members(id, fullname, relation, voter_id, is_ap_member), ' +
  'households!inner(name, address, barangay, purok, location_id, service_providers(name))'

async function loadItems(admin: Admin) {
  const rows: FamilyRow[] = []
  // Supabase returns at most 1000 rows per request.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from('families')
      .select(COLUMNS)
      .eq('for_checking', true)
      .order('id')
      .range(from, from + 999)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as FamilyRow[]))
    if (!data || data.length < 1000) break
  }

  return rows.map((f) => {
    const members = [...(f.family_members ?? [])].sort((a, b) => a.id - b.id)
    const head =
      f.husband_name?.trim() ||
      f.wife_name?.trim() ||
      members.find((m) => m.fullname)?.fullname ||
      '(no name)'
    const people = [
      ...(f.husband_name
        ? [
            {
              name: f.husband_name,
              role: 'Husband',
              registered: !!f.husband_id,
              ap: f.is_husband_ap_member === true
            }
          ]
        : []),
      ...(f.wife_name
        ? [
            {
              name: f.wife_name,
              role: 'Wife',
              registered: !!f.wife_id,
              ap: f.is_wife_ap_member === true
            }
          ]
        : []),
      ...members
        .filter((m) => m.fullname)
        .map((m) => ({
          name: m.fullname as string,
          role: m.relation || 'Member',
          registered: !!m.voter_id,
          ap: m.is_ap_member === true
        }))
    ]
    return {
      id: f.id,
      household_id: f.household_id,
      household: f.households.name,
      town: f.households.address ?? '',
      barangay: f.households.barangay ?? '',
      purok: f.households.purok,
      location_id: f.households.location_id,
      sp: f.households.service_providers?.name ?? null,
      all_nr: f.all_nr === true,
      head,
      people,
      // Same rule as the AR PDFs: husband, wife or any member is AP.
      has_ap:
        f.is_husband_ap_member === true ||
        f.is_wife_ap_member === true ||
        members.some((m) => m.is_ap_member === true)
    }
  })
}

export async function GET(request: NextRequest) {
  try {
    const admin = getSupabaseAdmin()
    if (!(await requireOwner(request, admin))) {
      return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
    }
    return NextResponse.json({ items: await loadItems(admin) })
  } catch (error) {
    console.error('for-checking GET failed', error)
    return NextResponse.json(
      { error: (error as Error).message || 'Server error' },
      { status: 500 }
    )
  }
}

/** Body: { ids, for_checking }. false clears the mark; true puts it back (Undo). */
export async function POST(request: NextRequest) {
  try {
    const admin = getSupabaseAdmin()
    if (!(await requireOwner(request, admin))) {
      return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
    }
    const body = (await request.json().catch(() => null)) as {
      ids?: unknown
      for_checking?: unknown
    } | null
    const ids = Array.isArray(body?.ids)
      ? body.ids.filter((v): v is number => Number.isInteger(v))
      : []
    const forChecking = body?.for_checking
    if (ids.length === 0 || ids.length > 500) {
      return NextResponse.json({ error: 'Send 1 to 500 ids' }, { status: 400 })
    }
    if (typeof forChecking !== 'boolean') {
      return NextResponse.json({ error: 'Invalid for_checking' }, { status: 400 })
    }

    const { data, error } = await admin
      .from('families')
      .update({ for_checking: forChecking })
      .in('id', ids)
      .eq('for_checking', !forChecking)
      .select('id')
    if (error) throw error
    return NextResponse.json({ updated: (data ?? []).map((f) => f.id) })
  } catch (error) {
    console.error('for-checking POST failed', error)
    return NextResponse.json(
      { error: (error as Error).message || 'Server error' },
      { status: 500 }
    )
  }
}
