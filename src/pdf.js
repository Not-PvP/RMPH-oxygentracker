import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { TYPES, inventory, abgRows, shortDate } from './lib'

async function loadImage(src) {
  try {
    const img = new Image(); img.src = src; await img.decode()
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    c.getContext('2d').drawImage(img, 0, 0)
    return c.toDataURL('image/png')
  } catch { return null }
}

const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER']

// "DAILY TANK INVENTORY FOR THE MONTH OF NOVEMBER", or the exact dates if the range crosses months
function periodTitle(what, from, to) {
  if (from.slice(0, 7) === to.slice(0, 7)) return `${what} FOR THE MONTH OF ${MONTHS[Number(from.slice(5, 7)) - 1]} ${from.slice(0, 4)}`
  return `${what} FROM ${shortDate(from).toUpperCase()}, ${from.slice(0, 4)} TO ${shortDate(to).toUpperCase()}, ${to.slice(0, 4)}`
}

// Seal on the left, red hospital logo on the right, every line of text centred on the page. Returns the y to continue from.
function drawHeader(doc, imgs, title, sub) {
  const W = doc.internal.pageSize.getWidth(), mid = W / 2, size = 24
  if (imgs.seal) doc.addImage(imgs.seal, 'PNG', 14, 10, size, size)
  if (imgs.rmph) doc.addImage(imgs.rmph, 'PNG', W - 14 - size, 10, size, size)
  const line = (text, y, pt, style) => { doc.setFont('times', style); doc.setFontSize(pt); doc.text(text, mid, y, { align: 'center' }) }
  line('Republic of the Philippines', 15, 9, 'normal')
  line('Province of Capiz', 20, 9, 'normal')
  line('Capiz Provincial Government', 26, 11, 'bold')
  line('ROXAS MEMORIAL PROVINCIAL HOSPITAL', 32, 12, 'bold')
  line('CARDIOPULMONARY UNIT', 44, 11, 'bold')
  line(title, 50, 12, 'bold')
  let y = 50
  if (sub) { y += 6; line(sub, y, 11, 'bold') }
  return y + 5
}

const tableStyle = {
  theme: 'grid', margin: { left: 14, right: 14 },
  styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.2, halign: 'center', lineColor: [0, 0, 0], lineWidth: 0.2, textColor: 0 },
  headStyles: { fillColor: [255, 255, 0], textColor: 0, fontStyle: 'bold' },
  footStyles: { fillColor: [255, 255, 0], textColor: 0, fontStyle: 'bold' },
  bodyStyles: { minCellHeight: 4.6 },
}
const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0)
const blank0 = (n) => (n ? n : '')

// MO2 and Portable tables follow the hospital's daily sheet. `filter` is 'All', 'MO2' or 'Portable'.
export async function downloadInventoryPdf(data, from, to, filter) {
  const imgs = { seal: await loadImage('/capiz-seal.png'), rmph: await loadImage('/rmph-seal.png') }
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const sameMonth = from.slice(0, 7) === to.slice(0, 7)
  const types = filter === 'All' ? TYPES : [filter]
  types.forEach((type, i) => {
    if (i > 0) doc.addPage()
    const startY = drawHeader(doc, imgs, periodTitle('DAILY TANK INVENTORY', from, to), type.toUpperCase())
    const rows = inventory(data, type, from, to)
    autoTable(doc, {
      ...tableStyle, startY,
      head: [[sameMonth ? 'Day' : 'Date', 'Beg Bal', 'Delivery', 'Replace', 'Total', 'Return', 'Pull Out', 'End Bal']],
      body: rows.map((r) => [sameMonth ? Number(r.date.slice(8)) : shortDate(r.date), r.begin, blank0(r.delivered), r.replace ?? '', r.total, blank0(r.returned), r.pullOut ?? '', r.end]),
      foot: [['TOTAL', '', sum(rows, 'delivered'), blank0(sum(rows, 'replace')), '', sum(rows, 'returned'), blank0(sum(rows, 'pullOut')), '']],
      columnStyles: { 0: { fontStyle: 'bold' }, 7: { fontStyle: 'bold' } },
    })
  })
  doc.save(`RMPH-tank-inventory-${filter.toLowerCase()}-${from}-to-${to}.pdf`)
}

export async function downloadAbgPdf(data, from, to) {
  const imgs = { seal: await loadImage('/capiz-seal.png'), rmph: await loadImage('/rmph-seal.png') }
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const sameMonth = from.slice(0, 7) === to.slice(0, 7)
  const startY = drawHeader(doc, imgs, periodTitle('DAILY ABG INVENTORY', from, to), 'ABG')
  const rows = abgRows(data, from, to)
  autoTable(doc, {
    ...tableStyle, startY,
    head: [[sameMonth ? 'Day' : 'Date', 'Beg Bal', 'Delivered', 'Consumed', 'End Bal']],
    body: rows.map((r) => [sameMonth ? Number(r.date.slice(8)) : shortDate(r.date), r.begin, blank0(r.delivered), blank0(r.consumed), r.end]),
    foot: [['TOTAL', '', sum(rows, 'delivered'), sum(rows, 'consumed'), '']],
    columnStyles: { 0: { fontStyle: 'bold' }, 4: { fontStyle: 'bold' } },
  })
  doc.save(`RMPH-ABG-inventory-${from}-to-${to}.pdf`)
}
