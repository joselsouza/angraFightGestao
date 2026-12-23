import { FAIXAS, SEXOS } from '@angrafight/shared'
import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import { ErroPadrao } from '../../lib/erros.js'
import { idDoCaminho, parametro } from '../../lib/http.js'
import {
  booleano,
  booleanoPrimitivo,
  data,
  enumeracao,
  enumeracaoObrigatoria,
  inteiro,
  inteiroPrimitivo,
  lerCorpo,
  lista,
  numeroObrigatorio,
  objeto,
  objetoOpcional,
  texto,
  textoObrigatorio,
} from '../../lib/validacao.js'
import { AlunoService, type AlunoRequest, type ConferenciaGraduacaoRequest } from './service.js'

const ResponsavelSchema = {
  id: inteiro(),
  nome: textoObrigatorio({ msgNaoBranco: 'informe o nome do responsável', max: 120 }),
  cpf: textoObrigatorio({
    msgNaoBranco: 'informe o CPF do responsável',
    padrao: '^[0-9.\\-\\s]{11,14}$',
    msgPadrao: 'CPF do responsável inválido',
  }),
  telefone: textoObrigatorio({
    msgNaoBranco: 'informe o celular do responsável',
    padrao: '^[0-9()+\\-\\s]{0,20}$',
    msgPadrao: 'celular do responsável inválido',
  }),
  documento: texto({ max: 30 }),
  dataNascimento: data({ passado: true, msgPassado: 'data de nascimento do responsável inválida' }),
  email: texto({ email: true, msgEmail: 'e-mail do responsável inválido', max: 160 }),
  sexo: enumeracao(SEXOS),
}

const AlunoSchema = objeto({
  nome: textoObrigatorio({ max: 120 }),
  telefone: texto({ padrao: '^[0-9()+\\-\\s]{0,20}$', msgPadrao: 'telefone inválido' }),
  cpf: texto({ padrao: '^[0-9.\\-/\\s]{0,20}$', msgPadrao: 'CPF inválido' }),
  email: texto({ email: true, max: 160 }),
  dataNascimento: data({
    naoNulo: true,
    msgNaoNulo: 'informe a data de nascimento',
    passado: true,
    msgPassado: 'data de nascimento inválida',
  }),
  sexo: enumeracao(SEXOS, { naoNulo: true, msgNaoNulo: 'informe o sexo' }),
  foto: texto(),
  faceDescriptor: lista(numeroObrigatorio()),
  consentimentoBiometria: booleanoPrimitivo(),
  faixa: enumeracaoObrigatoria(FAIXAS),
  graus: inteiroPrimitivo({ min: 0, max: 6 }),
  dataUltimaGraduacao: data({
    passadoOuPresente: true,
    msgPassadoOuPresente: 'data da graduação não pode ser no futuro',
  }),
  planoId: inteiro(),
  diaVencimento: inteiro({ min: 1, max: 28 }),
  dataInicio: data(),
  ativo: booleano(),
  responsavel: objetoOpcional(ResponsavelSchema),
})

const ConferenciaSchema = objeto({
  faixa: enumeracaoObrigatoria(FAIXAS),
  graus: inteiroPrimitivo({ min: 0, max: 6 }),
  dataUltimaGraduacao: data({
    passadoOuPresente: true,
    msgPassadoOuPresente: 'data da graduação não pode ser no futuro',
  }),
})

function booleanoDaQuery(v: string | undefined): boolean | undefined {
  if (v === undefined || v === '') return undefined
  if (v === 'true') return true
  if (v === 'false') return false
  throw new ErroPadrao(400)
}

export function rotasAlunos(ctx: Contexto): Router {
  const r = Router()
  const service = new AlunoService(ctx.db)

  r.get('/api/alunos', async (req, res) => {
    res.json(await service.listar(parametro(req, 'busca'), booleanoDaQuery(parametro(req, 'ativo'))))
  })

  r.get('/api/alunos/:id', async (req, res) => {
    if (!/^\d+$/.test(String(req.params.id))) {
      res.setHeader('Allow', 'DELETE, PUT')
      throw new ErroPadrao(405)
    }
    res.json(await service.buscar(idDoCaminho(req)))
  })

  r.post('/api/alunos', async (req, res) => {
    const corpo = lerCorpo(AlunoSchema, req.body) as AlunoRequest
    res.status(201).json(await service.criar(corpo))
  })

  r.put('/api/alunos/:id', async (req, res) => {
    const id = idDoCaminho(req)
    const corpo = lerCorpo(AlunoSchema, req.body) as AlunoRequest
    res.json(await service.atualizar(id, corpo))
  })

  r.put('/api/alunos/:id/conferencia-graduacao', async (req, res) => {
    const id = idDoCaminho(req)
    const corpo = lerCorpo(ConferenciaSchema, req.body) as ConferenciaGraduacaoRequest
    res.json(await service.conferirGraduacao(id, corpo))
  })

  r.delete('/api/alunos/:id', async (req, res) => {
    await service.desativar(idDoCaminho(req))
    res.status(204).end()
  })

  r.delete('/api/alunos/:id/definitivo', async (req, res) => {
    await service.excluir(idDoCaminho(req))
    res.status(204).end()
  })

  return r
}
