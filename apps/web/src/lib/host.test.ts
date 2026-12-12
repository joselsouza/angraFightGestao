import { expect, test } from 'vitest'
import { ehHostAluno, loginInicial } from './host'

test('ehHostAluno reconhece só o subdomínio alunos.', () => {
  expect(ehHostAluno('alunos.angrafight.com.br')).toBe(true)
  expect(ehHostAluno('ALUNOS.angrafight.com.br')).toBe(true)
  expect(ehHostAluno('alunos.localhost')).toBe(true)
  expect(ehHostAluno('gestao.angrafight.com.br')).toBe(false)
  expect(ehHostAluno('angrafight.pages.dev')).toBe(false)
  expect(ehHostAluno('localhost')).toBe(false)
  expect(ehHostAluno('aluno.angrafight.com.br')).toBe(false)
  expect(ehHostAluno(undefined)).toBe(false)
})

test('alunos.: a raiz e qualquer rota abrem o login do aluno', () => {
  const h = 'alunos.angrafight.com.br'
  expect(loginInicial({ pathname: '/', hostname: h, ultimoPerfil: null })).toBe('aluno')
  expect(loginInicial({ pathname: '/financeiro', hostname: h, ultimoPerfil: 'ADMIN' })).toBe('aluno')
  expect(loginInicial({ pathname: '/aluno', hostname: h, ultimoPerfil: null })).toBe('aluno')
})

test('alunos.: /entrar continua levando ao login da equipe', () => {
  expect(loginInicial({ pathname: '/entrar', hostname: 'alunos.angrafight.com.br', ultimoPerfil: null })).toBe('equipe')
})

test('gestao.: raiz é da equipe, /aluno é do aluno, última sessão de aluno volta ao aluno', () => {
  const h = 'gestao.angrafight.com.br'
  expect(loginInicial({ pathname: '/', hostname: h, ultimoPerfil: null })).toBe('equipe')
  expect(loginInicial({ pathname: '/', hostname: h, ultimoPerfil: 'INSTRUTOR' })).toBe('equipe')
  expect(loginInicial({ pathname: '/aluno', hostname: h, ultimoPerfil: null })).toBe('aluno')
  expect(loginInicial({ pathname: '/aluno/', hostname: 'angrafight.pages.dev', ultimoPerfil: null })).toBe('aluno')
  expect(loginInicial({ pathname: '/', hostname: h, ultimoPerfil: 'ALUNO' })).toBe('aluno')
})
