import jsPDF from 'jspdf'
import { fetchOzamizProvFamilies } from './fetchOzamizProvFamilies'
import {
  ASENSO_LOGO_PNG,
  BAGONG_PILIPINAS_LOGO_JPG,
  PGMO_LOGO_PNG
} from './payroll-logos'
import { pdfText } from './pdfText'

// Layout copied from "PGMO Payroll Format.xlsx" (A4 landscape), in points.
const COLS = { no: 30, name: 198.75, address: 194.25, amount: 101.25, no2: 33.75, sign: 196.5 }
const WIDTH = Object.values(COLS).reduce((a, b) => a + b, 0)
const TOP = 25.5
const BAND_H = 66.75 // logos, LGU and "Certified correct." lines
const HEAD_H = 39.75
const ROW_H = 20.1
const ROWS_PER_PAGE = 21
const TOTAL_H = 19.5
const SIGN_H = 129.75 // Certified / Approved box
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

  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' })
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
    doc.addImage(PGMO_LOGO_PNG, 'PNG', x.no2 + 5.3, TOP + 6, 63.7, 50.25, 'pgmo', 'FAST')
    doc.addImage(ASENSO_LOGO_PNG, 'PNG', x.sign + 39.75, TOP + 6.75, 61.5, 51, 'asenso', 'FAST')
    doc.addImage(
      BAGONG_PILIPINAS_LOGO_JPG, 'JPEG', x.sign + 108.75, TOP + 4.5, 69.75, 53.25, 'bagong', 'FAST'
    )
    doc.setFont('times', 'bold')
    doc.setFontSize(12)
    doc.text('LGU : MISAMIS OCCIDENTAL', left + 3, TOP + 46)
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

  drawPageHeader()
  let y = tableTop
  families.forEach((f, i) => {
    if (i > 0 && i % ROWS_PER_PAGE === 0) {
      doc.addPage()
      drawPageHeader()
      y = tableTop
    }
    const ty = y + ROW_H - 6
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

    colXs.forEach((cx) =>
      line(cx, y, cx, y + ROW_H, cx === left || cx === right ? MEDIUM : THIN)
    )
    y += ROW_H
    line(left, y, right, y, THIN)
  })

  // Total row (blank, filled in by hand) and signatories, kept together
  const bottom = doc.internal.pageSize.getHeight() - TOP
  if (y + TOTAL_H + SIGN_H > bottom) {
    doc.addPage()
    drawPageHeader()
    y = tableTop
  }
  doc.setLineWidth(MEDIUM)
  doc.rect(left, y, WIDTH, TOTAL_H)
  line(x.amount, y, x.amount, y + TOTAL_H, MEDIUM)
  line(x.no2, y, x.no2, y + TOTAL_H, MEDIUM)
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

  doc.save(`${locationName}-payroll.pdf`)
}
