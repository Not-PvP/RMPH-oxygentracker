// Vercel turns this filename ([...path].js) into a catch-all: every
// request under /api/* lands here, and Vercel wraps the exported Express
// app as a serverless function automatically. The frontend (dist/) is
// served separately by Vercel itself, not by this function.
import app from '../server/app.js'

export default app
