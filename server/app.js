import express from 'express'
import { pool, migrate } from './db.js'
import { passwordOk, makeToken, requireAuth, loginLimiter, noteLogin } from './auth.js'


const app = express()
app.set('trust proxy', 1)
app.use(express.json({ limit: '1mb' }))

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TYPES = ['MO2', 'Portable']
const bad = (res, msg) => res.status(400).json({ error: msg })
const count = (v) => (v === null || v === '' || v === undefined ? null : Number.isInteger(v) && v >= 0 ? v : NaN)

const rowToRecord = (r) => ({
  id: r.id, tankNo: r.tank_no, tankType: r.tank_type, deliveredDate: r.delivered_date,
  consumedDate: r.consumed_date, ward: r.ward, amount: r.amount, note: r.note, unmatched: r.unmatched,
})

let migrated = null
const ensureMigrated = () => (migrated ??= migrate())
app.use(async (_req, res, next) => {
  try { await ensureMigrated(); next() } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }) }
})

app.post('/api/login', loginLimiter, (req, res) => {
  const ok = passwordOk(req.body?.password ?? '')
  noteLogin(req.ip, ok)
  if (!ok) return res.status(401).json({ error: 'Wrong password' })
  res.json({ token: makeToken() })
})

app.use('/api', requireAuth)

app.get('/api/state', async (_req, res, next) => {
  try {
    const [rec, daily, abg, set] = await Promise.all([
      pool.query('SELECT * FROM records ORDER BY delivered_date, created_at'),
      pool.query('SELECT * FROM daily_log'),
      pool.query('SELECT * FROM abg_log'),
      pool.query("SELECT value FROM settings WHERE key = 'start'"),
    ])
    const first = new Date().toISOString().slice(0, 8) + '01'
    res.json({
      records: rec.rows.map(rowToRecord),
      daily: daily.rows.map((r) => ({ date: r.date, tankType: r.tank_type, delivered: r.delivered, returned: r.returned, replace: r.replace_count, pullOut: r.pull_out })),
      abg: abg.rows.map((r) => ({ date: r.date, delivered: r.delivered, consumed: r.consumed })),
      settings: set.rows[0]?.value ?? { date: first, MO2: 0, Portable: 0, ABG: 0 },
    })
  } catch (e) { next(e) }
})

app.post('/api/records', async (req, res, next) => {
  try {
    const list = req.body?.records
    if (!Array.isArray(list) || !list.length || list.length > 1000) return bad(res, 'records must be a list of 1 to 1000')
    for (const r of list) {
      if (!/^[0-9a-f-]{36}$/i.test(r.id) || !DATE.test(r.deliveredDate) || !TYPES.includes(r.tankType) || !(r.tankType === 'Portable' ? /^\d{3,7}$/ : /^\d{4,7}$/).test(r.tankNo))
        return bad(res, 'invalid record')
    }
    await pool.query(
      `INSERT INTO records (id, tank_no, tank_type, delivered_date)
       SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[]) ON CONFLICT (id) DO NOTHING`,
      [list.map((r) => r.id), list.map((r) => r.tankNo), list.map((r) => r.tankType), list.map((r) => r.deliveredDate)],
    )
    res.json({ ok: true })
  } catch (e) { next(e) }
})

app.patch('/api/records', async (req, res, next) => {
  try {
    const { ids, patch } = req.body ?? {}
    if (!Array.isArray(ids) || !ids.length || !patch) return bad(res, 'ids and patch required')
    if ('note' in patch && !('consumedDate' in patch)) {
      const note = String(patch.note || '').trim().slice(0, 200) || null
      await pool.query('UPDATE records SET note = $2 WHERE id = ANY($1::uuid[])', [ids, note])
      return res.json({ ok: true })
    }
    const { consumedDate, ward, amount } = patch
    if (consumedDate !== null && !DATE.test(consumedDate || '')) return bad(res, 'invalid date')
    if (consumedDate && !String(ward || '').trim()) return bad(res, 'ward required')
    if (amount !== null && !Number.isInteger(amount)) return bad(res, 'invalid amount')
    await pool.query(
      'UPDATE records SET consumed_date = $2, ward = $3, amount = $4 WHERE id = ANY($1::uuid[])',
      [ids, consumedDate, consumedDate ? String(ward).trim().toUpperCase() : null, consumedDate ? amount : null],
    )
    res.json({ ok: true })
  } catch (e) { next(e) }
})

app.post('/api/unmatched', async (req, res, next) => {
  try {
    const { id, tankNo, tankType, consumedDate, ward, amount } = req.body ?? {}
    if (!/^[0-9a-f-]{36}$/i.test(id) || !TYPES.includes(tankType) || !(tankType === 'Portable' ? /^\d{3,7}$/ : /^\d{4,7}$/).test(tankNo)
      || !DATE.test(consumedDate || '') || !String(ward || '').trim() || !Number.isInteger(amount)) return bad(res, 'invalid record')
    await pool.query(
      `INSERT INTO records (id, tank_no, tank_type, delivered_date, consumed_date, ward, amount, unmatched)
       VALUES ($1, $2, $3, $4, $4, $5, $6, true) ON CONFLICT (id) DO NOTHING`,
      [id, tankNo, tankType, consumedDate, String(ward).trim().toUpperCase(), amount])
    res.json({ ok: true })
  } catch (e) { next(e) }
})

app.put('/api/unmatched', async (req, res, next) => {
  const { id, recordId } = req.body ?? {}
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(recordId)) return bad(res, 'invalid ids')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const h = (await client.query('SELECT * FROM records WHERE id = $1 AND unmatched FOR UPDATE', [id])).rows[0]
    const t = (await client.query('SELECT * FROM records WHERE id = $1 AND NOT unmatched AND consumed_date IS NULL FOR UPDATE', [recordId])).rows[0]
    if (!h || !t || h.tank_type !== t.tank_type) { await client.query('ROLLBACK'); return bad(res, 'These two tanks cannot be matched') }
    const note = ['Receipt no. ' + t.tank_no, t.note].filter(Boolean).join(' · ').slice(0, 200)
    await client.query('UPDATE records SET tank_no = $2, consumed_date = $3, ward = $4, amount = $5, note = $6 WHERE id = $1', [recordId, h.tank_no, h.consumed_date, h.ward, h.amount, note])
    await client.query('DELETE FROM records WHERE id = $1', [id])
    await client.query('COMMIT')
    res.json({ ok: true })
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); next(e) } finally { client.release() }
})

app.delete('/api/records', async (req, res, next) => {
  try {
    const id = String(req.query.id || '')
    if (!/^[0-9a-f-]{36}$/i.test(id)) return bad(res, 'invalid id')
    await pool.query('DELETE FROM records WHERE id = $1', [id])
    res.json({ ok: true })
  } catch (e) { next(e) }
})

const DAILY_COL = { delivered: 'delivered', returned: 'returned', replace: 'replace_count', pullOut: 'pull_out' }
app.put('/api/daily', async (req, res, next) => {
  try {
    const { date, tankType, field, value } = req.body ?? {}
    const col = DAILY_COL[field], v = count(value)
    if (!DATE.test(date || '') || !TYPES.includes(tankType) || !col || Number.isNaN(v)) return bad(res, 'invalid input')
    await pool.query(
      `INSERT INTO daily_log (date, tank_type, ${col}) VALUES ($1, $2, $3)
       ON CONFLICT (date, tank_type) DO UPDATE SET ${col} = EXCLUDED.${col}`, [date, tankType, v])
    res.json({ ok: true })
  } catch (e) { next(e) }
})

app.put('/api/abg', async (req, res, next) => {
  try {
    const { date, field, value } = req.body ?? {}
    const v = count(value)
    if (!DATE.test(date || '') || !['delivered', 'consumed'].includes(field) || Number.isNaN(v)) return bad(res, 'invalid input')
    await pool.query(
      `INSERT INTO abg_log (date, ${field}) VALUES ($1, $2)
       ON CONFLICT (date) DO UPDATE SET ${field} = EXCLUDED.${field}`, [date, v])
    res.json({ ok: true })
  } catch (e) { next(e) }
})

app.put('/api/settings', async (req, res, next) => {
  try {
    const { date, MO2, Portable, ABG } = req.body ?? {}
    if (!DATE.test(date || '') || ![MO2, Portable, ABG].every((n) => Number.isInteger(n))) return bad(res, 'invalid settings')
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ('start', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [JSON.stringify({ date, MO2, Portable, ABG })])
    res.json({ ok: true })
  } catch (e) { next(e) }
})

app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Server error' }) })

export default app