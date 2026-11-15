import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import app from './app.js'

// Used for a normal, long-running server (local dev, Railway, Render).
// On Vercel, api/[...path].js wraps server/app.js directly and Vercel serves
// dist/ on its own, so this file is never loaded there.
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
app.use(express.static(dist))
app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')))

const port = process.env.PORT || 3001
app.listen(port, () => console.log(`RMPH Oxygen Tracker on port ${port}`))
