/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from '@/lib/supabase/client'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { pdfText } from './pdfText'
import { fetchAllRows } from './fetchAllRows'

export const generateFamilyPlain = async (
  locationName: string,
  locationAddress: string
) => {
  if (!locationName) return

  // Fetch households with SP info
  const { data: households, error } = await fetchAllRows<any>((from, to) =>
    supabase
      .from('households')
      .select(
        `
        id,
        sp_id,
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
    return
  }

  const doc = new jsPDF({
    unit: 'mm',
    // format: 'letter',
    format: [215.9, 330.2], // 8.5" x 13" in mm
    orientation: 'portrait'
  })
  doc.setFontSize(10)

  // One list for the whole barangay (not grouped by SP), sorted by Head of Family
  const spGroups: Record<string, any[]> = { all: households }
  const spNames = ['all']
  const tableRows: any[] = []
  let iterator = 1

  spNames.forEach((spName) => {
    const spHouseholds = spGroups[spName]

    const sortedFamilies: any[] = []
    spHouseholds.forEach((h) => {
      const families = h.families || []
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
        if (!isApFamily) return

        // 3. Determine family head
        const husband = f.husband_name?.trim() || ''
        const wife = f.wife_name?.trim() || ''

        const firstMember = f.family_members?.find((m: any) => m.fullname)
        const head = husband || wife || firstMember?.fullname || null
        // Is the head an AP member? (used for the (M) mark)
        const headIsAp = husband
          ? f.is_husband_ap_member === true
          : wife
            ? f.is_wife_ap_member === true
            : firstMember?.is_ap_member === true

        // 4. Skip unknown heads
        if (!head || head.trim().toUpperCase() === 'UNKNOWN') return

        sortedFamilies.push({ ...f, head, headIsAp })
      })
    })

    // Skip SP if it has no families
    if (sortedFamilies.length === 0) return

    sortedFamilies.sort((a, b) =>
      a.head.trim().toUpperCase().localeCompare(b.head.trim().toUpperCase())
    )

    sortedFamilies.forEach((f: any) => {
      const husband = f.husband_name?.trim() || null
      const wife = f.wife_name?.trim() || null
      const members = f.family_members || []

      // Add (M) after the name of an AP member
      const mark = (name: string, isAp: boolean) =>
        isAp ? `${name.toUpperCase()} (M)` : name.toUpperCase()

      const memberList: string[] = []
      if (husband)
        memberList.push(mark(husband, f.is_husband_ap_member === true))
      if (wife) memberList.push(mark(wife, f.is_wife_ap_member === true))
      members.forEach((m: any) => {
        if (m.fullname)
          memberList.push(mark(m.fullname, m.is_ap_member === true))
      })

      tableRows.push({
        iterator,
        name: pdfText(mark(f.head, f.headIsAp)),
        members: pdfText(memberList.join('\n')),
        isSP: false
      })
      iterator++
    })
  })

  // Plain list: no title header, no signature column, no trailing "#" column
  autoTable(doc, {
    startY: 10,
    head: [['#', 'Head of Family', 'Members']],
    margin: { top: 10, bottom: 15 },
    body: tableRows.map((r) => [r.iterator, r.name, r.members]),
    theme: 'plain',
    styles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      fontSize: 9,
      cellPadding: 2,
      fillColor: false
    },
    columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 70 } },
    headStyles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      fillColor: false,
      cellPadding: 1,
      fontStyle: 'bold'
    }
  })

  // Add page numbers AFTER table generation
  const pageCount = doc.getNumberOfPages()

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    const pageWidth = doc.internal.pageSize.getWidth()
    const pageHeight = doc.internal.pageSize.getHeight()
    const footerY = pageHeight - 10
    const text = `Page ${i} of ${pageCount}`
    const textWidth = doc.getTextWidth(text)
    doc.setFontSize(9)
    doc.setFont('helvetica', 'normal')
    doc.text(text, pageWidth / 2 - textWidth / 2, footerY)
  }

  doc.save(`${locationName}-plain.pdf`)
}
