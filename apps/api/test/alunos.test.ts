import sharp from 'sharp'
import request from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const t = ambienteDeTeste()
let auth: string
let FOTO: string
const DESCRITOR = Array.from({ length: 128 }, (_, i) => i / 1000)

beforeAll(async () => {
  const jpeg = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#336699' } }).jpeg().toBuffer()
  FOTO = 'data:image/jpeg;base64,' + jpeg.toString('base64')
})
beforeEach(async () => {
  await t.limpar()
  auth = await loginEquipe(t)
})

const aluno = (extra: Record<string, unknown> = {}) => ({
  nome: 'Maria Souza',
  telefone: '(24) 99999-0000',
  cpf: '529.982.247-25',
  email: 'Maria@Email.COM',
  dataNascimento: '2000-05-10',
  sexo: 'FEMININO',
  faixa: 'AZUL',
  graus: 2,
  dataUltimaGraduacao: '2026-03-01',
  planoId: 1,
  ...extra,
})

const temRosto = async (id: number) =>
  (await t.db.$queryRaw<{ r: boolean }[]>`SELECT face_descriptor IS NOT NULL AS r FROM alunos WHERE id = ${id}`)[0]!.r

describe('/api/alunos', () => {
  it('cria: CPF só dígitos, e-mail minúsculo, início hoje, conferido, miniatura e vetor facial', async () => {
    const r = await request(t.app)
      .post('/api/alunos')
      .set('Authorization', auth)
      .send(aluno({ foto: FOTO, faceDescriptor: DESCRITOR, consentimentoBiometria: true }))
    expect(r.status).toBe(201)
    expect(r.body).toMatchObject({
      id: 1,
      cpf: '52998224725',
      email: 'maria@email.com',
      foto: FOTO,
      planoId: 1,
      planoNome: 'Mensal Adulto',
      bolsista: false,
      diaVencimento: 10,
      graduacaoConferida: true,
      reconhecimentoFacialAtivo: true,
      responsavel: null,
    })
    expect(r.body.dataInicio).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const salvo = await t.db.alunos.findUniqueOrThrow({ where: { id: 1n } })
    expect(salvo.foto_miniatura).toMatch(/^data:image\/jpeg;base64,/)
    expect(salvo.face_descriptor).toHaveLength(128)
    const lista = await request(t.app).get('/api/alunos').set('Authorization', auth)
    expect(lista.body[0].foto).toBe(salvo.foto_miniatura)
  })

  it('recusa CPF já usado por aluno ativo, graus acima do máximo e plano inexistente', async () => {
    await request(t.app).post('/api/alunos').set('Authorization', auth).send(aluno())
    const dup = await request(t.app).post('/api/alunos').set('Authorization', auth).send(aluno({ nome: 'Outra' }))
    expect(dup.body.detail).toBe('O CPF informado já está no cadastro de Maria Souza.')
    const graus = await request(t.app).post('/api/alunos').set('Authorization', auth).send(aluno({ cpf: null, graus: 5 }))
    expect(graus.body.detail).toBe('A faixa AZUL permite no máximo 4 graus.')
    const plano = await request(t.app).post('/api/alunos').set('Authorization', auth).send(aluno({ cpf: null, planoId: 99 }))
    expect(plano.status).toBe(404)
    expect(plano.body.detail).toBe('Plano não encontrado(a): 99')
    expect(await t.db.alunos.count()).toBe(1)
  })

  it('mensagens de validação próprias do AlunoRequest', async () => {
    const r = await request(t.app)
      .post('/api/alunos')
      .set('Authorization', auth)
      .send({ nome: 'X', telefone: 'abc', faixa: 'AZUL', dataUltimaGraduacao: '2999-01-01' })
    expect(r.body.detail.split('; ').sort()).toEqual([
      'dataNascimento: informe a data de nascimento',
      'dataUltimaGraduacao: data da graduação não pode ser no futuro',
      'sexo: informe o sexo',
      'telefone: telefone inválido',
    ])
  })

  it('irmãos compartilham o responsável (procurado pelo CPF) e o falho não deixa rastro', async () => {
    const resp = { nome: ' Pai ', cpf: '111.444.777-35', telefone: '24 98888-7777', email: 'PAI@X.COM' }
    const a = await request(t.app)
      .post('/api/alunos')
      .set('Authorization', auth)
      .send(aluno({ nome: 'João', cpf: null, dataNascimento: '2015-01-20', responsavel: resp }))
    expect(a.body.responsavel).toEqual({
      id: 1,
      nome: 'Pai',
      cpf: '11144477735',
      telefone: '24 98888-7777',
      documento: null,
      dataNascimento: null,
      email: 'pai@x.com',
      sexo: null,
    })
    const b = await request(t.app)
      .post('/api/alunos')
      .set('Authorization', auth)
      .send(aluno({ nome: 'Ana', cpf: null, responsavel: { ...resp, nome: 'Pai Novo' } }))
    expect(b.body.responsavel.id).toBe(1)
    const falha = await request(t.app)
      .post('/api/alunos')
      .set('Authorization', auth)
      .send(aluno({ nome: 'Zé', cpf: null, planoId: 99, responsavel: { ...resp, cpf: '22233344405' } }))
    expect(falha.status).toBe(404)
    expect(await t.db.responsaveis.count()).toBe(1)
    expect((await t.db.responsaveis.findFirstOrThrow()).nome).toBe('Pai Novo')
  })

  it('sem consentimento o vetor facial é apagado; sem foto a miniatura some', async () => {
    await request(t.app)
      .post('/api/alunos')
      .set('Authorization', auth)
      .send(aluno({ foto: FOTO, faceDescriptor: DESCRITOR, consentimentoBiometria: true }))
    expect(await temRosto(1)).toBe(true)
    const r = await request(t.app).put('/api/alunos/1').set('Authorization', auth).send(aluno({ foto: FOTO }))
    expect(r.body.reconhecimentoFacialAtivo).toBe(false)
    expect(await temRosto(1)).toBe(false)
    await request(t.app).put('/api/alunos/1').set('Authorization', auth).send(aluno({ foto: '' }))
    const salvo = await t.db.alunos.findUniqueOrThrow({ where: { id: 1n } })
    expect([salvo.foto, salvo.foto_miniatura]).toEqual([null, null])
  })

  it('busca por nome (sem caixa) ou telefone, filtro de ativos e desativação', async () => {
    await request(t.app).post('/api/alunos').set('Authorization', auth).send(aluno())
    await request(t.app).post('/api/alunos').set('Authorization', auth).send(aluno({ nome: 'Bruno', cpf: null, telefone: '1111' }))
    expect((await request(t.app).delete('/api/alunos/2').set('Authorization', auth)).status).toBe(204)
    const nomes = async (q: string) =>
      (await request(t.app).get('/api/alunos' + q).set('Authorization', auth)).body.map((a: { nome: string }) => a.nome)
    expect(await nomes('?busca=MARIA')).toEqual(['Maria Souza'])
    expect(await nomes('?busca=111')).toEqual(['Bruno'])
    expect(await nomes('?ativo=false')).toEqual(['Bruno'])
    expect(await nomes('')).toEqual(['Bruno', 'Maria Souza'])
  })

  it('conferência de graduação: exige data fora da branca zero e limpa exame ao mudar', async () => {
    await request(t.app).post('/api/alunos').set('Authorization', auth).send(aluno())
    await t.db.alunos.update({ where: { id: 1n }, data: { graduacao_conferida: false, data_exame_faixa: new Date('2026-12-20') } })
    const semData = await request(t.app)
      .put('/api/alunos/1/conferencia-graduacao')
      .set('Authorization', auth)
      .send({ faixa: 'ROXA', graus: 0 })
    expect(semData.body.detail).toBe('Informe a data da última graduação.')
    const ok = await request(t.app)
      .put('/api/alunos/1/conferencia-graduacao')
      .set('Authorization', auth)
      .send({ faixa: 'ROXA', graus: 0, dataUltimaGraduacao: '2026-06-01' })
    expect(ok.body).toMatchObject({ faixa: 'ROXA', graus: 0, dataUltimaGraduacao: '2026-06-01', graduacaoConferida: true })
    expect((await t.db.alunos.findUniqueOrThrow({ where: { id: 1n } })).data_exame_faixa).toBeNull()
  })

  it('GET /api/alunos/abc → 405 (como o Spring com {id:\\d+})', async () => {
    const r = await request(t.app).get('/api/alunos/abc').set('Authorization', auth)
    expect(r.status).toBe(405)
    expect(r.headers.allow).toBe('DELETE, PUT')
  })
})
