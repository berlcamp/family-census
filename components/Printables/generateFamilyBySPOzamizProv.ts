/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from '@/lib/supabase/client'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { fetchAllRows } from './fetchAllRows'

export const generateFamilyBySPOzamizProv = async (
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

  // Group households by SP name
  const spGroups: Record<string, any[]> = {}
  households.forEach((h: any) => {
    const spName = h.service_providers?.name?.trim() || '' // '' = no SP
    if (!spGroups[spName]) spGroups[spName] = []
    spGroups[spName].push(h)
  })

  // SPs alphabetically; households without an SP come last
  const spNames = Object.keys(spGroups).sort((a, b) =>
    a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)
  )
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

        // 4. Skip unknown heads
        if (!head || head.trim().toUpperCase() === 'UNKNOWN') return

        sortedFamilies.push({ ...f, head })
      })
    })

    // Skip SP if it has no families
    if (sortedFamilies.length === 0) return

    sortedFamilies.sort((a, b) => a.head.localeCompare(b.head))

    sortedFamilies.forEach((f: any) => {
      const husband = f.husband_name?.trim() || null
      const wife = f.wife_name?.trim() || null
      const members = f.family_members || []

      const memberList: string[] = []
      if (husband) memberList.push(husband.toUpperCase())
      if (wife) memberList.push(wife.toUpperCase())
      members.forEach((m: any) => {
        if (m.fullname) memberList.push(m.fullname.toUpperCase())
      })

      tableRows.push({
        iterator,
        name: f.head.toUpperCase(),
        members: memberList.join('\n'),
        signature: '',
        ap: iterator,
        isSP: false
      })
      iterator++
    })
  })

  // AutoTable with footer (same as before).
  autoTable(doc, {
    startY: 14,
    head: [
      [
        {
          content: 'ACKNOWLEDGEMENT RECEIPT',
          colSpan: 5,
          styles: {
            halign: 'center',
            cellPadding: 0,
            lineWidth: 0,
            fontStyle: 'bold',
            fontSize: 10
          }
        }
      ],
      [
        {
          content: `${locationName}, ${locationAddress}, MISAMIS OCCIDENTAL`,
          colSpan: 5,
          styles: {
            halign: 'center',
            cellPadding: 0,
            lineWidth: 0,
            fontSize: 9
          }
        }
      ],
      [
        {
          content: 'Activity: _________________________',
          colSpan: 5,
          styles: { halign: 'left', lineWidth: 0, fontSize: 9 }
        }
      ],
      [
        {
          content: 'Date: _________________________',
          colSpan: 5,
          styles: { halign: 'left', lineWidth: 0, fontSize: 9 }
        }
      ],
      ['#', 'Head of Family', 'Members', 'Signature', '#']
    ],
    margin: { top: 14, bottom: 30 },
    body: tableRows.map((r) => [
      r.iterator,
      r.name,
      r.members,
      r.signature,
      r.ap
    ]),
    theme: 'plain',
    styles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      fontSize: 9,
      cellPadding: 2,
      fillColor: false
    },
    columnStyles: { 2: { cellWidth: 70 }, 3: { cellWidth: 50 } },
    didParseCell: function (data) {
      const row = tableRows[data.row.index]
      if (!row.isSP && data.column.index === 2) data.cell.styles.fontSize = 7
    },
    headStyles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      fillColor: false,
      cellPadding: 1,
      fontStyle: 'bold'
    },
    didDrawPage: function () {
      const pageHeight = doc.internal.pageSize.getHeight()
      const margin = 14
      const footerY = pageHeight - 14

      doc.setFontSize(9)
      doc.text('Certified True and Correct:', margin, footerY - 11)
      doc.text('PGMO PH FOCAL PERSON', margin + 10, footerY)
      doc.line(margin, footerY - 3, 80, footerY - 3)

      const pageWidth = doc.internal.pageSize.getWidth()
      const rightX = pageWidth - 80
      doc.text('BARANGAY CAPTAIN', rightX + 10, footerY)
      doc.line(rightX, footerY - 3, pageWidth - margin, footerY - 3)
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

  doc.save(`${locationName}-prov.pdf`)
}
