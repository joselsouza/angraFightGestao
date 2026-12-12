import { createDecipheriv, createECDH, createHmac, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { AvisosPush, type Entregador, type Notificacao } from '../src/modules/push/avisos.js'
import { notificacaoJson } from '../src/modules/push/service.js'
import { autorizacao, b64, b64d, carregarChaves, cifrar, comTamanho, gerarChaves } from '../src/modules/push/webpush.js'
import { ambienteDeTeste, loginEquipe, tokenAluno } from './helpers.js'

const t = ambienteDeTeste()
const hmac = (k: Buffer, d: Buffer) => createHmac('sha256', k).update(d).digest()

function decifrar(corpo: Buffer, navegador: ReturnType<typeof createECDH>, auth: Buffer): string {
  const salt = corpo.subarray(0, 16)
  expect(corpo.readUInt32BE(16)).toBe(4096)
  const n = corpo.readUInt8(20)
  const asPublica = corpo.subarray(21, 21 + n)
  const cifrado = corpo.subarray(21 + n)
  const uaPublica = navegador.getPublicKey()
  const prkChave = hmac(auth, navegador.computeSecret(asPublica))
  const ikm = hmac(prkChave, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublica, asPublica, Buffer.from([1])]))
  const prk = hmac(salt, ikm)
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16)
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12)
  const aes = createDecipheriv('aes-128-gcm', cek, nonce)
  aes.setAuthTag(cifrado.subarray(cifrado.length - 16))
  const claro = Buffer.concat([aes.update(cifrado.subarray(0, cifrado.length - 16)), aes.final()])
  expect(claro.at(-1)).toBe(2)
  return claro.subarray(0, claro.length - 1).toString('utf8')
}

function navegador() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = randomBytes(16)
  return { ecdh, auth, p256dh: b64(ecdh.getPublicKey()), authB64: b64(auth) }
}

describe('Web Push (port do WebPushTest)', () => {
  it('o navegador consegue decifrar', () => {
    const nav = navegador()
    const msg = '{"titulo":"Pagamento confirmado: João Silva"}'
    expect(decifrar(cifrar(Buffer.from(msg), nav.p256dh, nav.authB64), nav.ecdh, nav.auth)).toBe(msg)
  })

  it('chaves VAPID sobrevivem ao banco', () => {
    const c = gerarChaves()
    const lidas = carregarChaves(c.publica, c.privada)
    expect(lidas.publica).toBe(c.publica)
    expect(lidas.publica).toHaveLength(87)
    expect(b64d(lidas.privada)).toHaveLength(32)
  })

  it('chave privada com zero à esquerda continua com 32 bytes e assina', () => {
    const ecdh = createECDH('prime256v1')
    const d = Buffer.alloc(32, 7)
    d[0] = 0
    ecdh.setPrivateKey(d)
    expect(ecdh.getPrivateKey()).toHaveLength(31)
    expect(comTamanho(ecdh.getPrivateKey(), 32).equals(d)).toBe(true)
    const c = carregarChaves(b64(ecdh.getPublicKey()), b64(comTamanho(ecdh.getPrivateKey(), 32)))
    expect(autorizacao('https://fcm.googleapis.com/fcm/send/abc', c, 'https://academia.pages.dev', new Date('2026-11-12T12:00:00Z'))).toMatch(/^vapid t=ey/)
    for (let i = 0; i < 3000; i++) {
      const g = gerarChaves()
      expect(b64d(g.privada)).toHaveLength(32)
    }
  })

  it('autorização tem JWT ES256 e a chave pública', () => {
    const c = gerarChaves()
    const a = autorizacao('https://fcm.googleapis.com/fcm/send/abc', c, 'https://academia.pages.dev', new Date('2026-11-12T12:00:00Z'))
    expect(a.startsWith('vapid t=ey')).toBe(true)
    expect(a.endsWith(', k=' + c.publica)).toBe(true)
    const claims = JSON.parse(Buffer.from(a.substring(8).split('.')[1]!, 'base64url').toString()) as Record<string, unknown>
    expect(claims).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'https://academia.pages.dev', exp: 1_794_528_000 })
  })
})

describe('avisos de push (port do AvisosPushTest)', () => {
  beforeEach(() => t.limpar())

  function comEntregador() {
    const enviados: { para: string; n: Notificacao }[] = []
    const e: Entregador = {
      paraAluno: (id, n) => enviados.push({ para: `aluno:${id}`, n }),
      paraEquipe: (n) => enviados.push({ para: 'equipe', n }),
    }
    const avisos = new AvisosPush(t.db)
    avisos.entregador = e
    return { avisos, enviados }
  }

  it('pagamento confirmado vai para a equipe com o nome do aluno, uma vez só', async () => {
    const { avisos, enviados } = comEntregador()
    await avisos.pagamentoConfirmado('pay_1', 'João Silva', 150, 'Mensalidade de dezembro/2026', '/financeiro/mensalidades')
    await avisos.pagamentoConfirmado('pay_1', 'João Silva', 10, null, '/')
    expect(enviados).toEqual([
      {
        para: 'equipe',
        n: { titulo: 'Pagamento confirmado: João Silva', corpo: 'R$ 150,00 · Mensalidade de dezembro/2026', url: '/financeiro/mensalidades', tag: 'pagamento-pay_1' },
      },
    ])
  })

  it('nova mensalidade e nova cobrança vão só para o aluno', async () => {
    const { avisos, enviados } = comEntregador()
    await avisos.novaMensalidade(9, 7, 'Mensalidade de dezembro/2026', 150, '2026-12-10')
    await avisos.novaCobranca('pay_9', 7, 'Kimono', 320.5, '2026-11-20')
    expect(enviados.map((e) => [e.para, e.n.titulo, e.n.corpo, e.n.url])).toEqual([
      ['aluno:7', 'Nova mensalidade', 'Mensalidade de dezembro/2026 · R$ 150,00 · vence em 10/12/2026', '/financeiro'],
      ['aluno:7', 'Nova cobrança', 'Kimono · R$ 320,50 · vence em 20/11/2026', '/financeiro'],
    ])
  })

  it('JSON escapa aspas e quebras como o Java', () => {
    expect(notificacaoJson({ titulo: 'A "b"', corpo: 'c\nd', url: '/', tag: null })).toBe('{"titulo":"A \\"b\\"","corpo":"c\\nd","url":"/","tag":null}')
  })
})

describe('rotas de push (port do PushSegurancaTest) e envio', () => {
  const recebidos: { cabecalhos: Record<string, unknown>; corpo: Buffer }[] = []
  let status = 201
  const servidor = createServer((req, res) => {
    const partes: Buffer[] = []
    req.on('data', (p: Buffer) => partes.push(p))
    req.on('end', () => {
      recebidos.push({ cabecalhos: req.headers, corpo: Buffer.concat(partes) })
      res.writeHead(status).end()
    })
  })
  afterAll(() => new Promise<void>((ok) => servidor.close(() => ok())))
  beforeEach(async () => {
    await t.limpar()
    recebidos.length = 0
    status = 201
  })

  it('chave pública não precisa de login e é sempre a mesma', async () => {
    const a = await request(t.app).get('/api/push/chave')
    expect(a.status).toBe(200)
    expect(a.body.chavePublica).toHaveLength(87)
    expect((await request(t.app).get('/api/push/chave')).body).toEqual(a.body)
  })

  it('cada perfil só usa as próprias rotas e inscreve o próprio aparelho', async () => {
    const nav = navegador()
    const insc = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: nav.p256dh, auth: nav.authB64 }
    const aluno = await t.db.alunos.create({ data: { nome: 'Ana', data_inicio: new Date('2026-01-01') } })
    const equipe = await loginEquipe(t, 'INSTRUTOR')
    expect((await request(t.app).post('/api/push/inscricao').set('Authorization', tokenAluno(t, aluno)).send(insc)).status).toBe(403)
    expect((await request(t.app).post('/api/aluno/push/inscricao').set('Authorization', equipe).send(insc)).status).toBe(403)
    expect((await request(t.app).post('/api/aluno/push/inscricao').set('Authorization', tokenAluno(t, aluno)).send(insc)).status).toBe(204)
    let salva = await t.db.push_inscricoes.findFirstOrThrow()
    expect([salva.aluno_id, salva.usuario_id]).toEqual([aluno.id, null])
    expect((await request(t.app).post('/api/push/inscricao').set('Authorization', equipe).send(insc)).status).toBe(204)
    salva = await t.db.push_inscricoes.findFirstOrThrow()
    expect([salva.aluno_id, salva.usuario_id !== null]).toEqual([null, true])
    const ruim = await request(t.app).post('/api/push/inscricao').set('Authorization', equipe).send({ ...insc, endpoint: 'https://malicioso.com/x' })
    expect(ruim.body.detail).toBe('Serviço de notificação não reconhecido')
    const auth = await request(t.app).post('/api/push/inscricao').set('Authorization', equipe).send({ ...insc, auth: 'abc' })
    expect(auth.body.detail).toBe('Chave auth inválida')
    const chaves = await request(t.app).post('/api/push/inscricao').set('Authorization', equipe).send({ ...insc, p256dh: 'a!b' })
    expect(chaves.body.detail).toBe('Chaves da inscrição inválidas')
    expect((await request(t.app).post('/api/push/inscricao').set('Authorization', equipe).send({})).body.detail).toBe('Inscrição incompleta')
    expect((await request(t.app).post('/api/push/inscricao/remover').set('Authorization', equipe).send({ endpoint: insc.endpoint })).status).toBe(204)
    expect(await t.db.push_inscricoes.count()).toBe(0)
  })

  it('envia a notificação cifrada com VAPID e apaga a inscrição que o serviço diz não existir mais', async () => {
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/push/1`
    const nav = navegador()
    const equipe = await loginEquipe(t)
    const u = await t.db.usuarios.findFirstOrThrow()
    await t.db.push_inscricoes.create({ data: { endpoint: url, p256dh: nav.p256dh, auth: nav.authB64, usuario_id: u.id } })
    expect((await request(t.app).post('/api/push/teste').set('Authorization', equipe)).status).toBe(204)
    await t.ctx.push.ocioso()
    expect(recebidos).toHaveLength(1)
    expect(recebidos[0]!.cabecalhos).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: '172800', urgency: 'high' })
    expect(String(recebidos[0]!.cabecalhos.authorization)).toMatch(/^vapid t=ey.+, k=B/)
    expect(JSON.parse(decifrar(recebidos[0]!.corpo, nav.ecdh, nav.auth))).toEqual({
      titulo: 'Notificações ativadas',
      corpo: 'Você será avisado quando um pagamento for confirmado.',
      url: '/',
      tag: 'teste',
    })
    expect((await t.db.push_inscricoes.findFirstOrThrow()).ultimo_envio).not.toBeNull()
    status = 410
    t.ctx.push.paraEquipe({ titulo: 'x', corpo: 'y', url: '/', tag: 'z' })
    await t.ctx.push.ocioso()
    expect(await t.db.push_inscricoes.count()).toBe(0)
  })
})
