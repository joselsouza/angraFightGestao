import { createCipheriv, createECDH, createHmac, createPrivateKey, createPublicKey, randomBytes, sign, type KeyObject } from 'node:crypto'

/**
 * Web Push (RFC 8291, aes128gcm) e VAPID (RFC 8292) só com node:crypto: o mesmo algoritmo do
 * WebPush.java, sem dependências externas.
 */
const RS = 4096

export class ChaveInvalida extends Error {}

export function b64(b: Uint8Array): string {
  return Buffer.from(b).toString('base64url')
}

/** Base64 URL estrito (como o Base64.getUrlDecoder do Java), aceitando também "+/=". */
export function b64d(s: string): Buffer {
  const t = s.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  if (!/^[A-Za-z0-9_-]*$/.test(t) || t.length % 4 === 1) throw new ChaveInvalida('Base64 inválido')
  return Buffer.from(t, 'base64url')
}

/** Ponto P-256 não comprimido (65 bytes, começa com 4) → chave pública; valida que está na curva. */
export function chavePublica(ponto: Buffer): KeyObject {
  if (ponto.length !== 65 || ponto[0] !== 4) throw new ChaveInvalida('Chave pública P-256 inválida')
  try {
    return createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: b64(ponto.subarray(1, 33)), y: b64(ponto.subarray(33, 65)) },
      format: 'jwk',
    })
  } catch {
    throw new ChaveInvalida('Chave pública P-256 inválida')
  }
}

export interface ChavesVapid {
  publica: string
  privada: string
}

export function gerarChaves(): ChavesVapid {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  return { publica: b64(ecdh.getPublicKey()), privada: b64(ecdh.getPrivateKey()) }
}

/** Confere as chaves lidas do banco. */
export function carregarChaves(publica: string, privada: string): ChavesVapid {
  chavePublica(b64d(publica))
  if (b64d(privada).length !== 32) throw new ChaveInvalida('Chave privada VAPID inválida')
  return { publica, privada }
}

const hmac = (chave: Buffer, dados: Buffer) => createHmac('sha256', chave).update(dados).digest()

/** Cifra a mensagem para a inscrição do navegador (corpo aes128gcm). */
export function cifrar(mensagem: Buffer, p256dh: string, auth: string, salt = randomBytes(16)): Buffer {
  const uaPublica = b64d(p256dh)
  chavePublica(uaPublica)
  const efemera = createECDH('prime256v1')
  efemera.generateKeys()
  const asPublica = efemera.getPublicKey()
  const segredo = efemera.computeSecret(uaPublica)

  const prkChave = hmac(b64d(auth), segredo)
  const info = Buffer.concat([Buffer.from('WebPush: info\0', 'ascii'), uaPublica, asPublica])
  const ikm = hmac(prkChave, Buffer.concat([info, Buffer.from([1])]))
  const prk = hmac(salt, ikm)
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16)
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12)

  if (mensagem.length + 1 + 16 > RS) throw new Error('Mensagem grande demais para uma notificação')
  const aes = createCipheriv('aes-128-gcm', cek, nonce)
  const cifrado = Buffer.concat([aes.update(Buffer.concat([mensagem, Buffer.from([2])])), aes.final(), aes.getAuthTag()])

  const cabecalho = Buffer.alloc(21)
  salt.copy(cabecalho, 0)
  cabecalho.writeUInt32BE(RS, 16)
  cabecalho.writeUInt8(asPublica.length, 20)
  return Buffer.concat([cabecalho, asPublica, cifrado])
}

/** Cabeçalho Authorization VAPID: JWT ES256 com aud = origem do serviço de push. */
export function autorizacao(endpoint: string, chaves: ChavesVapid, contato: string, agora: Date): string {
  const url = new URL(endpoint)
  const audiencia = `${url.protocol}//${url.host}`
  const pub = b64d(chaves.publica)
  const privada = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33, 65)), d: chaves.privada },
    format: 'jwk',
  })
  const cab = b64(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const corpo = b64(
    Buffer.from(JSON.stringify({ aud: audiencia, exp: Math.floor(agora.getTime() / 1000) + 12 * 3600, sub: contato })),
  )
  const assinatura = sign('sha256', Buffer.from(`${cab}.${corpo}`), { key: privada, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${cab}.${corpo}.${b64(assinatura)}, k=${chaves.publica}`
}
