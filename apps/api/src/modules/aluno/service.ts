import { grausMaximos, type Faixa, type Sexo } from '@angrafight/shared'
import type { Db } from '../../db.js'
import type { alunos, planos, responsaveis } from '../../generated/prisma/client.js'
import { dataDoBanco, dataParaBanco, type LocalDate } from '../../lib/data.js'
import { NaoEncontradoException, NegocioException } from '../../lib/erros.js'
import { num } from '../../lib/json.js'
import { hoje } from '../../lib/tempo.js'
import { cpfOuNull } from './documentos.js'
import { gerarMiniatura } from './miniaturas.js'
import { gravarDescritor, idsComRosto, lerMidia } from './repositorio.js'

export const DIMENSAO_DESCRITOR = 128
const TAMANHO_MAX_FOTO = 1_500_000

export interface ResponsavelRequest {
  id: number | null
  nome: string
  cpf: string
  telefone: string
  documento: string | null
  dataNascimento: LocalDate | null
  email: string | null
  sexo: Sexo | null
}

export interface AlunoRequest {
  nome: string
  telefone: string | null
  cpf: string | null
  email: string | null
  dataNascimento: LocalDate
  sexo: Sexo
  foto: string | null
  faceDescriptor: number[] | null
  consentimentoBiometria: boolean
  faixa: Faixa
  graus: number
  dataUltimaGraduacao: LocalDate | null
  planoId: number | null
  diaVencimento: number | null
  dataInicio: LocalDate | null
  ativo: boolean | null
  responsavel: ResponsavelRequest | null
}

export interface ConferenciaGraduacaoRequest {
  faixa: Faixa
  graus: number
  dataUltimaGraduacao: LocalDate | null
}

export type AlunoCompleto = Omit<alunos, 'foto' | 'face_descriptor'> & {
  planos: planos | null
  responsaveis: responsaveis | null
}

export const SEM_MIDIA = { foto: true, face_descriptor: true } as const

export function responsavelResponse(r: responsaveis | null) {
  if (!r) return null
  return {
    id: num(r.id),
    nome: r.nome,
    cpf: r.cpf,
    telefone: r.telefone,
    documento: r.documento,
    dataNascimento: dataDoBanco(r.data_nascimento),
    email: r.email,
    sexo: r.sexo,
  }
}

export function alunoResponse(a: AlunoCompleto, foto: string | null, reconhecivel: boolean) {
  return {
    id: num(a.id),
    nome: a.nome,
    telefone: a.telefone,
    cpf: a.cpf,
    email: a.email,
    dataNascimento: dataDoBanco(a.data_nascimento),
    sexo: a.sexo,
    foto,
    faixa: a.faixa,
    graus: a.graus,
    planoId: a.planos ? num(a.planos.id) : null,
    planoNome: a.planos ? a.planos.nome : null,
    bolsista: a.planos?.tipo === 'BOLSISTA',
    diaVencimento: a.dia_vencimento,
    dataInicio: dataDoBanco(a.data_inicio),
    dataUltimaGraduacao: dataDoBanco(a.data_ultima_graduacao),
    graduacaoConferida: a.graduacao_conferida,
    ativo: a.ativo,
    consentimentoBiometria: a.consentimento_biometria,
    reconhecimentoFacialAtivo: reconhecivel,
    responsavel: responsavelResponse(a.responsaveis),
  }
}

export function validarGraus(faixa: Faixa, graus: number): void {
  if (graus > grausMaximos(faixa)) {
    throw new NegocioException(`A faixa ${faixa} permite no máximo ${grausMaximos(faixa)} graus.`)
  }
}

function textoOuNull(v: string | null): string | null {
  return v === null || v.trim() === '' ? null : v.trim()
}

function emailOuNull(v: string | null): string | null {
  return v === null || v.trim() === '' ? null : v.trim().toLowerCase()
}

type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0]

export class AlunoService {
  constructor(private readonly db: Db) {}

  async listar(busca: string | undefined, ativo: boolean | undefined) {
    const termo = (busca ?? '').trim().toLowerCase()
    const todos = await this.db.alunos.findMany({
      omit: SEM_MIDIA,
      include: { planos: true, responsaveis: true },
      orderBy: { nome: 'asc' },
    })
    const comRosto = await idsComRosto(this.db)
    return todos
      .filter((a) => ativo === undefined || a.ativo === ativo)
      .filter((a) => !termo || a.nome.toLowerCase().includes(termo) || (a.telefone?.includes(termo) ?? false))
      .map((a) =>
        alunoResponse(a, a.foto_miniatura, a.ativo && a.consentimento_biometria && comRosto.has(String(a.id))),
      )
  }

  private async carregar(db: Tx | Db, id: bigint): Promise<AlunoCompleto> {
    const a = await db.alunos.findUnique({ where: { id }, omit: SEM_MIDIA, include: { planos: true, responsaveis: true } })
    if (!a) throw new NaoEncontradoException('Aluno', id)
    return a
  }

  private async completo(db: Tx | Db, id: bigint) {
    const a = await this.carregar(db, id)
    const m = await lerMidia(db, id)
    if (!m) throw new NaoEncontradoException('Aluno', id)
    return alunoResponse(a, m.foto, a.ativo && a.consentimento_biometria && m.temRosto)
  }

  async buscar(id: bigint) {
    return this.completo(this.db, id)
  }

  private static graduacao(atual: { faixa: string; graus: number } | null, faixa: Faixa, graus: number) {
    const mudou = !atual || atual.faixa !== faixa || atual.graus !== graus
    return { faixa, graus, ...(mudou ? { data_exame_faixa: null } : {}) }
  }

  private async salvarResponsavel(tx: Tx, req: ResponsavelRequest): Promise<bigint> {
    const cpf = cpfOuNull(req.cpf)
    if (cpf === null || cpf.length !== 11) throw new NegocioException('CPF do responsável deve ter 11 dígitos.')
    let existente: responsaveis | null
    if (req.id !== null) {
      existente = await tx.responsaveis.findUnique({ where: { id: BigInt(req.id) } })
      if (!existente) throw new NaoEncontradoException('Responsável', req.id)
    } else {
      existente = await tx.responsaveis.findFirst({ where: { cpf } })
    }
    const dados = {
      nome: req.nome.trim(),
      cpf,
      telefone: req.telefone.trim(),
      documento: textoOuNull(req.documento),
      data_nascimento: dataParaBanco(req.dataNascimento),
      email: emailOuNull(req.email),
      sexo: req.sexo,
    }
    const r = existente
      ? await tx.responsaveis.update({ where: { id: existente.id }, data: dados })
      : await tx.responsaveis.create({ data: dados })
    return r.id
  }

  private async aplicar(atual: AlunoCompleto | null, req: AlunoRequest): Promise<bigint> {
    validarGraus(req.faixa, req.graus)
    if (req.foto !== null && req.foto.length > TAMANHO_MAX_FOTO) {
      throw new NegocioException('Foto muito grande. Envie uma imagem menor.')
    }
    if (req.faceDescriptor !== null && req.faceDescriptor.length !== DIMENSAO_DESCRITOR) {
      throw new NegocioException(`Vetor facial inválido (esperado ${DIMENSAO_DESCRITOR} posições).`)
    }
    const cpf = cpfOuNull(req.cpf)
    const ativoAtual = atual ? atual.ativo : true
    const vaiFicarAtivo = req.ativo ?? ativoAtual
    if (cpf !== null && vaiFicarAtivo && (cpf !== atual?.cpf || !ativoAtual)) {
      const outro = await this.db.alunos.findFirst({
        where: { ativo: true, cpf, ...(atual ? { id: { not: atual.id } } : {}) },
        select: { nome: true },
      })
      if (outro) throw new NegocioException(`O CPF informado já está no cadastro de ${outro.nome}.`)
    }

    const midiaAtual = atual ? await lerMidia(this.db, atual.id) : { foto: null, temRosto: false }
    const foto = req.foto === null || req.foto.trim() === '' ? null : req.foto
    const trocarFoto = foto !== midiaAtual?.foto || (foto !== null && atual?.foto_miniatura == null)
    const miniatura = trocarFoto && foto !== null ? await gerarMiniatura(foto) : null

    return this.db.$transaction(
      async (tx) => {
        const responsavelId = req.responsavel === null ? null : await this.salvarResponsavel(tx, req.responsavel)
        let planoId: bigint | null = null
        if (req.planoId !== null) {
          const plano = await tx.planos.findUnique({ where: { id: BigInt(req.planoId) } })
          if (!plano) throw new NaoEncontradoException('Plano', req.planoId)
          planoId = plano.id
        }
        const dados = {
          nome: req.nome.trim(),
          telefone: req.telefone === null ? null : req.telefone.trim(),
          cpf,
          email: emailOuNull(req.email),
          data_nascimento: dataParaBanco(req.dataNascimento),
          sexo: req.sexo,
          ...AlunoService.graduacao(atual, req.faixa, req.graus),
          data_ultima_graduacao: dataParaBanco(req.dataUltimaGraduacao),
          responsavel_id: responsavelId,
          plano_id: planoId,
          ...(req.diaVencimento !== null ? { dia_vencimento: req.diaVencimento } : {}),
          ...(req.dataInicio !== null ? { data_inicio: dataParaBanco(req.dataInicio) } : {}),
          ...(req.ativo !== null ? { ativo: req.ativo } : {}),
          consentimento_biometria: req.consentimentoBiometria,
          ...(trocarFoto ? { foto, foto_miniatura: miniatura } : {}),
        }
        const id = atual
          ? (await tx.alunos.update({ where: { id: atual.id }, data: dados, select: { id: true } })).id
          : (
              await tx.alunos.create({
                data: { ...dados, data_inicio: dataParaBanco(req.dataInicio ?? hoje()), graduacao_conferida: true },
                select: { id: true },
              })
            ).id
        if (!req.consentimentoBiometria || foto === null) await gravarDescritor(tx, id, null)
        else if (req.faceDescriptor !== null) await gravarDescritor(tx, id, req.faceDescriptor)
        return id
      },
      { timeout: 15_000 },
    )
  }

  async criar(req: AlunoRequest) {
    const id = await this.aplicar(null, req)
    return this.completo(this.db, id)
  }

  async atualizar(id: bigint, req: AlunoRequest) {
    const atual = await this.carregar(this.db, id)
    await this.aplicar(atual, req)
    return this.completo(this.db, id)
  }

  async conferirGraduacao(id: bigint, req: ConferenciaGraduacaoRequest) {
    const a = await this.carregar(this.db, id)
    validarGraus(req.faixa, req.graus)
    const brancaZero = req.faixa === 'BRANCA' && req.graus === 0
    if (req.dataUltimaGraduacao === null && !brancaZero) {
      throw new NegocioException('Informe a data da última graduação.')
    }
    await this.db.alunos.update({
      where: { id },
      data: {
        ...AlunoService.graduacao(a, req.faixa, req.graus),
        data_ultima_graduacao: dataParaBanco(req.dataUltimaGraduacao),
        graduacao_conferida: true,
      },
    })
    return this.completo(this.db, id)
  }

  async desativar(id: bigint): Promise<void> {
    await this.carregar(this.db, id)
    await this.db.alunos.update({ where: { id }, data: { ativo: false } })
  }

  async excluir(id: bigint): Promise<void> {
    const a = await this.carregar(this.db, id)
    const vivas = await this.db.cobrancas.count({
      where: { aluno_id: id, status: { notIn: ['ENCERRADA', 'ESTORNADA'] }, NOT: { tipo: 'UNICA', status: 'PAGA' } },
    })
    if (vivas > 0) {
      throw new NegocioException(
        `${a.nome} tem ${vivas} cobrança(s) ativa(s) no Asaas. Exclua-as em Financeiro › Cobranças antes de excluir o aluno.`,
      )
    }
    await this.db.$transaction(async (tx) => {
      await tx.alunos.delete({ where: { id } })
      if (a.responsavel_id !== null && (await tx.alunos.count({ where: { responsavel_id: a.responsavel_id } })) === 0) {
        await tx.responsaveis.delete({ where: { id: a.responsavel_id } })
      }
    })
  }
}
