/* eslint-disable @typescript-eslint/no-explicit-any */
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { pdfText } from './pdfText'
import { fetchOzamizProvFamilies } from './fetchOzamizProvFamilies'

export const generateFamilyBySPOzamizProv = async (
  locationName: string,
  locationAddress: string,
  // Given: one table per purok (in this order), each starting on a new page
  purokList?: string[]
) => {
  if (!locationName) return

  // Same list as the Payroll PDF: one list per barangay, sorted by Head of Family
  const families = await fetchOzamizProvFamilies(locationName, locationAddress)
  if (!families) return

  const doc = new jsPDF({
    unit: 'mm',
    // format: 'letter',
    format: [215.9, 330.2], // 8.5" x 13" in mm
    orientation: 'portrait'
  })
  doc.setFontSize(10)

  // One group, or one per purok: the purok list's order, then any other
  // purok, then households with no purok
  const groups: { purok: string | null; families: any[] }[] = []
  if (purokList) {
    const key = (p: unknown) => String(p ?? '').trim().toUpperCase()
    const order = purokList.map(key)
    const byPurok = new Map<string, any[]>()
    families.forEach((f: any) => {
      const k = key(f.purok)
      if (!byPurok.has(k)) byPurok.set(k, [])
      byPurok.get(k)!.push(f)
    })
    const rank = (k: string) =>
      k === '' ? Infinity : order.includes(k) ? order.indexOf(k) : order.length
    ;[...byPurok.keys()]
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          a.localeCompare(b, undefined, { numeric: true })
      )
      .forEach((k) =>
        groups.push({
          purok:
            k === ''
              ? 'NO PUROK'
              : k.startsWith('PUROK')
                ? k
                : `PUROK ${k}`,
          families: byPurok.get(k)!
        })
      )
  } else {
    groups.push({ purok: null, families })
  }

  groups.forEach((group, g) => {
    if (g > 0) doc.addPage()

    const tableRows: any[] = []
    let iterator = 1

    group.families.forEach((f: any) => {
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
        name: pdfText(f.head.toUpperCase()),
        members: pdfText(memberList.join('\n')),
        signature: '',
        ap: iterator,
        isSP: false
      })
      iterator++
    })


    // AutoTable with footer (same as before).
    autoTable(doc, {
      startY: 14,
      showHead: 'everyPage',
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
        ...(group.purok === null
          ? []
          : [
              [
                {
                  content: group.purok,
                  colSpan: 5,
                  styles: {
                    halign: 'center' as const,
                    lineWidth: 0,
                    fontStyle: 'bold' as const,
                    fontSize: 11
                  }
                }
              ]
            ]),
        ['#', 'Head of Family', 'Members', 'Signature', '#']
      ],
      margin: { top: 14, bottom: 15 },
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
        if (data.section === 'body' && !row.isSP && data.column.index === 2) data.cell.styles.fontSize = 7
      },
      headStyles: {
        lineColor: [0, 0, 0],
        lineWidth: 0.2,
        fillColor: false,
        cellPadding: 1,
        fontStyle: 'bold'
      }
    })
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

  doc.save(`${locationName}-prov${purokList ? '-purok' : ''}.pdf`)
}
