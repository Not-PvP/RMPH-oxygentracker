// One-time import of the November 2026 data:  npm run seed
// Safe to run twice: it stops if the records table already has data.
import fs from 'node:fs'
import { pool, migrate } from './db.js'

await migrate()
const { rows } = await pool.query('SELECT count(*)::int AS n FROM records')
if (rows[0].n > 0 && !process.argv.includes('--force')) {
  console.log(`records table already has ${rows[0].n} rows, nothing imported (use --force to add anyway)`)
  await pool.end(); process.exit(0)
}
const seed = JSON.parse(fs.readFileSync(new URL('./seed/november.json', import.meta.url)))

for (let i = 0; i < seed.records.length; i += 200) {
  const part = seed.records.slice(i, i + 200)
  await pool.query(
    `INSERT INTO records (id, tank_no, tank_type, delivered_date, consumed_date, ward, amount, note)
     SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::int[], $8::text[])`,
    ['id', 'tankNo', 'tankType', 'deliveredDate', 'consumedDate', 'ward', 'amount', 'note'].map((k) => part.map((r) => r[k] ?? null)),
  )
}
for (const d of seed.daily) {
  await pool.query(
    `INSERT INTO daily_log (date, tank_type, delivered, returned, replace_count, pull_out) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (date, tank_type) DO UPDATE SET delivered = EXCLUDED.delivered, returned = EXCLUDED.returned`,
    [d.date, d.tankType, d.delivered ?? null, d.returned ?? null, d.replace ?? null, d.pullOut ?? null])
}
await pool.query(
  `INSERT INTO settings (key, value) VALUES ('start', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  [JSON.stringify({ ABG: 0, ...seed.settings })])
console.log(`Imported ${seed.records.length} tanks, ${seed.daily.length} daily count rows, starting balances`)
await pool.end()
