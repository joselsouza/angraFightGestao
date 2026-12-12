import type { Logger } from 'pino'
import type { Db } from '../../db.js'
import { NegocioException } from '../../lib/erros.js'
import type { Entregador, Notificacao } from './avisos.js'
import { autorizacao, b64d, carregarChaves, chavePublica, ChaveInvalida, cifrar, gerarChaves, type ChavesVapid } from './webpush.js'

const SERVICOS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
  'push.apple.com',
]

export interface Inscricao {
  endpoint: string | null
  p256dh: string | null
  auth: string | null
}

/** JSON da notificação, montado à mão como no Java (mesma ordem e escapes). */
export function notificacaoJson(n: Notificacao | { titulo: string | null; corpo: string | null; url: string | null; tag: string | null }): string {
  const texto = (s: string | null) => {
    if (s === null) return 'null'
    let b = '"'
    for (const c of s) {
      const code = c.charCodeAt(0)
      if (c === '"') b += '\\"'
      else if (c === '\\') b += '\\\\'
      else if (c === '\n') b += '\\n'
      else if (c === '\r') b += '\\r'
      else if (c === '\t') b += '\\t'
      else if (code < 0x20) b += '\\u' + code.toString(16).padStart(4, '0')
      else b += c
    }
    return b + '"'
  }
  return `{"titulo":${texto(n.titulo)},"corpo":${texto(n.corpo)},"url":${texto(n.url)},"tag":${texto(n.tag)}}`
}

export function validarInscricao(i: Inscricao | null): asserts i is { endpoint: string; p256dh: string; auth: string } {
  if (!i || i.endpoint === null || i.p256dh === null || i.auth === null) throw new NegocioException('Inscrição incompleta')
  let url: URL
  try {
    url = new URL(i.endpoint)
  } catch {
    throw new NegocioException('Endereço de notificação inválido')
  }
  const host = url.hostname
  const conhecido = SERVICOS.some((s) => host === s || host.endsWith('.' + s))
  if (url.protocol !== 'https:' || !conhecido) throw new NegocioException('Serviço de notificação não reconhecido')
  try {
    chavePublica(b64d(i.p256dh))
    if (b64d(i.auth).length !== 16) throw new NegocioException('Chave auth inválida')
  } catch (e) {
    if (e instanceof ChaveInvalida) throw new NegocioException('Chaves da inscrição inválidas')
    throw e
  }
}

interface Destino {
  id: bigint
  endpoint: string
  p256dh: string
  auth: string
}

/** Inscrições e envio de Web Push (PushService do Java). Os envios saem numa fila, um por vez. */
export class PushService implements Entregador {
  private chaves: Promise<ChavesVapid> | null = null
  private fila: Promise<void> = Promise.resolve()
  private readonly contato: string

  constructor(
    private readonly db: Db,
    origens: string[],
    private readonly log?: Logger,
  ) {
    this.contato = origens.find((o) => o.startsWith('https://')) ?? 'https://localhost'
  }

  async chavePublica(): Promise<string> {
    return (await this.chavesVapid()).publica
  }

  private chavesVapid(): Promise<ChavesVapid> {
    this.chaves ??= (async () => {
      const ler = () => this.db.push_chaves.findUnique({ where: { id: 1 } })
      let salvas = await ler()
      if (!salvas) {
        const nova = gerarChaves()
        await this.db.$executeRaw`
          INSERT INTO push_chaves (id, publica, privada) VALUES (1, ${nova.publica}, ${nova.privada}) ON CONFLICT (id) DO NOTHING`
        salvas = await ler()
      }
      return carregarChaves(salvas!.publica, salvas!.privada)
    })().catch((e: unknown) => {
      this.chaves = null
      throw e
    })
    return this.chaves
  }

  async inscrever(i: Inscricao | null, usuarioId: bigint | null, alunoId: bigint | null): Promise<void> {
    validarInscricao(i)
    await this.db.$executeRaw`
      INSERT INTO push_inscricoes (endpoint, p256dh, auth, usuario_id, aluno_id)
      VALUES (${i.endpoint}, ${i.p256dh}, ${i.auth}, ${usuarioId}, ${alunoId})
      ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
        usuario_id = EXCLUDED.usuario_id, aluno_id = EXCLUDED.aluno_id`
  }

  async remover(endpoint: string | null, usuarioId: bigint | null, alunoId: bigint | null): Promise<void> {
    await this.db.$executeRaw`
      DELETE FROM push_inscricoes WHERE endpoint = ${endpoint} AND (usuario_id = ${usuarioId} OR aluno_id = ${alunoId})`
  }

  paraAluno(alunoId: number | bigint, n: Notificacao): void {
    this.agendar(async () =>
      this.enviar(await this.db.$queryRaw<Destino[]>`
        SELECT id, endpoint, p256dh, auth FROM push_inscricoes WHERE aluno_id = ${BigInt(alunoId)}`, n),
    )
  }

  paraEquipe(n: Notificacao): void {
    this.agendar(async () =>
      this.enviar(await this.db.$queryRaw<Destino[]>`
        SELECT id, endpoint, p256dh, auth FROM push_inscricoes
        WHERE usuario_id IN (SELECT id FROM usuarios WHERE ativo)`, n),
    )
  }

  paraUsuario(usuarioId: number | bigint, n: Notificacao): void {
    this.agendar(async () =>
      this.enviar(await this.db.$queryRaw<Destino[]>`
        SELECT id, endpoint, p256dh, auth FROM push_inscricoes WHERE usuario_id = ${BigInt(usuarioId)}`, n),
    )
  }

  /** Espera os envios pendentes (usado nos testes e no desligamento). */
  ocioso(): Promise<void> {
    return this.fila
  }

  private agendar(tarefa: () => Promise<void>): void {
    this.fila = this.fila.then(tarefa).catch((e: unknown) => this.log?.warn({ err: e }, 'Falha ao enviar notificações push'))
  }

  private async enviar(destinos: Destino[], n: Notificacao): Promise<void> {
    if (destinos.length === 0) return
    const mensagem = Buffer.from(notificacaoJson(n), 'utf8')
    const vapid = await this.chavesVapid()
    for (const d of destinos) {
      try {
        const r = await fetch(d.endpoint, {
          method: 'POST',
          headers: {
            Authorization: autorizacao(d.endpoint, vapid, this.contato, new Date()),
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: String(2 * 24 * 3600),
            Urgency: 'high',
          },
          body: cifrar(mensagem, d.p256dh, d.auth),
          signal: AbortSignal.timeout(15_000),
        })
        const corpo = await r.text()
        if (r.status === 404 || r.status === 410 || (r.status === 400 && corpo.includes('BadWebPushToken'))) {
          await this.db.push_inscricoes.deleteMany({ where: { id: d.id } })
        } else if (r.status >= 300) {
          this.log?.warn(`Push recusado (${r.status}) por ${new URL(d.endpoint).hostname}: ${corpo}`)
        } else {
          await this.db.$executeRaw`UPDATE push_inscricoes SET ultimo_envio = now() WHERE id = ${d.id}`
        }
      } catch (e) {
        this.log?.warn({ err: e }, `Falha ao enviar push para ${new URL(d.endpoint).hostname}`)
      }
    }
  }
}
