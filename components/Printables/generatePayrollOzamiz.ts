import jsPDF from 'jspdf'
import { fetchOzamizProvFamilies } from './fetchOzamizProvFamilies'
import { BAGONG_PILIPINAS_LOGO, FIVE_MS_LOGO, SEAL_LOGO } from './payroll-logos'
import { pdfText } from './pdfText'

// Layout based on "PGMO Payroll Format.xlsx", in points. Folio (8.5" x 13") landscape.
const PAGE: [number, number] = [612, 936]
const COLS = { no: 34, name: 226, address: 222, amount: 114, no2: 38, sign: 226 }
const WIDTH = Object.values(COLS).reduce((a, b) => a + b, 0)
const TOP = 25.5
const BAND_H = 66.75 // logos, LGU and "Certified correct." lines
const HEAD_H = 20
const BOTTOM = 18
const ROWS_PER_PAGE = 18
// Rows as tall as possible: row 18 ends at the bottom margin
const BODY_H = PAGE[0] - TOP - BAND_H - HEAD_H - BOTTOM
const ROW_H = BODY_H / ROWS_PER_PAGE
const TOTAL_H = 19.5
const SIGN_H = 90 // Certified / Approved box, on the last page
// Most rows that still leave room for the total row and signatories
const LAST_PAGE_ROWS = Math.floor((BODY_H - TOTAL_H - SIGN_H) / ROW_H)
const AMOUNT = 1000 // pesos per family
const THIN = 0.5
const MEDIUM = 1.25

export const generatePayrollOzamiz = async (
  locationName: string,
  locationAddress: string
) => {
  if (!locationName) return

  // Same families, names and order as AR (Ozamiz Prov)
  const families = await fetchOzamizProvFamilies(locationName, locationAddress)
  if (!families) return

  const doc = new jsPDF({ unit: 'pt', format: PAGE, orientation: 'landscape' })
  const left = (doc.internal.pageSize.getWidth() - WIDTH) / 2
  const right = left + WIDTH
  const x = {
    no: left,
    name: left + COLS.no,
    address: left + COLS.no + COLS.name,
    amount: left + COLS.no + COLS.name + COLS.address,
    no2: right - COLS.sign - COLS.no2,
    sign: right - COLS.sign
  }
  const colXs = [x.no, x.name, x.address, x.amount, x.no2, x.sign, right]
  const tableTop = TOP + BAND_H + HEAD_H

  const line = (x1: number, y1: number, x2: number, y2: number, w: number) => {
    doc.setLineWidth(w)
    doc.line(x1, y1, x2, y2)
  }
  const center = (text: string, cx: number, w: number, y: number) =>
    doc.text(text, cx + w / 2, y, { align: 'center' })
  // Shrinks the font until the text fits on one line
  const fit = (text: string, w: number, size: number) => {
    doc.setFontSize(size)
    while (size > 5 && doc.getTextWidth(text) > w) doc.setFontSize((size -= 0.5))
  }

  const drawPageHeader = () => {
    // Three logos, same height, spread over the last two columns
    const logoH = 56
    const slot = (right - x.no2) / 3
    ;[SEAL_LOGO, FIVE_MS_LOGO, BAGONG_PILIPINAS_LOGO].forEach((logo, i) => {
      const w = logoH * logo.aspect
      const lx = x.no2 + slot * i + (slot - w) / 2
      doc.addImage(logo.jpg, 'JPEG', lx, TOP + 5, w, logoH, `logo${i}`, 'FAST')
    })
    doc.setFont('times', 'bold')
    doc.setFontSize(12)
    doc.text('OZAMIZ CITY : MISAMIS OCCIDENTAL', left + 3, TOP + 46)
    doc.setFont('times', 'normal')
    doc.setFontSize(11)
    doc.text('Certified correct.', left + 3, TOP + 62)

    const y = TOP + BAND_H
    doc.setLineWidth(MEDIUM)
    doc.rect(left, TOP, WIDTH, BAND_H + HEAD_H)
    line(left, y, right, y, MEDIUM)
    colXs.slice(1, -1).forEach((cx) =>
      line(cx, y, cx, y + HEAD_H, cx === x.name || cx === x.sign ? THIN : MEDIUM)
    )
    doc.setFont('times', 'bold')
    doc.setFontSize(12)
    const ty = y + HEAD_H / 2 + 4
    center('No.', x.no, COLS.no, ty)
    center('NAME', x.name, COLS.name, ty)
    center('ADDRESS', x.address, COLS.address, ty)
    center('AMOUNT', x.amount, COLS.amount, ty)
    center('No.', x.no2, COLS.no2, ty)
    center('Signature of Payee', x.sign, COLS.sign, ty)
    doc.setFont('times', 'normal')
  }

  const address = pdfText(`${locationName}, ${locationAddress}`.toUpperCase())

  // Total row and signatories, on the last page only
  const drawSignatories = (top: number) => {
    let y = top
    doc.setLineWidth(MEDIUM)
    doc.rect(left, y, WIDTH, TOTAL_H)
    line(x.amount, y, x.amount, y + TOTAL_H, MEDIUM)
    line(x.no2, y, x.no2, y + TOTAL_H, MEDIUM)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(14)
    const total = (families.length * AMOUNT).toLocaleString('en-US')
    center(total, x.amount, COLS.amount, y + TOTAL_H - 5)
    y += TOTAL_H
    doc.rect(left, y, WIDTH, SIGN_H)
    doc.setFont('times', 'normal')
    doc.setFontSize(12)
    doc.text('Certified:', left + 3, y + 12)
    doc.text('Approved:', x.no2 + 3, y + 12)
    center('Provincial Governor', x.no2, COLS.no2 + COLS.sign, y + SIGN_H - 5)
    doc.setFont('times', 'bold')
    doc.setFontSize(14)
    center('ATTY. HENRY S. OAMINAL', x.no2, COLS.no2 + COLS.sign, y + SIGN_H - 21)
  }

  drawPageHeader()
  let y = tableTop
  // If the last page is too full for the signatories, its last names move to one
  // more page with them, so the signatories are never alone on a page.
  const lastPageStart =
    Math.floor((families.length - 1) / ROWS_PER_PAGE) * ROWS_PER_PAGE
  const extraBreak =
    families.length - lastPageStart > LAST_PAGE_ROWS
      ? lastPageStart + LAST_PAGE_ROWS
      : -1
  families.forEach((f, i) => {
    if (i > 0 && (i % ROWS_PER_PAGE === 0 || i === extraBreak)) {
      doc.addPage()
      drawPageHeader()
      y = tableTop
    }
    const ty = y + ROW_H / 2 + 4
    doc.setFont('times', 'normal')
    doc.setFontSize(11)
    center(String(i + 1), x.no, COLS.no, ty)
    center(String(i + 1), x.no2, COLS.no2, ty)
    doc.setFont('helvetica', 'normal')
    const name = pdfText(f.head.trim().toUpperCase())
    fit(name, COLS.name - 6, 11)
    doc.text(name, x.name + 3, ty)
    fit(address, COLS.address - 6, 11)
    center(address, x.address, COLS.address, ty)
    doc.setFontSize(12)
    center(AMOUNT.toLocaleString('en-US'), x.amount, COLS.amount, ty)

    colXs.forEach((cx) =>
      line(cx, y, cx, y + ROW_H, cx === left || cx === right ? MEDIUM : THIN)
    )
    y += ROW_H
    line(left, y, right, y, THIN)
  })
  drawSignatories(y)

  doc.save(`${locationName}-payroll.pdf`)
}
