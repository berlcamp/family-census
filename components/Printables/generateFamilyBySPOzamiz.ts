/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from '@/lib/supabase/client'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { pdfText } from './pdfText'
import { printLastRank } from './printLastHouseholds'
import { fetchAllRows } from './fetchAllRows'

export const generateFamilyBySPOzamiz = async (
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
        // Is the head an AP member? (used for the (M) mark)
        const headIsAp = husband
          ? f.is_husband_ap_member === true
          : wife
            ? f.is_wife_ap_member === true
            : firstMember?.is_ap_member === true

        // 4. Skip unknown heads
        if (!head || head.trim().toUpperCase() === 'UNKNOWN') return

        sortedFamilies.push({ ...f, head, headIsAp, lastRank })
      })
    })

    // Skip SP if it has no families
    if (sortedFamilies.length === 0) return

    sortedFamilies.sort(
      (a, b) =>
        a.lastRank - b.lastRank ||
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
        signature: '',
        ap: iterator,
        isSP: false,
        printLast: f.lastRank > 0
      })
      iterator++
    })
  })

  // AutoTable with footer (same as before)
  const drawTable = (rows: any[]) =>
    autoTable(doc, {
      startY: 14,
      head: [
        [
          {
            content: ' ', // placeholder, we will override in didDrawCell
            colSpan: 5,
            styles: { halign: 'center', cellPadding: 0, lineWidth: 0 }
          }
        ],
        [
          {
            content: 'LIST OF BENEFICIARIES',
            colSpan: 5,
            styles: {
              halign: 'center',
              lineWidth: 0,
              fontStyle: 'bold',
              fontSize: 10,
              cellPadding: { top: 5, bottom: 2, left: 0, right: 0 } // ↑ bigger top padding
            }
          }
        ],
        [
          {
            content: `BARANGAY ${locationName} FAMILIES`,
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
            content:
              'This is to acknowledge the receipt of the Pamaskong Handog 2026 food packs.',
            colSpan: 5,
            styles: {
              halign: 'left',
              lineWidth: 0,
              fontSize: 9,
              fontStyle: 'italic',
              cellPadding: { top: 5, bottom: 2, left: 0, right: 0 } // ↑ bigger top padding
            }
          }
        ],
        ['#', 'Head of Family', 'Members', 'Signature', '#']
      ],
      margin: { top: 10, bottom: 15 },
      body: rows.map((r) => [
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
      // didParseCell: function (data) {
      //   const row = tableRows[data.row.index]
      //   if (!row.isSP && data.column.index === 2) data.cell.styles.fontSize = 7
      // },
      headStyles: {
        lineColor: [0, 0, 0],
        lineWidth: 0.2,
        fillColor: false,
        cellPadding: 1,
        fontStyle: 'bold'
      },
      didDrawPage: function () {
        // const pageHeight = doc.internal.pageSize.getHeight()
        // const margin = 14
        // const footerY = pageHeight - 14
        // doc.setFontSize(9)
        // doc.text('Certified True and Correct:', margin, footerY - 11)
        // doc.text('PGMO PH FOCAL PERSON', margin + 10, footerY)
        // doc.line(margin, footerY - 3, 80, footerY - 3)
        // const pageWidth = doc.internal.pageSize.getWidth()
        // const rightX = pageWidth - 80
        // doc.text('BARANGAY CAPTAIN', rightX + 10, footerY)
        // doc.line(rightX, footerY - 3, pageWidth - margin, footerY - 3)
      },
      didDrawCell: function (data) {
        if (data.row.index === 0 && data.section === 'head') {
          const cell = data.cell
          const centerX = cell.x + cell.width / 2
          const centerY = cell.y + cell.height / 2 + 3

          // Part 1: "Pamas"
          doc.setFont('helvetica', 'bold')
          doc.setFontSize(10)
          const text1 = ''
          const w1 = doc.getTextWidth(text1)

          // Part 2a: "CONG "
          doc.setFontSize(14)
          const text2a = ' '
          const w2a = doc.getTextWidth(text2a)

          // Part 2b: "H"
          doc.setFontSize(10)
          const text2b = 'PAMASKONG HANDOG 2026'
          const w2b = doc.getTextWidth(text2b)

          // Part 2c: "ANDO"
          doc.setFontSize(14)
          const text2c = ''
          const w2c = doc.getTextWidth(text2c)

          // Part 3: "2024"
          doc.setFontSize(10)
          const text3 = ''
          const w3 = doc.getTextWidth(text3)

          // Total width for centering
          const totalWidth = w1 + w2a + w2b + w2c + w3
          let x = centerX - totalWidth / 2

          // Draw "Pamas"
          doc.setFontSize(10)
          doc.text(text1, x, centerY)
          x += w1

          // Draw "CONG "
          doc.setFontSize(14)
          doc.text(text2a, x, centerY)
          x += w2a

          // Draw "H"
          doc.setFontSize(10)
          doc.text(text2b, x, centerY)
          x += w2b

          // Draw "ANDO"
          doc.setFontSize(14)
          doc.text(text2c, x, centerY)
          x += w2c

          // Draw "2024"
          doc.setFontSize(10)
          doc.text(text3, x, centerY)
        }
      }
    })

  // Print-last households go on their own last page
  const normalRows = tableRows.filter((r) => !r.printLast)
  const lastRows = tableRows.filter((r) => r.printLast)
  drawTable(normalRows)
  if (lastRows.length > 0) {
    if (normalRows.length > 0) doc.addPage()
    drawTable(lastRows)
  }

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

  doc.save(`${locationName}-Ozamiz.pdf`)
}
