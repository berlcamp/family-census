/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from '@/lib/supabase/client'
import { printLastRank } from './printLastHouseholds'
import { fetchAllRows } from './fetchAllRows'

/**
 * Families printed on AR (Ozamiz Prov), in print order: AP families plus the
 * print-last households, sorted by Head of Family. Null if the fetch failed.
 */
export const fetchOzamizProvFamilies = async (
  locationName: string,
  locationAddress: string
): Promise<any[] | null> => {
  // Fetch households with SP info
  const { data: households, error } = await fetchAllRows<any>((from, to) =>
    supabase
      .from('households')
      .select(
        `
        id,
        sp_id,
        purok,
        service_providers (
          id,
          name
        ),
        families (
          id,
          all_nr,
          husband_name,
          wife_name,
          husband_id,
          wife_id,
          is_husband_ap_member,
          is_wife_ap_member,
          asenso_husband,
          asenso_wife,
          for_checking,
          family_members (
            fullname,
            is_ap_member,
            asenso,
            voter_id,
            relation,
            is_registered
          )
        )
      `
      )
      .eq('barangay', locationName)
      .eq('address', locationAddress)
      .order('sp_id', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
  )

  if (error || !households) {
    console.error(error)
    return null
  }

  const sortedFamilies: any[] = []
  households.forEach((h) => {
    const families = h.families || []
    const lastRank = printLastRank(h.id)
    families.forEach((f: any) => {
      // 1. Skip if all_nr is true
      if (f.all_nr === true || f.for_checking === true) return

      // 2. Determine AP-membership using SQL-equivalent logic
      const hasApHusband = f.is_husband_ap_member === true
      const hasApWife = f.is_wife_ap_member === true
      const hasApMember =
        Array.isArray(f.family_members) &&
        f.family_members.some((m: any) => m.is_ap_member === true)

      const isApFamily = hasApHusband || hasApWife || hasApMember

      //  Only push families that have at least one AP member
      // (print-last households are always included)
      if (!isApFamily && !lastRank) return

      // 3. Determine family head
      const husband = f.husband_name?.trim() || ''
      const wife = f.wife_name?.trim() || ''

      const firstMember = f.family_members?.find((m: any) => m.fullname)
      const head = husband || wife || firstMember?.fullname || null

      // 4. Skip unknown heads
      if (!head || head.trim().toUpperCase() === 'UNKNOWN') return

      sortedFamilies.push({ ...f, head, lastRank, purok: h.purok })
    })
  })

  sortedFamilies.sort(
    (a, b) =>
      a.lastRank - b.lastRank ||
      a.head.trim().toUpperCase().localeCompare(b.head.trim().toUpperCase())
  )

  return sortedFamilies
}
