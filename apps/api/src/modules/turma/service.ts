import type { Db } from '../../db.js'
import type { turma_horarios, turmas } from '../../generated/prisma/client.js'
import { NaoEncontradoException, NegocioException } from '../../lib/erros.js'
import { num } from '../../lib/json.js'

/** "HH:mm:ss" ↔ coluna TIME (o Prisma usa Date em 1970-01-01 UTC). */
export function horaDoBanco(d: Date): string {
  return d.toISOString().slice(11, 19)
}

export function horaParaBanco(h: string): Date {
  return new Date(`1970-01-01T${h}Z`)
}

export interface HorarioDto {
  id: number | null
  diaSemana: number
  inicio: string
  fim: string
}

export function horarioDto(h: turma_horarios): HorarioDto {
  return { id: num(h.id), diaSemana: h.dia_semana, inicio: horaDoBanco(h.inicio), fim: horaDoBanco(h.fim) }
}

function ordenarHorarios<T extends { dia_semana: number; inicio: Date }>(hs: T[]): T[] {
  return [...hs].sort((a, b) => a.dia_semana - b.dia_semana || a.inicio.getTime() - b.inicio.getTime())
}

type TurmaComHorarios = turmas & { turma_horarios: turma_horarios[] }

export function turmaResponse(t: TurmaComHorarios, presencas: number) {
  return {
    id: num(t.id),
    nome: t.nome,
    professor: t.professor,
    descricao: t.descricao,
    ativo: t.ativo,
    horarios: ordenarHorarios(t.turma_horarios).map(horarioDto),
    presencas,
  }
}

export function turmaPortal(t: TurmaComHorarios) {
  return {
    id: num(t.id),
    nome: t.nome,
    professor: t.professor,
    descricao: t.descricao,
    horarios: ordenarHorarios(t.turma_horarios).map(horarioDto),
  }
}

export interface TurmaRequest {
  nome: string
  professor: string | null
  descricao: string | null
  ativo: boolean | null
  horarios: (HorarioDto | null)[] | null
}

function vazioParaNulo(s: string | null): string | null {
  return s === null || s.trim() === '' ? null : s.trim()
}

export class TurmaService {
  constructor(private readonly db: Db) {}

  async listar() {
    const contagem = await this.db.presencas.groupBy({ by: ['turma_id'], _count: { _all: true }, where: { turma_id: { not: null } } })
    const porTurma = new Map(contagem.map((c) => [String(c.turma_id), c._count._all]))
    const todas = await this.db.turmas.findMany({
      orderBy: [{ ativo: 'desc' }, { nome: 'asc' }],
      include: { turma_horarios: true },
    })
    return todas.map((t) => turmaResponse(t, porTurma.get(String(t.id)) ?? 0))
  }

  async listarAtivas() {
    const ativas = await this.db.turmas.findMany({
      where: { ativo: true },
      orderBy: { nome: 'asc' },
      include: { turma_horarios: true },
    })
    return ativas.map(turmaPortal)
  }

  async buscar(id: bigint) {
    const t = await this.db.turmas.findUnique({ where: { id } })
    if (!t) throw new NaoEncontradoException('Turma', id)
    return t
  }

  private validarHorarios(novos: HorarioDto[]): void {
    for (const h of novos) {
      if (!(h.fim > h.inicio)) throw new NegocioException('O horário de término precisa ser depois do início.')
    }
    for (let i = 0; i < novos.length; i++) {
      for (let j = i + 1; j < novos.length; j++) {
        const a = novos[i]!
        const b = novos[j]!
        if (a.diaSemana === b.diaSemana && a.inicio < b.fim && b.inicio < a.fim) {
          throw new NegocioException('Há horários sobrepostos no mesmo dia da semana.')
        }
      }
    }
  }

  private async salvar(id: bigint | null, req: TurmaRequest): Promise<bigint> {
    const novos = (req.horarios ?? []).filter((h): h is HorarioDto => h !== null)
    this.validarHorarios(novos)
    // O Java ordena a lista (dia, início) antes de gravar: os ids novos saem nessa ordem.
    novos.sort((a, b) => a.diaSemana - b.diaSemana || (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0))
    const dados = {
      nome: req.nome.trim(),
      professor: vazioParaNulo(req.professor),
      descricao: vazioParaNulo(req.descricao),
      ...(req.ativo !== null ? { ativo: req.ativo } : {}),
    }
    return this.db.$transaction(async (tx) => {
      const turma = id === null ? await tx.turmas.create({ data: dados }) : await tx.turmas.update({ where: { id }, data: dados })
      const existentes = new Map(
        (await tx.turma_horarios.findMany({ where: { turma_id: turma.id } })).map((h) => [Number(h.id), h]),
      )
      // Igual ao orphanRemoval do JPA: horário com id existente é atualizado; os demais são criados;
      // os que sumiram da lista são apagados.
      const manter = new Set<number>()
      const operacoes: (() => Promise<unknown>)[] = []
      for (const dto of novos) {
        const campos = {
          dia_semana: dto.diaSemana,
          inicio: horaParaBanco(dto.inicio),
          fim: horaParaBanco(dto.fim),
        }
        if (dto.id !== null && existentes.has(dto.id) && !manter.has(dto.id)) {
          manter.add(dto.id)
          const hid = BigInt(dto.id)
          operacoes.push(() => tx.turma_horarios.update({ where: { id: hid }, data: campos }))
        } else {
          operacoes.push(() => tx.turma_horarios.create({ data: { ...campos, turma_id: turma.id } }))
        }
      }
      const remover = [...existentes.keys()].filter((k) => !manter.has(k)).map(BigInt)
      if (remover.length) await tx.turma_horarios.deleteMany({ where: { id: { in: remover } } })
      for (const op of operacoes) await op()
      return turma.id
    })
  }

  private async montar(id: bigint, presencas: number) {
    const t = await this.db.turmas.findUniqueOrThrow({ where: { id }, include: { turma_horarios: true } })
    return turmaResponse(t, presencas)
  }

  async criar(req: TurmaRequest) {
    const id = await this.salvar(null, req)
    return this.montar(id, 0)
  }

  async atualizar(id: bigint, req: TurmaRequest) {
    await this.buscar(id)
    await this.salvar(id, req)
    return this.montar(id, await this.db.presencas.count({ where: { turma_id: id } }))
  }

  async remover(id: bigint): Promise<void> {
    await this.buscar(id)
    if ((await this.db.presencas.count({ where: { turma_id: id } })) > 0) {
      await this.db.turmas.update({ where: { id }, data: { ativo: false } })
    } else {
      await this.db.turmas.delete({ where: { id } })
    }
  }
}
