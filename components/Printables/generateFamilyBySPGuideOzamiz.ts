/* eslint-disable @typescript-eslint/no-explicit-any */
import { authFetch } from '@/app/(auth)/ap-members/authFetch'
import { supabase } from '@/lib/supabase/client'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

/** "LASTNAME, FIRSTNAME MIDDLENAME", the same format as service_providers.name. */
const formatName = (last?: string, first?: string, middle?: string) => {
  const rest = [first?.trim(), middle?.trim()].filter(Boolean).join(' ')
  return [last?.trim(), rest].filter(Boolean).join(', ')
}

/** Drops the "(M)" marker some stored names carry after the name. */
const cleanName = (name: string) => name.replace(/\s*\(M\)/gi, '').trim()

/** The replacement SP's name when the SP was replaced, else the SP's own. */
const admSpName = (p: any) =>
  formatName(
    p.replacement_lastname,
    p.replacement_firstname,
    p.replacement_middlename
  ) || formatName(p.lastname, p.firstname, p.middlename)

/**
 * Families grouped by their own SP: asenso.families.adm_sp_id, which is the
 * husband's (else the wife's) voters.sp_id = public.adm_service_providers.id
 * in the other project (supabase/families_adm_sp_id_ozamiz.sql). SP names
 * come from /api/adm-service-providers.
 */
export const generateFamilyBySPGuideOzamiz = async (
  locationName: string,
  locationAddress: string
) => {
  if (!locationName) return
  // families.adm_sp_id is only filled for Ozamiz City families.
  if (locationAddress?.trim().toUpperCase() !== 'OZAMIZ CITY') {
    alert('This report is for Ozamiz City barangays only.')
    return
  }

  let admById: Map<number, string>
  try {
    const { providers } = await authFetch('/api/adm-service-providers')
    admById = new Map(
      (providers as any[]).map((p) => [Number(p.id), admSpName(p)])
    )
  } catch (e) {
    console.error(e)
    alert(`Could not load the SP list: ${(e as Error).message}`)
    return
  }

  // Fetch all households
  const { data: households, error } = await supabase
    .from('households')
    .select(
      `
      id,
      families (
        id,
        adm_sp_id,
        all_nr,
        husband_name,
        wife_name,
        is_husband_ap_member,
        is_wife_ap_member,
        asenso_husband,
        asenso_wife,
        family_members (
          fullname,
          is_ap_member,
          asenso,
          relation,
          is_registered
        )
      )
    `
    )
    .eq('barangay', locationName)
    .eq('address', locationAddress)
    .order('id', { ascending: true })

  if (error || !households) {
    console.error(error)
    return
  }

  const doc = new jsPDF({
    unit: 'mm',
    format: 'letter',
    orientation: 'portrait'
  })
  doc.setFontSize(10)

  // Group families by their own SP (families.adm_sp_id)
  const spGroups = new Map<number, any[]>()
  const unassignedFamilies: any[] = []
  households.forEach((h: any) => {
    ;(h.families || []).forEach((f: any) => {
      const spId = f.adm_sp_id == null ? null : Number(f.adm_sp_id)
      if (spId == null) {
        unassignedFamilies.push(f)
        return
      }
      if (!spGroups.has(spId)) spGroups.set(spId, [])
      spGroups.get(spId)!.push(f)
    })
  })

  const spLabel = (spId: number) =>
    admById.get(spId) || `SP #${spId} (NOT IN SP LIST)`
  const spIds = [...spGroups.keys()].sort(
    (a, b) => spLabel(a).localeCompare(spLabel(b)) || a - b
  )
  const tableRows: any[] = []
  let iterator = 1

  // Function to process families and add to tableRows
  const processFamilies = (familyList: any[], label?: string) => {
    if (familyList.length === 0) return
    const sortedFamilies: any[] = []
    familyList.forEach((f: any) => {
      // 1. Skip if all_nr is true
      if (f.all_nr === true) return

      // 2. Determine AP-membership using SQL-equivalent logic
      const hasApHusband = f.is_husband_ap_member === true
      const hasApWife = f.is_wife_ap_member === true
      const hasApMember =
        Array.isArray(f.family_members) &&
        f.family_members.some((m: any) => m.is_ap_member === true)

      const isApFamily = hasApHusband || hasApWife || hasApMember

      //  Only push families that have at least one AP member
      if (!isApFamily) return

      // 3. Determine family head
      const husband = f.husband_name?.trim() || ''
      const wife = f.wife_name?.trim() || ''

      const head =
        husband ||
        wife ||
        f.family_members?.find((m: any) => m.fullname)?.fullname ||
        null

      // 4. Skip unknown heads
      if (!head || head.trim().toUpperCase() === 'UNKNOWN') return

      sortedFamilies.push({ ...f, head })
    })

    // Skip SP if it has no families
    if (sortedFamilies.length === 0) return

    if (label) {
      // SP header row (bold, no number)
      tableRows.push({
        iterator: 'SP',
        name: cleanName(label).toUpperCase(),
        members: '',
        signature: '',
        ap: iterator,
        isSP: true
      })
    }

    sortedFamilies.sort((a, b) => a.head.localeCompare(b.head))

    sortedFamilies.forEach((f: any) => {
      const husband = f.husband_name?.trim() || null
      const wife = f.wife_name?.trim() || null
      const members = f.family_members || []
      const head = husband || wife || members[0]?.fullname || null
      if (!head || head.trim().toUpperCase() === 'UNKNOWN') return

      const memberList: string[] = []
      if (husband) memberList.push(cleanName(husband).toUpperCase())
      if (wife) memberList.push(cleanName(wife).toUpperCase())
      members.forEach((m: any) =>
        memberList.push(cleanName(m.fullname).toUpperCase())
      )

      tableRows.push({
        iterator,
        name: cleanName(head).toUpperCase(),
        members: memberList.join('\n'),
        signature: '',
        ap: iterator,
        isSP: false
      })
      iterator++
    })
  }

  // Process families with SP first
  spIds.forEach((spId) => processFamilies(spGroups.get(spId)!, spLabel(spId)))

  // Process UNASSIGNED families at the bottom
  processFamilies(unassignedFamilies, 'UNASSIGNED')

  autoTable(doc, {
    startY: 14,
    head: [['#', '', 'Members']],
    body: tableRows.map((r) => [r.iterator, r.name, r.members]),
    theme: 'plain',
    styles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      fontSize: 9,
      cellPadding: 1,
      fillColor: false
    },
    columnStyles: { 2: { cellWidth: 70 }, 3: { cellWidth: 35 } },
    didParseCell: function (data) {
      if (data.section !== 'body') return
      const row = tableRows[data.row.index]
      if (!row.isSP && data.column.index === 2) data.cell.styles.fontSize = 7
      // SP row: "SP" in the # column and the SP name, both bold
      if (row.isSP && data.column.index <= 1)
        data.cell.styles.fontStyle = 'bold'
      if (row.isSP && data.column.index === 1)
        data.cell.styles.halign = 'center'
    },
    headStyles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      fillColor: false,
      cellPadding: 1,
      fontStyle: 'bold'
    }
  })

  doc.save(`${locationName}.pdf`)
}
