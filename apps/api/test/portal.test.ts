import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_FALHAS } from '../src/modules/portal/tentativas.js'
import { ambienteDeTeste, loginEquipe, tokenAluno } from './helpers.js'

const t = ambienteDeTeste()
const CPF = '12345678901'
let aluno: { id: bigint; nome: string }
let equipe: string
const d = (s: string) => new Date(s + 'T00:00:00Z')

beforeEach(async () => {
  await t.limpar()
  t.ctx.tentativas.limpar(CPF)
  t.ctx.tentativas.limpar('99999999999')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-12T12:00:00Z'))
  equipe = await loginEquipe(t)
  aluno = await t.db.alunos.create({ data: { nome: 'Fulano', cpf: CPF, plano_id: 1n, data_inicio: d('2026-01-01') } })
})
afterEach(() => vi.useRealTimers())

const login = (senha: string, cpf = '123.456.789-01') => request(t.app).post('/api/aluno/auth/login').send({ cpf, senha })
const comAluno = (r: request.Test) => r.set('Authorization', tokenAluno(t, aluno))
const trocar = (senhaAtual: string | null, novaSenha: string) =>
  comAluno(request(t.app).put('/api/aluno/me/senha')).send({ senhaAtual, novaSenha })

describe('portal do aluno (port do PortalAlunoServiceTest)', () => {
  it('entra com CPF formatado e senha padrão e registra o último login', async () => {
    const r = await login('123456')
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ nome: 'Fulano', perfil: 'ALUNO', senhaPadrao: true })
    expect((await t.db.aluno_acessos.findUniqueOrThrow({ where: { aluno_id: aluno.id } })).ultimo_login).not.toBeNull()
    const me = await request(t.app).get('/api/aluno/me').set('Authorization', 'Bearer ' + r.body.token)
    expect(me.body).toEqual({ nome: 'Fulano', cpf: CPF, telefone: null, email: null, faixa: 'BRANCA', graus: 0, planoNome: 'Mensal Adulto', senhaPadrao: true })
  })

  it('recusa senha errada, CPF inexistente e aluno desativado', async () => {
    const errada = await login('errada')
    expect(errada.status).toBe(401)
    expect(errada.body).toMatchObject({ detail: 'CPF ou senha inválidos.', status: 401, title: 'Unauthorized' })
    expect((await login('123456', '99999999999')).status).toBe(401)
    expect((await login('123456', '123')).status).toBe(401)
    await t.db.alunos.update({ where: { id: aluno.id }, data: { ativo: false } })
    expect((await login('123456')).status).toBe(401)
  })

  it('bloqueia depois de cinco erros', async () => {
    for (let i = 0; i < MAX_FALHAS; i++) expect((await login('errada')).status).toBe(401)
    const r = await login('123456')
    expect(r.status).toBe(429)
    expect(r.body.detail).toBe('Muitas tentativas com este CPF. Aguarde 15 minutos e tente de novo.')
    vi.setSystemTime(new Date('2026-11-12T12:16:00Z'))
    expect((await login('123456')).status).toBe(200)
  })

  it('troca a senha, passa a usar a nova e a equipe pode redefinir', async () => {
    expect((await trocar('123456', 'minhaSenha9')).status).toBe(204)
    expect((await login('123456')).status).toBe(401)
    expect((await login('minhaSenha9')).body.senhaPadrao).toBe(false)
    const sit = await request(t.app).get(`/api/alunos/${aluno.id}/acesso`).set('Authorization', equipe)
    expect(sit.body).toMatchObject({ senhaPadrao: false })
    expect(sit.body.senhaAlteradaEm).toMatch(/-03:00$/)
    const red = await request(t.app).post(`/api/alunos/${aluno.id}/acesso/redefinir`).set('Authorization', equipe)
    expect(red.body).toMatchObject({ senhaPadrao: true, senhaAlteradaEm: null })
    expect((await login('123456')).body.senhaPadrao).toBe(true)
    expect((await request(t.app).get('/api/alunos/999/acesso').set('Authorization', equipe)).status).toBe(404)
  })

  it('primeiro acesso cria a senha sem pedir a atual, mas não aceita a padrão; depois exige a atual', async () => {
    expect((await trocar(null, '123456')).body.detail).toBe('Escolha uma senha diferente da senha padrão.')
    expect((await trocar(null, 'curta')).body.detail).toBe('novaSenha: deve ter entre 6 e 72 caracteres')
    expect((await trocar(null, 'minhaSenha9')).status).toBe(204)
    expect((await trocar(null, 'outra123')).body.detail).toBe('A senha atual não confere.')
    expect((await trocar('errada', 'outra123')).body.detail).toBe('A senha atual não confere.')
    expect((await trocar('minhaSenha9', 'outra123')).status).toBe(204)
    expect((await login('outra123')).body.senhaPadrao).toBe(false)
  })

  it('com a senha padrão não vê dados financeiros nem edita o perfil (403)', async () => {
    for (const rota of ['mensalidades', 'cobrancas', 'evolucao', 'presencas', 'graduacoes']) {
      const r = await comAluno(request(t.app).get(`/api/aluno/me/${rota}`))
      expect(r.status).toBe(403)
      expect(r.body.detail).toBe('Crie a sua senha antes de continuar.')
    }
    expect((await comAluno(request(t.app).put('/api/aluno/me')).send({ nome: 'X' })).status).toBe(403)
  })

  it('CPF duplicado entre ativos pede para procurar a recepção', async () => {
    await t.db.alunos.create({ data: { nome: 'Outro', cpf: CPF, data_inicio: d('2026-01-01') } })
    expect((await login('123456')).body.detail).toBe('Há mais de um cadastro com este CPF. Procure a recepção da academia.')
  })

  it('perfil atualiza só os dados permitidos', async () => {
    await trocar(null, 'minhaSenha9')
    const r = await comAluno(request(t.app).put('/api/aluno/me')).send({ nome: ' Fulano Silva ', telefone: '(24) 99999-0000', email: 'F@X.COM', cpf: '000' })
    expect(r.body).toMatchObject({ nome: 'Fulano Silva', telefone: '24999990000', email: 'f@x.com', cpf: CPF })
  })

  it('mensalidades escondem canceladas e o link das pagas; cobranças escondem estornadas/encerradas e marcam vencidas', async () => {
    await trocar(null, 'minhaSenha9')
    const m = (status: string, link: string | null, competencia: string) => ({
      aluno_id: aluno.id,
      status,
      link_pagamento: link,
      valor: 150,
      competencia: d(competencia),
      vencimento: d(competencia.slice(0, 8) + '10'),
    })
    await t.db.mensalidades.createMany({
      data: [m('PENDENTE', 'https://pagar/1', '2026-10-01'), m('PAGO', 'https://pagar/2', '2026-09-01'), m('CANCELADO', null, '2026-08-01')],
    })
    const ms = await comAluno(request(t.app).get('/api/aluno/me/mensalidades'))
    expect(ms.body.map((x: { status: string; link: string | null; atrasada: boolean }) => [x.status, x.link, x.atrasada])).toEqual([
      ['PENDENTE', 'https://pagar/1', true],
      ['PAGO', null, false],
    ])
    const c = (asaas: string, status: string, venc: string, link: string | null) => ({
      aluno_id: aluno.id, tipo: 'UNICA', forma: 'PIX', valor: 80, descricao: 'Kimono', asaas_id: asaas, status, vencimento: d(venc), link_pagamento: link,
    })
    await t.db.cobrancas.createMany({
      data: [
        c('a', 'PENDENTE', '2026-11-05', 'https://pagar/a'),
        c('b', 'PENDENTE', '2026-11-20', 'https://pagar/b'),
        c('c', 'PAGA', '2026-10-05', 'https://pagar/c'),
        c('d', 'ESTORNADA', '2026-09-05', null),
        c('e', 'ENCERRADA', '2026-08-05', null),
      ],
    })
    const cs = await comAluno(request(t.app).get('/api/aluno/me/cobrancas'))
    expect(cs.body.map((x: { status: string; link: string | null }) => [x.status, x.link])).toEqual([
      ['PENDENTE', 'https://pagar/b'],
      ['VENCIDA', 'https://pagar/a'],
      ['PAGA', null],
    ])
  })

  it('evolução conta dias de treino na semana (segunda a domingo) e no mês, sem dados de graduação', async () => {
    await trocar(null, 'minhaSenha9')
    const turma = await t.db.turmas.create({ data: { nome: 'Adulto' } })
    const p = (data: string) => ({ aluno_id: aluno.id, data: d(data), origem: 'MANUAL', turma_id: turma.id })
    await t.db.presencas.createMany({ data: [p('2026-11-09'), p('2026-11-10'), p('2026-11-03'), p('2026-10-31')] })
    await t.db.presencas.create({ data: { aluno_id: aluno.id, data: d('2026-11-10'), origem: 'MANUAL' } })
    const e = await comAluno(request(t.app).get('/api/aluno/me/evolucao'))
    expect(e.body).toEqual({ semanaInicio: '2026-11-09', semanaFim: '2026-11-15', aulasNaSemana: 2, mesInicio: '2026-11-01', mesFim: '2026-11-30', aulasNoMes: 3 })
    vi.setSystemTime(new Date('2026-11-01T15:00:00Z'))
    const domingo = await comAluno(request(t.app).get('/api/aluno/me/evolucao'))
    expect(domingo.body).toMatchObject({ semanaInicio: '2026-10-26', semanaFim: '2026-11-01', mesInicio: '2026-11-01' })
  })

  it('presenças e graduações são só do próprio aluno e sem dados internos', async () => {
    await trocar(null, 'minhaSenha9')
    const turma = await t.db.turmas.create({ data: { nome: 'Adulto noite', turma_horarios: { create: { dia_semana: 2, inicio: new Date('1970-01-01T19:30:00Z'), fim: new Date('1970-01-01T21:00:00Z') } } }, include: { turma_horarios: true } })
    await t.db.presencas.create({
      data: { aluno_id: aluno.id, data: d('2026-11-10'), origem: 'RECONHECIMENTO_FACIAL', confianca: 0.91, turma_id: turma.id, turma_horario_id: turma.turma_horarios[0]!.id },
    })
    const outro = await t.db.alunos.create({ data: { nome: 'Outro', data_inicio: d('2026-01-01') } })
    await t.db.presencas.create({ data: { aluno_id: outro.id, data: d('2026-11-10'), origem: 'MANUAL' } })
    await t.db.graduacoes.create({
      data: { aluno_id: aluno.id, faixa_anterior: 'ROXA', graus_anterior: 1, faixa_nova: 'ROXA', graus_nova: 2, data: d('2026-05-01'), presencas_no_periodo: 48, observacao: 'anotação interna' },
    })
    const ps = await comAluno(request(t.app).get('/api/aluno/me/presencas?alunoId=' + outro.id))
    expect(ps.body).toEqual([{ data: '2026-11-10', turma: 'Adulto noite', horario: '19:30:00', origem: 'RECONHECIMENTO_FACIAL' }])
    const gs = await comAluno(request(t.app).get('/api/aluno/me/graduacoes'))
    expect(gs.body).toEqual([{ data: '2026-05-01', faixaAnterior: 'ROXA', grausAnterior: 1, faixaNova: 'ROXA', grausNova: 2, presencasNoPeriodo: 48 }])
  })

  it('aluno desativado perde o acesso (401)', async () => {
    await trocar(null, 'minhaSenha9')
    await t.db.alunos.update({ where: { id: aluno.id }, data: { ativo: false } })
    const r = await comAluno(request(t.app).get('/api/aluno/me/evolucao'))
    expect(r.status).toBe(401)
    expect(r.body.detail).toBe('Acesso encerrado. Procure a academia.')
  })
})

describe('segurança do portal (port do PortalSegurancaTest)', () => {
  it('aluno não acessa a API da equipe e a equipe não usa o portal', async () => {
    expect((await comAluno(request(t.app).get('/api/alunos'))).status).toBe(403)
    expect((await comAluno(request(t.app).get(`/api/graduacao/status/aluno/${aluno.id}`))).status).toBe(403)
    expect((await comAluno(request(t.app).get('/api/presencas'))).status).toBe(403)
    for (const rota of ['/api/aluno/me', '/api/aluno/me/evolucao', '/api/aluno/me/presencas', '/api/aluno/me/graduacoes']) {
      expect((await request(t.app).get(rota).set('Authorization', equipe)).status).toBe(403)
      expect((await request(t.app).get(rota)).status).toBe(401)
    }
  })
})
