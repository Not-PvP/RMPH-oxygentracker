export const TYPES = ['MO2', 'Portable']
export const PRICES = { MO2: 1530, Portable: 504 }
export const WARD_CODES = ['MW', 'VET', 'NICU', 'PVT', 'ICU', 'SW', 'PW', 'ER', 'OR', 'HDU', 'OBW', 'ORTHO', 'MPAY', 'FPAY', 'MSW', 'FSW', 'FHW', 'HW', 'OPD LANOT']

export const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
export const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const peso = (n) => '₱' + n.toLocaleString()
export const niceDate = (iso) => new Date(iso + 'T00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
export const shortDate = (iso) => new Date(iso + 'T00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
export const daysSince = (iso) => Math.round((new Date(todayISO() + 'T00:00') - new Date(iso + 'T00:00')) / 864e5)
export const monthEnd = (month) => { const [y, m] = month.split('-').map(Number); return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}` }

export const tankNoOk = (no, type) => (type === 'Portable' ? /^\d{3,7}$/ : /^\d{4,7}$/).test(no)
export function parseTanks(text, type) {
  const numbers = [], bad = []
  for (const t of text.split(/[\s,;]+/).filter(Boolean)) (tankNoOk(t, type) ? numbers : bad).push(t)
  return { numbers, bad }
}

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
    const total = balance + delivered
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