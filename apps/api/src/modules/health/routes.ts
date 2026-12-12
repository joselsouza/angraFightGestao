import { Router } from 'express'

export function rotasHealth(): Router {
  const r = Router()
  r.get('/api/health', (_req, res) => {
    res.json({ status: 'UP' })
  })
  return r
}
