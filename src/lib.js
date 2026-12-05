export const TYPES = ['MO2', 'Portable']
export const PRICES = { MO2: 1530, Portable: 504 }
export const WARD_COLORS = {
  MMW: ['#8ab8f2', '#0f2a4a'],
  FMW: ['#b9efc9', '#10381f'],
  OBGW: ['#fde98a', '#4a3a05'],
  PW: ['#fbcfe8', '#5a1038'],
  ORTHO: ['#a9cdf7', '#0f2a4a'],
  FSW: ['#c5ddfa', '#0f2a4a'],
  MSW: ['#dcebfc', '#0f2a4a'],
  VET: ['#d9f99d', '#2c4a08'],
  PVT: ['#c4b5fd', '#2e1a66'],
  FPAY: ['#d3c8fe', '#2e1a66'],
  MPAY: ['#e0d8fe', '#2e1a66'],
  PPAY: ['#eee9ff', '#2e1a66'],
  'ER ADM': ['#f59c9c', '#5a0f0f'],
  'ER OPD': ['#f9bcbc', '#5a0f0f'],
  'ER OECB': ['#fcd9d9', '#5a0f0f'],
  OR: ['#fed7aa', '#5a2a05'],
  LR: ['#fef9c3', '#4a3a05'],
  NICU: ['#f5a3cb', '#5a1038'],
  ICU: ['#d4a0a7', '#3d0a14'],
  'HDU MAIN': ['#7fdccf', '#0a3a35'],
  'GUGMA HDU': ['#d8b98f', '#43300f'],
  'OPD LANOT': ['#efa8f2', '#4d0f52'],
}
export const WARD_CODES = Object.keys(WARD_COLORS)
export const wardStyle = (w) => {
  const [background, color] = WARD_COLORS[w] || ['#e5e7eb', '#1f2937']
  return { background, color }
}

// Local date (not UTC), so it is correct early in the morning in the Philippines
export const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
export const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const peso = (n) => '₱' + n.toLocaleString()
export const niceDate = (iso) => new Date(iso + 'T00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
export const shortDate = (iso) => new Date(iso + 'T00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
export const daysSince = (iso) => Math.round((new Date(todayISO() + 'T00:00') - new Date(iso + 'T00:00')) / 864e5)
export const monthEnd = (month) => { const [y, m] = month.split('-').map(Number); return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}` }

// MO2 tank numbers are 4 to 7 digits, Portable tank numbers are 3 to 7 digits.
// Several can be typed or pasted at once, separated by spaces, commas or new lines.
export const tankNoOk = (no, type) => (type === 'Portable' ? /^\d{3,7}$/ : /^\d{4,7}$/).test(no)
export function parseTanks(text, type) {
  const numbers = [], bad = []
  for (const t of text.split(/[\s,;]+/).filter(Boolean)) (tankNoOk(t, type) ? numbers : bad).push(t)
  return { numbers, bad }
}

// One row per day from the starting date to `to`; only rows on or after `from` are returned.
// Total = beginning + delivery + replace - pull out. End balance = total - return.
// Delivery is counted from the typed tank numbers; for days with none typed, an older hand-entered count is used.
export function inventory({ records, daily, settings }, type, from, to) {
  const start = settings.date
  const fromTanks = new Map()
  for (const r of records) if (r.tankType === type && r.deliveredDate >= start) fromTanks.set(r.deliveredDate, (fromTanks.get(r.deliveredDate) || 0) + 1)
  const manual = new Map()
  for (const d of daily) if (d.tankType === type) manual.set(d.date, d)
  let balance = settings[type] || 0
  const rows = []
  for (let date = start, i = 0; date <= to && i < 1500; date = addDays(date, 1), i++) {
    const m = manual.get(date) || {}
    const counted = fromTanks.get(date) || 0
    const delivered = counted || m.delivered || 0
    const total = balance + delivered + (m.replace || 0) - (m.pullOut || 0)
    const returned = m.returned || 0
    const end = total - returned
    if (date >= from) rows.push({ date, begin: balance, delivered, counted: counted > 0, manualDelivered: m.delivered ?? null, replace: m.replace ?? null, total, returned, manualReturned: m.returned ?? null, pullOut: m.pullOut ?? null, end })
    balance = end
  }
  return rows
}

export function onHand(data, type) {
  const r = inventory(data, type, todayISO(), todayISO())
  return r.length ? r[0].end : data.settings[type] || 0
}

// ABG: counts only. Balance = previous balance + delivered - consumed.
export function abgRows({ abg, settings }, from, to) {
  const byDate = new Map(abg.map((a) => [a.date, a]))
  let balance = settings.ABG || 0
  const rows = []
  for (let date = settings.date, i = 0; date <= to && i < 1500; date = addDays(date, 1), i++) {
    const a = byDate.get(date) || {}
    const delivered = a.delivered || 0, consumed = a.consumed || 0
    const end = balance + delivered - consumed
    if (date >= from) rows.push({ date, begin: balance, delivered, consumed, manualDelivered: a.delivered ?? null, manualConsumed: a.consumed ?? null, end })
    balance = end
  }
  return rows
}