import cors from 'cors'
import type { RequestHandler } from 'express'

export function corsDaApi(origens: string[]): RequestHandler[] {
  const permitidas = new Set(origens)
  const recusar: RequestHandler = (req, res, next) => {
    const origem = req.headers.origin
    if (!origem || permitidas.has(origem)) return next()
    const propria = `${req.protocol}://${req.get('host')}`
    if (origem === propria) return next()
    res.status(403).type('text/plain').send('Invalid CORS request')
  }
  const corsMw = cors({
    origin: [...permitidas],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 3600,
    optionsSuccessStatus: 200,
  })
  return [recusar, corsMw]
}
