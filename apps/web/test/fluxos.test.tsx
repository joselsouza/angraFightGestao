/**
 * Fluxos críticos do front-end com a API simulada (fetch falso): login da equipe e chamada manual.
 */
import type { Aluno, Turma } from '@angrafight/shared'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { limparCache } from '../src/components/ui'
import { AuthProvider, useAuth } from '../src/lib/auth'
import { hojeISO } from '../src/lib/format'
import { diaSemana } from '../src/lib/turmas'
import Login from '../src/pages/Login'
import Chamada from '../src/pages/presenca/Chamada'

interface Chamado {
  metodo: string
  caminho: string
  corpo: unknown
}

/** Instala um fetch falso: `rotas` responde por "MÉTODO caminho" (caminho com query). */
function apiFalsa(rotas: Record<string, (corpo: unknown) => [number, unknown]>) {
  const chamadas: Chamado[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const caminho = url.replace(/^https?:\/\/[^/]+/, '')
      const metodo = init?.method ?? 'GET'
      const corpo = init?.body ? JSON.parse(String(init.body)) : undefined
      chamadas.push({ metodo, caminho, corpo })
      const rota = rotas[`${metodo} ${caminho}`] ?? rotas[`${metodo} ${caminho.split('?')[0]}`]
      const [status, json] = rota ? rota(corpo) : [404, { title: 'Not Found', status: 404, detail: caminho }]
      return new Response(status === 204 ? null : JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } })
    }),
  )
  return chamadas
}

function QuemEsta() {
  const { usuario } = useAuth()
  return <output aria-label="usuário">{usuario ? `${usuario.nome} (${usuario.perfil})` : 'ninguém'}</output>
}

beforeEach(() => {
  localStorage.clear()
  limparCache()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('login da equipe', () => {
  const tela = () =>
    render(
      <MemoryRouter>
        <AuthProvider>
          <Login />
          <QuemEsta />
        </AuthProvider>
      </MemoryRouter>,
    )

  test('credenciais certas guardam o token e o usuário', async () => {
    const chamadas = apiFalsa({
      'POST /api/auth/login': () => [200, { token: 'tok-123', expiraEm: '2026-12-13T12:00:00-03:00', nome: 'Admin', email: 'a@x.com', perfil: 'ADMIN' }],
    })
    tela()
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'a@x.com' } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    await waitFor(() => expect(screen.getByLabelText('usuário').textContent).toBe('Admin (ADMIN)'))
    expect(chamadas).toEqual([{ metodo: 'POST', caminho: '/api/auth/login', corpo: { email: 'a@x.com', senha: 'segredo' } }])
    expect(localStorage.getItem('angrafight.token')).toBe('tok-123')
    expect(localStorage.getItem('angrafight.ultimoPerfil')).toBe('ADMIN')
  })

  test('401 mostra "E-mail ou senha inválidos." e não guarda nada', async () => {
    apiFalsa({ 'POST /api/auth/login': () => [401, { title: 'Unauthorized', status: 401, detail: 'Credenciais inválidas' }] })
    tela()
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'a@x.com' } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'errada' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha inválidos.')
    expect(localStorage.getItem('angrafight.token')).toBeNull()
    expect(screen.getByLabelText('usuário').textContent).toBe('ninguém')
  })
})

describe('chamada manual', () => {
  const hoje = hojeISO()
  const turma: Turma = {
    id: 1,
    nome: 'Adulto',
    professor: null,
    descricao: null,
    ativo: true,
    presencas: 0,
    horarios: [{ id: 10, diaSemana: diaSemana(hoje), inicio: '00:00:00', fim: '23:59:00' }],
  }
  const aluno = (id: number, nome: string): Aluno => ({
    id,
    nome,
    telefone: null,
    cpf: null,
    email: null,
    dataNascimento: null,
    sexo: null,
    foto: null,
    faixa: 'BRANCA',
    graus: 0,
    planoId: null,
    planoNome: null,
    bolsista: false,
    diaVencimento: 10,
    dataInicio: '2026-01-01',
    dataUltimaGraduacao: null,
    graduacaoConferida: true,
    ativo: true,
    consentimentoBiometria: false,
    reconhecimentoFacialAtivo: false,
    responsavel: null,
  })

  test('marca um aluno, salva com a turma e o horário do dia e mostra o total', async () => {
    let salvas: number[] = []
    const chamadas = apiFalsa({
      'GET /api/turmas': () => [200, [turma]],
      'GET /api/alunos': () => [200, [aluno(7, 'Ana'), aluno(8, 'Bruno')]],
      'GET /api/graduacao/status': () => [200, []],
      'GET /api/presencas': () => [
        200,
        salvas.map((alunoId) => ({ id: alunoId, alunoId, alunoNome: 'x', faixa: 'BRANCA', graus: 0, data: hoje, origem: 'MANUAL', confianca: null, turmaId: 1, turmaNome: 'Adulto', horarioId: 10, horarioInicio: '00:00:00', horarioFim: '23:59:00' })),
      ],
      'POST /api/presencas/salvar': (corpo) => {
        salvas = (corpo as { itens: { alunoId: number }[] }).itens.map((i) => i.alunoId)
        return [200, { data: hoje, turmaId: 1, turmaNome: 'Adulto', adicionadas: salvas.length, removidas: 0, totalNoDia: salvas.length }]
      },
    })
    render(
      <MemoryRouter>
        <Chamada />
      </MemoryRouter>,
    )

    const ana = await screen.findByRole('button', { name: /Ana/ })
    expect(screen.getByRole('button', { name: 'Salvar presença' })).toHaveProperty('disabled', true)
    fireEvent.click(ana)
    expect(ana.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Não salvo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar presença' }))

    await screen.findByText(/Presença salva: 1 aluno\(s\) presente\(s\) na turma Adulto/)
    const post = chamadas.find((c) => c.metodo === 'POST')
    expect(post).toEqual({
      metodo: 'POST',
      caminho: '/api/presencas/salvar',
      corpo: { data: hoje, turmaId: 1, horarioId: 10, removerAusentes: true, itens: [{ alunoId: 7, origem: 'MANUAL' }] },
    })
    await waitFor(() => expect(screen.getByText('Salvo')).toBeTruthy())
  })
})
