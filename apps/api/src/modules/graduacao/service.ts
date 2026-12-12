import { FAIXAS, grausMaximos, type Faixa, type TipoPlano } from '@angrafight/shared'
import type { Db } from '../../db.js'
import type { alunos, graduacoes } from '../../generated/prisma/client.js'
import { dataDoBanco, dataParaBanco, type LocalDate } from '../../lib/data.js'
import { NaoEncontradoException, NegocioException } from '../../lib/erros.js'
import { num } from '../../lib/json.js'
import { hoje } from '../../lib/tempo.js'
import {
  calcular,
  escolherPlanos,
  inicioPeriodoGraduacao,
  ordenarStatus,
  type AlunoGraduacao,
  type PlanoFaixa,
  type Regra,
  type StatusGraduacao,
} from './calculo.js'

export interface RegraRequest {
  presencasMinimas: number
  mesesMinimos: number
  mesesMinimosGrau: number | null
}

export interface GraduarRequest {
  alunoId: number
  faixaNova: Faixa
  grausNova: number
  data: LocalDate | null
  observacao: string | null
}

type AlunoBase = Pick<
  alunos,
  | 'id'
  | 'nome'
  | 'foto_miniatura'
  | 'faixa'
  | 'graus'
  | 'data_inicio'
  | 'data_ultima_graduacao'
  | 'graduacao_conferida'
  | 'data_exame_faixa'
>

export function paraCalculo(a: AlunoBase): AlunoGraduacao {
  return {
    id: Number(a.id),
    nome: a.nome,
    foto: a.foto_miniatura,
    faixa: a.faixa as Faixa,
    graus: a.graus,
    dataInicio: dataDoBanco(a.data_inicio),
    dataUltimaGraduacao: dataDoBanco(a.data_ultima_graduacao),
    graduacaoConferida: a.graduacao_conferida,
    dataExameFaixa: dataDoBanco(a.data_exame_faixa),
  }
}

const CAMPOS_ALUNO = {
  id: true,
  nome: true,
  foto_miniatura: true,
  faixa: true,
  graus: true,
  data_inicio: true,
  data_ultima_graduacao: true,
  graduacao_conferida: true,
  data_exame_faixa: true,
} as const

export function graduacaoResponse(
  g: graduacoes & { alunos: { id: bigint; nome: string } },
  planoNovo: string | null = null,
  avisoPlano: string | null = null,
) {
  return {
    id: num(g.id),
    alunoId: num(g.alunos.id),
    alunoNome: g.alunos.nome,
    faixaAnterior: g.faixa_anterior,
    grausAnterior: g.graus_anterior,
    faixaNova: g.faixa_nova,
    grausNova: g.graus_nova,
    data: dataDoBanco(g.data),
    presencasNoPeriodo: g.presencas_no_periodo,
    observacao: g.observacao,
    planoNovo,
    avisoPlano,
  }
}

export class GraduacaoService {
  constructor(private readonly db: Db) {}

  private async mapaRegras(): Promise<Map<string, Regra & { faixa: string }>> {
    const todas = await this.db.regras_graduacao.findMany()
    return new Map(
      todas.map((r) => [
        r.faixa,
        { faixa: r.faixa, presencasMinimas: r.presencas_minimas, mesesMinimos: r.meses_minimos, mesesMinimosGrau: r.meses_minimos_grau },
      ]),
    )
  }

  async listarRegras() {
    const porFaixa = await this.mapaRegras()
    return FAIXAS.map((f) => {
      const r = porFaixa.get(f)
      return r
        ? { faixa: f, presencasMinimas: r.presencasMinimas, mesesMinimos: r.mesesMinimos, mesesMinimosGrau: r.mesesMinimosGrau }
        : { faixa: f, presencasMinimas: 0, mesesMinimos: 0, mesesMinimosGrau: 0 }
    })
  }

  async salvarRegra(faixa: Faixa, req: RegraRequest) {
    const dados = {
      presencas_minimas: req.presencasMinimas,
      meses_minimos: req.mesesMinimos,
      ...(req.mesesMinimosGrau !== null ? { meses_minimos_grau: req.mesesMinimosGrau } : {}),
      atualizado_em: new Date(),
    }
    const r = await this.db.regras_graduacao.upsert({ where: { faixa }, update: dados, create: { faixa, ...dados } })
    return { faixa: r.faixa, presencasMinimas: r.presencas_minimas, mesesMinimos: r.meses_minimos, mesesMinimosGrau: r.meses_minimos_grau }
  }

  /** Dias distintos de treino desde a data (inclusive). */
  private async diasDeTreinoDesde(db: Pick<Db, 'presencas'>, alunoId: bigint, desde: LocalDate): Promise<number> {
    const datas = await db.presencas.findMany({
      where: { aluno_id: alunoId, data: { gte: dataParaBanco(desde) } },
      distinct: ['data'],
      select: { data: true },
    })
    return datas.length
  }

  async status(somenteAptos: boolean): Promise<StatusGraduacao[]> {
    const dia = hoje()
    const porFaixa = await this.mapaRegras()
    const linhas = await this.db.$queryRaw<{ aluno_id: bigint; total: bigint }[]>`
      SELECT a.id AS aluno_id, count(DISTINCT p.data) AS total
      FROM alunos a
      LEFT JOIN presencas p
        ON p.aluno_id = a.id AND p.data >= COALESCE(a.data_ultima_graduacao, a.data_inicio)
      WHERE a.ativo
      GROUP BY a.id`
    const contagem = new Map(linhas.map((l) => [String(l.aluno_id), Number(l.total)]))
    const ativos = await this.db.alunos.findMany({ where: { ativo: true }, orderBy: { nome: 'asc' }, select: CAMPOS_ALUNO })
    const lista = ativos.map((a) => {
      const dados = paraCalculo(a)
      const n = inicioPeriodoGraduacao(dados) === null ? 0 : (contagem.get(String(a.id)) ?? 0)
      return calcular(dados, porFaixa.get(a.faixa) ?? null, n, dia)
    })
    return ordenarStatus(lista.filter((s) => !somenteAptos || s.apto))
  }

  async statusDoAluno(alunoId: bigint): Promise<StatusGraduacao> {
    const a = await this.db.alunos.findUnique({ where: { id: alunoId }, select: CAMPOS_ALUNO })
    if (!a) throw new NaoEncontradoException('Aluno', alunoId)
    const dados = paraCalculo(a)
    const desde = inicioPeriodoGraduacao(dados)
    const noPeriodo = desde === null ? 0 : await this.diasDeTreinoDesde(this.db, a.id, desde)
    const regra = (await this.mapaRegras()).get(a.faixa) ?? null
    return calcular(dados, regra, noPeriodo, hoje())
  }

  async agendarExame(alunoId: bigint, dataExame: LocalDate | null): Promise<StatusGraduacao> {
    const atual = await this.statusDoAluno(alunoId)
    if (dataExame !== null && atual.situacao !== 'APTO_EXAME_FAIXA' && atual.situacao !== 'EXAME_AGENDADO') {
      throw new NegocioException(
        atual.situacao === 'EM_CONFERENCIA'
          ? 'Confira a graduação do aluno antes de agendar o exame.'
          : atual.situacao === 'PODE_RECEBER_GRAU'
            ? 'O aluno ainda tem grau a receber nesta faixa.'
            : 'O aluno ainda não completou o tempo mínimo para o exame de faixa.',
      )
    }
    await this.db.alunos.update({ where: { id: alunoId }, data: { data_exame_faixa: dataParaBanco(dataExame) } })
    return this.statusDoAluno(alunoId)
  }

  async graduar(req: GraduarRequest) {
    const alunoId = BigInt(req.alunoId)
    const a = await this.db.alunos.findUnique({
      where: { id: alunoId },
      select: { ...CAMPOS_ALUNO, plano_id: true },
    })
    if (!a) throw new NaoEncontradoException('Aluno', req.alunoId)
    if (req.grausNova > grausMaximos(req.faixaNova)) {
      throw new NegocioException(`A faixa ${req.faixaNova} permite no máximo ${grausMaximos(req.faixaNova)} graus.`)
    }
    if (req.faixaNova === a.faixa && req.grausNova === a.graus) {
      throw new NegocioException('A nova graduação é igual à atual.')
    }
    const data = req.data ?? hoje()
    const desde = inicioPeriodoGraduacao(paraCalculo(a))

    return this.db.$transaction(async (tx) => {
      const noPeriodo = desde === null ? 0 : await this.diasDeTreinoDesde(tx, a.id, desde)
      const g = await tx.graduacoes.create({
        data: {
          aluno_id: a.id,
          faixa_anterior: a.faixa,
          graus_anterior: a.graus,
          faixa_nova: req.faixaNova,
          graus_nova: req.grausNova,
          data: dataParaBanco(data),
          presencas_no_periodo: noPeriodo,
          observacao: req.observacao,
        },
        include: { alunos: { select: { id: true, nome: true } } },
      })
      const troca = await this.trocarPlanoPelaFaixa(tx, a.faixa as Faixa, a.plano_id, req.faixaNova)
      await tx.alunos.update({
        where: { id: a.id },
        data: {
          faixa: req.faixaNova,
          graus: req.grausNova,
          data_ultima_graduacao: dataParaBanco(data),
          graduacao_conferida: true,
          data_exame_faixa: null,
          ...(troca.planoId !== null ? { plano_id: troca.planoId } : {}),
        },
      })
      return graduacaoResponse(g, troca.planoNovo, troca.aviso)
    })
  }

  private async trocarPlanoPelaFaixa(
    tx: Pick<Db, 'planos'>,
    faixaAtual: Faixa,
    planoAtualId: bigint | null,
    novaFaixa: Faixa,
  ): Promise<{ planoId: bigint | null; planoNovo: string | null; aviso: string | null }> {
    const nenhuma = { planoId: null, planoNovo: null, aviso: null }
    if (novaFaixa === faixaAtual) return nenhuma
    const paraPlanoFaixa = (p: { id: bigint; nome: string; tipo: string; ativo: boolean; plano_faixas: { faixa: string }[] }): PlanoFaixa => ({
      id: Number(p.id),
      nome: p.nome,
      tipo: p.tipo as TipoPlano,
      ativo: p.ativo,
      faixas: p.plano_faixas.map((f) => f.faixa as Faixa),
    })
    const atualDb = planoAtualId
      ? await tx.planos.findUnique({ where: { id: planoAtualId }, include: { plano_faixas: true } })
      : null
    const atual = atualDb ? paraPlanoFaixa(atualDb) : null
    if (atual && atual.faixas.length === 0) return nenhuma
    const ativosDaFaixa = (
      await tx.planos.findMany({
        where: { ativo: true, plano_faixas: { some: { faixa: novaFaixa } } },
        include: { plano_faixas: true },
        orderBy: [{ nome: 'asc' }, { id: 'asc' }],
      })
    ).map(paraPlanoFaixa)
    const candidatos = escolherPlanos(atual, novaFaixa, ativosDaFaixa)
    if (candidatos.length === 1) {
      const p = candidatos[0]!
      if (atual && p.id === atual.id) return nenhuma
      return { planoId: BigInt(p.id), planoNovo: p.nome, aviso: null }
    }
    if (candidatos.length > 1) {
      return {
        planoId: null,
        planoNovo: null,
        aviso: `A faixa ${novaFaixa.toLowerCase()} tem ${candidatos.length} planos vinculados; o plano atual foi mantido. Confira o plano no cadastro do aluno.`,
      }
    }
    return nenhuma
  }

  async historico(alunoId: bigint | undefined) {
    const lista = await this.db.graduacoes.findMany({
      where: alunoId !== undefined ? { aluno_id: alunoId } : {},
      include: { alunos: { select: { id: true, nome: true } } },
      orderBy: [{ data: 'desc' }, { id: 'desc' }],
    })
    return lista.map((g) => graduacaoResponse(g))
  }
}
