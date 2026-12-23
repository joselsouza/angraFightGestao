import type { Db } from '../../db.js'
import { Prisma } from '../../generated/prisma/client.js'
import { compararDatas, dataDoBanco, dataParaBanco, dataValida, type LocalDate } from '../../lib/data.js'
import { NaoEncontradoException, NegocioException } from '../../lib/erros.js'
import { dec, num } from '../../lib/json.js'
import { hoje } from '../../lib/tempo.js'
import { descritoresReconheciveis } from '../aluno/repositorio.js'
import { horaDoBanco, TurmaService } from '../turma/service.js'
import { casar, confianca } from './face-matcher.js'

export interface ItemPresenca {
  alunoId: number
  origem: 'MANUAL' | 'RECONHECIMENTO_FACIAL' | null
  confianca: number | null
}

export interface SalvarPresencaRequest {
  data: LocalDate
  turmaId: number
  horarioId: number | null
  itens: ItemPresenca[]
  removerAusentes: boolean
}

export interface ReconhecimentoRequest {
  data: LocalDate | null
  turmaId: number | null
  rostos: number[][]
}

const INCLUIR = {
  alunos: { select: { id: true, nome: true, faixa: true, graus: true } },
  turmas: true,
  turma_horarios: true,
} as const

type PresencaCompleta = Prisma.presencasGetPayload<{ include: typeof INCLUIR }>

export function presencaResponse(p: PresencaCompleta) {
  const t = p.turmas
  const h = p.turma_horarios
  return {
    id: num(p.id),
    alunoId: num(p.alunos.id),
    alunoNome: p.alunos.nome,
    faixa: p.alunos.faixa,
    graus: p.alunos.graus,
    data: dataDoBanco(p.data),
    origem: p.origem,
    confianca: dec(p.confianca),
    turmaId: t ? num(t.id) : null,
    turmaNome: t ? t.nome : null,
    horarioId: h ? num(h.id) : null,
    horarioInicio: h ? horaDoBanco(h.inicio) : null,
    horarioFim: h ? horaDoBanco(h.fim) : null,
  }
}

function arredondar(v: number): number {
  return Math.round(v * 10_000) / 10_000
}

export class PresencaService {
  private readonly turmas: TurmaService
  private readonly inicio: LocalDate | null

  constructor(
    private readonly db: Db,
    private readonly distanciaMaxima: number,
    inicioPresencas = '',
  ) {
    this.turmas = new TurmaService(db)
    const inicio = inicioPresencas.trim()
    this.inicio = inicio === '' ? null : dataValida(inicio)
  }

  periodo(inicio: LocalDate, fim: LocalDate) {
    return this.db.presencas.findMany({
      where: { data: { gte: dataParaBanco(inicio), lte: dataParaBanco(fim) } },
      include: INCLUIR,
      orderBy: [{ data: 'desc' }, { alunos: { nome: 'asc' } }, { id: 'asc' }],
    })
  }

  async listar(inicio: LocalDate | undefined, fim: LocalDate | undefined, turmaId: bigint | undefined) {
    const i = inicio ?? hoje()
    const f = fim ?? i
    if (compararDatas(f, i) < 0) throw new NegocioException('Data final anterior à inicial.')
    const lista = await this.periodo(i, f)
    return lista.filter((p) => turmaId === undefined || p.turma_id === turmaId).map(presencaResponse)
  }

  async salvar(req: SalvarPresencaRequest) {
    const data = req.data
    if (compararDatas(data, hoje()) > 0) throw new NegocioException('Não é possível salvar presença em data futura.')
    if (this.inicio !== null && compararDatas(data, this.inicio) < 0) {
      const [a, m, d] = this.inicio.split('-')
      throw new NegocioException(`As presenças só são computadas a partir de ${d}/${m}/${a}.`)
    }
    const turma = await this.turmas.buscar(BigInt(req.turmaId))
    let horarioId: bigint | null = null
    if (req.horarioId !== null) {
      const h = await this.db.turma_horarios.findFirst({ where: { id: BigInt(req.horarioId), turma_id: turma.id } })
      if (!h) throw new NegocioException(`Este horário não é da turma ${turma.nome}.`)
      horarioId = h.id
    }

    return this.db.$transaction(async (tx) => {
      const doDia = await tx.presencas.findMany({ where: { data: dataParaBanco(data), turma_id: turma.id } })
      const existentes = new Map(doDia.map((p) => [String(p.aluno_id), p]))
      const enviados = new Map<string, ItemPresenca>()
      for (const item of req.itens) if (!enviados.has(String(item.alunoId))) enviados.set(String(item.alunoId), item)

      let adicionadas = 0
      for (const item of enviados.values()) {
        const ja = existentes.get(String(item.alunoId))
        if (ja) {
          if (horarioId !== null && ja.turma_horario_id !== horarioId) {
            await tx.presencas.update({ where: { id: ja.id }, data: { turma_horario_id: horarioId } })
          }
          continue
        }
        const aluno = await tx.alunos.findUnique({ where: { id: BigInt(item.alunoId) }, select: { id: true } })
        if (!aluno) throw new NaoEncontradoException('Aluno', item.alunoId)
        const facial = item.origem === 'RECONHECIMENTO_FACIAL'
        await tx.presencas.create({
          data: {
            aluno_id: aluno.id,
            data: dataParaBanco(data),
            turma_id: turma.id,
            turma_horario_id: horarioId,
            origem: facial ? 'RECONHECIMENTO_FACIAL' : 'MANUAL',
            confianca:
              facial && item.confianca !== null
                ? new Prisma.Decimal(String(item.confianca)).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP)
                : null,
          },
        })
        adicionadas++
      }

      let removidas = 0
      if (req.removerAusentes) {
        for (const p of existentes.values()) {
          if (!enviados.has(String(p.aluno_id))) {
            await tx.presencas.delete({ where: { id: p.id } })
            removidas++
          }
        }
      }
      return {
        data,
        turmaId: num(turma.id),
        turmaNome: turma.nome,
        adicionadas,
        removidas,
        totalNoDia: existentes.size + adicionadas - removidas,
      }
    })
  }

  async remover(id: bigint): Promise<void> {
    const n = await this.db.presencas.deleteMany({ where: { id } })
    if (n.count === 0) throw new NaoEncontradoException('Presença', id)
  }

  async reconhecer(req: ReconhecimentoRequest) {
    const data = req.data ?? hoje()
    const limite = this.distanciaMaxima
    const candidatos = (await descritoresReconheciveis(this.db)).map((c) => ({ alunoId: c.id, descritor: c.vetor }))
    const resultado = casar(req.rostos, candidatos, limite)

    const ids = resultado.matches.map((m) => m.alunoId)
    const alunos = await this.db.alunos.findMany({
      where: { id: { in: ids } },
      select: { id: true, nome: true, faixa: true, graus: true, foto_miniatura: true },
    })
    const porId = new Map(alunos.map((a) => [String(a.id), a]))
    const doDia = await this.db.presencas.findMany({
      where: { data: dataParaBanco(data), ...(req.turmaId !== null ? { turma_id: BigInt(req.turmaId) } : {}) },
      select: { aluno_id: true },
    })
    const jaPresentes = new Set(doDia.map((p) => String(p.aluno_id)))

    const reconhecidos = resultado.matches.map((m) => {
      const a = porId.get(String(m.alunoId))!
      return {
        indiceRosto: m.indiceRosto,
        alunoId: num(a.id),
        alunoNome: a.nome,
        faixa: a.faixa,
        graus: a.graus,
        foto: a.foto_miniatura,
        distancia: arredondar(m.distancia),
        confianca: arredondar(confianca(m.distancia, limite)),
        jaEstavaPresente: jaPresentes.has(String(a.id)),
      }
    })
    return {
      data,
      totalRostos: req.rostos.length,
      alunosCadastradosComBiometria: candidatos.length,
      reconhecidos,
      rostosNaoReconhecidos: resultado.rostosNaoReconhecidos,
    }
  }

  async totaisPorDia(inicio: LocalDate, fim: LocalDate): Promise<{ data: LocalDate; total: number }[]> {
    const linhas = await this.db.$queryRaw<{ dia: string; total: bigint }[]>`
      SELECT to_char(d::date, 'YYYY-MM-DD') AS dia, count(DISTINCT p.aluno_id) AS total
      FROM generate_series(CAST(${inicio} AS date), CAST(${fim} AS date), interval '1 day') d
      LEFT JOIN presencas p ON p.data = d::date
      GROUP BY d ORDER BY d`
    return linhas.map((l) => ({ data: l.dia, total: Number(l.total) }))
  }
}
