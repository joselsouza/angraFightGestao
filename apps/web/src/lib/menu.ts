import academia from 'virtual:academia'
import type { NomeIcone } from '../components/Icon'

export interface ItemMenu {
  titulo: string
  to: string
}

export interface GrupoMenu {
  titulo: string
  icone: NomeIcone
  to?: string
  end?: boolean
  itens?: ItemMenu[]
  somenteAdmin?: boolean
  base?: boolean
}

export const MENU: GrupoMenu[] = [
  { titulo: 'Painel', icone: 'painel', to: '/' },
  {
    titulo: 'Alunos', icone: 'alunos', itens: [
      { titulo: 'Lista de alunos', to: '/alunos' },
      { titulo: 'Novo aluno', to: '/alunos/novo' },
    ],
  },
  {
    titulo: 'Presença', icone: 'presenca', itens: [
      { titulo: 'Reconhecimento facial', to: '/presenca/reconhecimento' },
      { titulo: 'Chamada manual', to: '/presenca/chamada' },
      { titulo: 'Histórico', to: '/presenca/historico' },
    ],
  },
  {
    titulo: 'Turmas', icone: 'turmas', itens: [
      { titulo: 'Turmas e horários', to: '/turmas' },
    ],
  },
  {
    titulo: 'Graduação', icone: 'graduacao', itens: [
      { titulo: 'Próximas graduações', to: '/graduacao/proximas' },
      { titulo: 'Frequência mínima', to: '/graduacao/regras' },
      { titulo: 'Histórico', to: '/graduacao/historico' },
      { titulo: 'Conferência de cadastros', to: '/graduacao/conferencia' },
    ],
  },
  {
    titulo: 'Financeiro', icone: 'financeiro', itens: [
      { titulo: 'Mensalidades', to: '/financeiro/mensalidades' },
      { titulo: 'Inadimplentes', to: '/financeiro/inadimplentes' },
      { titulo: 'Cobranças avulsas', to: '/financeiro/cobrancas' },
    ],
  },
  {
    titulo: 'Planos', icone: 'planos', itens: [
      { titulo: 'Planos de mensalidade', to: '/planos' },
    ],
  },
  {
    titulo: 'Configurações', icone: 'config', somenteAdmin: true, base: true, itens: [
      { titulo: 'Usuários de acesso', to: '/usuarios' },
    ],
  },
]

export const MENU_ALUNO: GrupoMenu[] = [
  { titulo: 'Início', icone: 'painel', to: '/' },
  { titulo: 'Minha evolução', icone: 'graduacao', to: '/evolucao', end: false },
  { titulo: 'Financeiro', icone: 'financeiro', to: '/financeiro' },
  { titulo: 'Turmas e horários', icone: 'turmas', to: '/turmas' },
  { titulo: 'Editar perfil', icone: 'perfil', to: '/perfil' },
]

const casa = (pathname: string, to: string): boolean => pathname === to || pathname.startsWith(`${to}/`)

export function grupoAtivo(pathname: string): string | undefined {
  return MENU.find((g) => g.itens?.some((i) => casa(pathname, i.to)))?.titulo
}

export function secaoDaRota(pathname: string): string {
  if (pathname === '/') return 'Visão geral'
  return grupoAtivo(pathname) || academia.nome
}
