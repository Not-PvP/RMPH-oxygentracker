import crypto from 'node:crypto'

// Password the office types to open the app. Set APP_PASSWORD on the host to change it.
const PASSWORD = process.env.APP_PASSWORD || 'cpu2023'
// Signs login tokens. Set TOKEN_SECRET on the host so logins survive a server restart.
const SECRET = process.env.TOKEN_SECRET || crypto.randomBytes(32).toString('hex')
const TOKEN_HOURS = 12

const digest = (s) => crypto.createHash('sha256').update(String(s)).digest()
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url')

export const passwordOk = (given) => crypto.timingSafeEqual(digest(given), digest(PASSWORD))

export function makeToken() {
  const body = Buffer.from(JSON.stringify({ exp: Date.now() + TOKEN_HOURS * 3600e3 })).toString('base64url')
  return `${body}.${sign(body)}`
}

function tokenOk(token) {
  const [body, sig] = String(token || '').split('.')
  if (!body || !sig) return false
  const expected = sign(body)
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()).exp > Date.now() } catch { return false }
}

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || ''
  if (tokenOk(h.startsWith('Bearer ') ? h.slice(7) : '')) return next()
  res.status(401).json({ error: 'Password required' })
}

// 5 wrong passwords per IP per 15 minutes
const fails = new Map()
export function loginLimiter(req, res, next) {
  const now = Date.now(), e = fails.get(req.ip)
  if (e && e.until > now && e.count >= 5) return res.status(429).json({ error: 'Too many wrong attempts. Try again in a few minutes.' })
  next()
}
export function noteLogin(ip, ok) {
  if (ok) return fails.delete(ip)
  const now = Date.now(), e = fails.get(ip)
  if (!e || e.until < now) fails.set(ip, { count: 1, until: now + 15 * 60e3 })
  else e.count++
}
