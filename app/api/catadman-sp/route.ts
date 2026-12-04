import {
  ADM_COLUMNS,
  BARANGAY,
  COOKIE,
  getAdmClient,
  isValidSession,
  spName,
  TOWN,
  type AdmProvider
} from '@/lib/server/catadmanSpAccess'
import { getSupabaseAdmin } from '@/lib/supabase/admin'
import { NextResponse, type NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'

const PAGE = 1000

type Voter = { id: number; fullname: string | null; sp_id: number | null }
type Household = {
  purok: string | null
  families: {
    husband_id: number | null
    wife_id: number | null
    family_members: { voter_id: number | null }[]
  }[]
}

const unauthorized = () =>
  NextResponse.json({ error: 'Please enter the passcode again.' }, { status: 401 })

const fail = (label: string, error: unknown) => {
  console.error(`catadman-sp ${label} failed`, error)
  return NextResponse.json(
    { error: (error as Error)?.message || 'Server error' },
    { status: 500 }
  )
}

/**
 * GET -> {
 *   voters:    [{ id, fullname, sp_id, purok }],
 *   providers: [{ id, name, barangay, local }]   (local = this barangay's SP)
 * }
 * The barangay's voters (not deleted) with the purok of the household they
 * belong to (as husband, wife or family member), and the SPs to pick from:
 * the barangay's own SPs plus any other SP a voter here already has.
 */
export async function GET(request: NextRequest) {
  if (!isValidSession(request.cookies.get(COOKIE)?.value)) return unauthorized()

  try {
    const db = getSupabaseAdmin()

    const voters: Voter[] = []
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from('voters')
        .select('id, fullname, sp_id')
        .eq('barangay', BARANGAY)
        .eq('address', TOWN)
        .is('deleted_at', null)
        .order('id')
        .range(from, from + PAGE - 1)
      if (error) throw error
      voters.push(...((data ?? []) as Voter[]))
      if (!data || data.length < PAGE) break
    }

    // voter id -> purok, from the households of the barangay
    const purokOf = new Map<number, string>()
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from('households')
        .select('purok, families(husband_id, wife_id, family_members(voter_id))')
        .eq('barangay', BARANGAY)
        .eq('address', TOWN)
        .order('id')
        .range(from, from + PAGE - 1)
      if (error) throw error
      for (const h of (data ?? []) as Household[]) {
        const purok = h.purok?.trim()
        if (!purok) continue
        for (const f of h.families ?? []) {
          const ids = [
            f.husband_id,
            f.wife_id,
            ...(f.family_members ?? []).map((m) => m.voter_id)
          ]
          for (const id of ids) {
            if (id != null && !purokOf.has(Number(id))) purokOf.set(Number(id), purok)
          }
        }
      }
      if (!data || data.length < PAGE) break
    }

    const adm = getAdmClient()
    const { data: local, error: localError } = await adm
      .from('adm_service_providers')
      .select(ADM_COLUMNS)
      .eq('barangay', BARANGAY)
      .order('lastname')
    if (localError) throw localError
    const providers = ((local ?? []) as AdmProvider[]).map((p) => ({
      id: Number(p.id),
      name: spName(p),
      barangay: p.barangay,
      local: true
    }))

    // SPs from other barangays that voters here already have
    const known = new Set(providers.map((p) => p.id))
    const others = [
      ...new Set(
        voters.map((v) => v.sp_id).filter((id): id is number => id != null && !known.has(id))
      )
    ]
    if (others.length > 0) {
      const { data, error } = await adm
        .from('adm_service_providers')
        .select(ADM_COLUMNS)
        .in('id', others)
      if (error) throw error
      for (const p of (data ?? []) as AdmProvider[]) {
        providers.push({ id: Number(p.id), name: spName(p), barangay: p.barangay, local: false })
      }
    }

    return NextResponse.json({
      voters: voters.map((v) => ({
        id: v.id,
        fullname: v.fullname?.trim() || '(no name)',
        sp_id: v.sp_id,
        purok: purokOf.get(v.id) ?? null
      })),
      providers
    })
  } catch (error) {
    return fail('GET', error)
  }
}

/**
 * PATCH { voterId, spId } -> { voter, familiesUpdated }
 * Sets asenso.voters.sp_id (spId null = NO SP). Then every family of the
 * barangay this voter belongs to (as husband, wife or family member) whose
 * family-card SP (families.adm_sp_id) is the voter's OLD sp_id gets the new
 * one too.
 */
export async function PATCH(request: NextRequest) {
  if (!isValidSession(request.cookies.get(COOKIE)?.value)) return unauthorized()

  const body = await request.json().catch(() => ({}))
  const voterId = Number(body?.voterId)
  const spId = body?.spId == null || body.spId === '' ? null : Number(body.spId)
  if (!Number.isInteger(voterId) || voterId <= 0) {
    return NextResponse.json({ error: 'Bad voter id.' }, { status: 400 })
  }
  if (spId !== null && (!Number.isInteger(spId) || spId <= 0)) {
    return NextResponse.json({ error: 'Bad SP id.' }, { status: 400 })
  }

  try {
    const db = getSupabaseAdmin()

    const { data: voter, error: voterError } = await db
      .from('voters')
      .select('id, sp_id')
      .eq('id', voterId)
      .eq('barangay', BARANGAY)
      .eq('address', TOWN)
      .is('deleted_at', null)
      .maybeSingle()
    if (voterError) throw voterError
    if (!voter) {
      return NextResponse.json({ error: 'Name not found in this barangay.' }, { status: 404 })
    }

    if (spId !== null) {
      const { data: sp, error } = await getAdmClient()
        .from('adm_service_providers')
        .select('id')
        .eq('id', spId)
        .maybeSingle()
      if (error) throw error
      if (!sp) return NextResponse.json({ error: 'SP not found.' }, { status: 400 })
    }

    const oldSpId = voter.sp_id == null ? null : Number(voter.sp_id)
    if (oldSpId === spId) {
      return NextResponse.json({ voter: { id: voterId, sp_id: spId }, familiesUpdated: 0 })
    }

    const { error: updateError } = await db
      .from('voters')
      .update({ sp_id: spId })
      .eq('id', voterId)
    if (updateError) throw updateError

    // Families the voter is in (husband, wife or member) that use the
    // voter's old SP on their card
    let familiesUpdated = 0
    if (oldSpId !== null) {
      const [{ data: asSpouse, error: e1 }, { data: asMember, error: e2 }] = await Promise.all([
        db
          .from('families')
          .select('id')
          .or(`husband_id.eq.${voterId},wife_id.eq.${voterId}`),
        db.from('family_members').select('family_id').eq('voter_id', voterId)
      ])
      if (e1) throw e1
      if (e2) throw e2
      const familyIds = [
        ...new Set([
          ...(asSpouse ?? []).map((f) => Number(f.id)),
          ...(asMember ?? []).map((m) => Number(m.family_id))
        ])
      ].filter((id) => Number.isInteger(id))

      if (familyIds.length > 0) {
        const { data: matching, error: e3 } = await db
          .from('families')
          .select('id, households!inner(barangay, address)')
          .in('id', familyIds)
          .eq('adm_sp_id', oldSpId)
          .eq('households.barangay', BARANGAY)
          .eq('households.address', TOWN)
        if (e3) throw e3
        const ids = (matching ?? []).map((f) => Number(f.id))
        if (ids.length > 0) {
          const { error: e4 } = await db
            .from('families')
            .update({ adm_sp_id: spId })
            .in('id', ids)
          if (e4) {
            throw new Error(
              `The SP was saved, but the family SP could not be updated: ${e4.message}`
            )
          }
          familiesUpdated = ids.length
        }
      }
    }

    return NextResponse.json({ voter: { id: voterId, sp_id: spId }, familiesUpdated })
  } catch (error) {
    return fail('PATCH', error)
  }
}
