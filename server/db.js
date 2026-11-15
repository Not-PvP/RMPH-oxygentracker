import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) { console.error('DATABASE_URL is not set'); process.exit(1) }

// Hosted Postgres (Neon, Supabase, Railway...) usually needs SSL; local does not.
const local = /localhost|127\.0\.0\.1/.test(url)
export const pool = new pg.Pool({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false }, max: 5 })

// Dates are stored as plain 'YYYY-MM-DD' text so time zones can never shift them.
export async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS records (
      id            uuid PRIMARY KEY,
      tank_no       text NOT NULL,
      tank_type     text NOT NULL DEFAULT 'MO2' CHECK (tank_type IN ('MO2','Portable')),
      delivered_date text NOT NULL CHECK (delivered_date ~ '^\\d{4}-\\d{2}-\\d{2}$'),
      consumed_date text CHECK (consumed_date ~ '^\\d{4}-\\d{2}-\\d{2}$'),
      ward          text,
      amount        integer,
      note          text,
      created_at    timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS records_delivered_idx ON records (delivered_date);
    CREATE INDEX IF NOT EXISTS records_consumed_idx ON records (consumed_date);
    CREATE INDEX IF NOT EXISTS records_tank_idx ON records (tank_no);

    -- Manual daily counts (return, replace, pull out; delivery for tanks without numbers)
    CREATE TABLE IF NOT EXISTS daily_log (
      date          text NOT NULL CHECK (date ~ '^\\d{4}-\\d{2}-\\d{2}$'),
      tank_type     text NOT NULL CHECK (tank_type IN ('MO2','Portable')),
      delivered     integer CHECK (delivered >= 0),
      returned      integer CHECK (returned >= 0),
      replace_count integer CHECK (replace_count >= 0),
      pull_out      integer CHECK (pull_out >= 0),
      PRIMARY KEY (date, tank_type)
    );

    -- ABG: counts only, no tank numbers
    CREATE TABLE IF NOT EXISTS abg_log (
      date      text PRIMARY KEY CHECK (date ~ '^\\d{4}-\\d{2}-\\d{2}$'),
      delivered integer CHECK (delivered >= 0),
      consumed  integer CHECK (consumed >= 0)
    );

    CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value jsonb NOT NULL);
  `)
}
