import { isOwner } from '@/lib/constants'
import { getSupabaseAdmin } from '@/lib/supabase/admin'
import { createClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * SP names from public.adm_service_providers, which lives in a different
 * Supabase project (ADM_SUPABASE_URL / ADM_SUPABASE_ANON_KEY, server-only).
 * Used by the owner-only "AR (Ozamiz SP Guide)" printable, which groups
 * families by asenso.families.adm_sp_id (= adm_service_providers.id).
 *
 * GET -> { providers: [{ id, barangay, firstname, ... }] }
 */
export async function GET(request: NextRequest) {
  try {
    const token = request.headers
      .get('authorization')
      ?.replace(/^Bearer\s+/i, '')
    if (!token) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
    }
    const { data: auth, error: authError } =
      await getSupabaseAdmin().auth.getUser(token)
    if (authError || !isOwner(auth.user?.email)) {
      return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
    }

    const url = process.env.ADM_SUPABASE_URL
    const key = process.env.ADM_SUPABASE_ANON_KEY
    if (!url || !key) {
      throw new Error('ADM_SUPABASE_URL / ADM_SUPABASE_ANON_KEY are not set')
    }
    const adm = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    })

    // Every SP (about 3,000 rows), not only the barangay's: a family's SP is
    // the husband's/wife's voter SP, who may serve another barangay.
    const providers: unknown[] = []
    const pageSize = 1000
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await adm
        .from('adm_service_providers')
        .select(
          'id, barangay, firstname, middlename, lastname, replacement_firstname, replacement_middlename, replacement_lastname, replacement_effectivity_date'
        )
        .order('id')
        .range(from, from + pageSize - 1)
      if (error) throw error
      providers.push(...(data ?? []))
      if (!data || data.length < pageSize) break
    }

    return NextResponse.json({ providers })
  } catch (error) {
    console.error('adm-service-providers failed', error)
    return NextResponse.json(
      { error: (error as Error).message || 'Server error' },
      { status: 500 }
    )
  }
}
