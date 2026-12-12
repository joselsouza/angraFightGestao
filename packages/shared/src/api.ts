/**
 * Formatos JSON da API (iguais aos do back-end Java), usados pelo front-end para tipar as
 * chamadas. Datas chegam como texto: LocalDate "AAAA-MM-DD", hora "HH:mm:ss",
 * data-hora ISO-8601 com fuso.
 */
import type {
  CicloCobranca,
  Faixa,
  FormaCobranca,
  FormaPagamento,
  OrigemPresenca,
  Perfil,
  Sexo,
  StatusCobranca,
  StatusMensalidade,
  TipoCobranca,
  TipoPlano,
} from './enums.js'

/** "AAAA-MM-DD". */
export type DataISO = string
/** "HH:mm:ss". */
export type HoraISO = string
/** Data-hora ISO-8601 com fuso. */
export type DataHoraISO = string

/** Corpo de erro (ProblemDetail do Spring). */
export interface Problema {
  type?: string
  title: string
  status: number
  detail?: string
  instance?: string
}

// Autenticação e usuários ---------------------------------------------------

export interface LoginResponse {
  token: string
  expiraEm: DataHoraISO
  nome: string
  email: string
  perfil: Perfil
}

export interface Me {
  nome: string
  email: string
  perfil: Perfil
}

export interface Usuario {
  id: number
  nome: string
  email: string
  perfil: Perfil
  ativo: boolean
  criadoEm: DataHoraISO | null
}

export interface UsuarioRequest {
  nome: string
  email: string
  senha?: string | null
  perfil: Perfil
  ativo?: boolean | null
}

// Planos e turmas -----------------------------------------------------------

export interface Plano {
  id: number
  nome: string
  tipo: TipoPlano
  valor: number
  descricao: string | null
  ativo: boolean
  alunosAtivos: number
  faixas: Faixa[]
}

export interface PlanoRequest {
  nome: string
  tipo: TipoPlano
  valor: number | null
  descricao?: string | null
  ativo?: boolean | null
  faixas?: Faixa[] | null
}

export interface Horario {
  id: number | null
  diaSemana: number
  inicio: HoraISO
  fim: HoraISO
}

export interface Turma {
  id: number
  nome: string
  professor: string | null
  descricao: string | null
  ativo: boolean
  horarios: Horario[]
  presencas: number
}

export type TurmaPortal = Omit<Turma, 'ativo' | 'presencas'>

export interface TurmaRequest {
  nome: string
  professor?: string | null
  descricao?: string | null
  ativo?: boolean | null
  horarios: { id?: number | null; diaSemana: number; inicio: string; fim: string }[]
}

// Alunos --------------------------------------------------------------------

export interface Responsavel {
  id: number
  nome: string
  cpf: string
  telefone: string
  documento: string | null
  dataNascimento: DataISO | null
  email: string | null
  sexo: Sexo | null
}

export interface Aluno {
  id: number
  nome: string
  telefone: string | null
  cpf: string | null
  email: string | null
  dataNascimento: DataISO | null
  sexo: Sexo | null
  foto: string | null
  faixa: Faixa
  graus: number
  planoId: number | null
  planoNome: string | null
  bolsista: boolean
  diaVencimento: number
  dataInicio: DataISO
  dataUltimaGraduacao: DataISO | null
  graduacaoConferida: boolean
  ativo: boolean
  consentimentoBiometria: boolean
  reconhecimentoFacialAtivo: boolean
  responsavel: Responsavel | null
}

export interface SituacaoAcesso {
  senhaPadrao: boolean
  senhaAlteradaEm: DataHoraISO | null
  ultimoLogin: DataHoraISO | null
}

// Presença ------------------------------------------------------------------

export interface Presenca {
  id: number
  alunoId: number
  alunoNome: string
  faixa: Faixa
  graus: number
  data: DataISO
  origem: OrigemPresenca
  confianca: number | null
  turmaId: number | null
  turmaNome: string | null
  horarioId: number | null
  horarioInicio: HoraISO | null
  horarioFim: HoraISO | null
}

export interface ItemPresenca {
  alunoId: number
  origem?: OrigemPresenca | null
  confianca?: number | null
}

export interface SalvarPresencaRequest {
  data: DataISO
  turmaId: number
  horarioId?: number | null
  removerAusentes?: boolean
  itens: ItemPresenca[]
}

export interface SalvarPresencaResponse {
  data: DataISO
  turmaId: number
  turmaNome: string
  adicionadas: number
  removidas: number
  totalNoDia: number
}

export interface AlunoReconhecido {
  indiceRosto: number
  alunoId: number
  alunoNome: string
  faixa: Faixa
  graus: number
  foto: string | null
  distancia: number
  confianca: number
  jaEstavaPresente: boolean
}

export interface ReconhecimentoResponse {
  totalRostos: number
  alunosCadastradosComBiometria: number
  reconhecidos: AlunoReconhecido[]
  rostosNaoReconhecidos: number[]
}

export interface TotalDia {
  data: DataISO
  total: number
}

// Graduação -----------------------------------------------------------------

export type SituacaoGraduacao = 'AGUARDANDO_TEMPO' | 'PODE_RECEBER_GRAU' | 'APTO_EXAME_FAIXA' | 'EXAME_AGENDADO' | 'EM_CONFERENCIA'

export interface RegraGraduacao {
  faixa: Faixa
  presencasMinimas: number
  mesesMinimos: number
  mesesMinimosGrau: number
}

export interface StatusGraduacao {
  alunoId: number
  nome: string
  foto: string | null
  faixa: Faixa
  graus: number
  contandoDesde: DataISO | null
  presencas: number
  presencasMinimas: number
  meses: number
  mesesMinimos: number
  percentual: number
  apto: boolean
  sugestaoFaixa: Faixa | null
  sugestaoGraus: number | null
  situacao: SituacaoGraduacao
  proximaFaixa: Faixa | null
  proximoGrau: number | null
  mesesRestantes: number | null
  dataPrevista: DataISO | null
  presencasDesdeUltimaGraduacao: number
  dataExame: DataISO | null
  porTreinos: boolean
  treinosRestantes: number | null
}

export interface Graduacao {
  id: number
  alunoId: number
  alunoNome: string
  faixaAnterior: Faixa
  grausAnterior: number
  faixaNova: Faixa
  grausNova: number
  data: DataISO
  presencasNoPeriodo: number
  observacao: string | null
  planoNovo: string | null
  avisoPlano: string | null
}

// Financeiro ----------------------------------------------------------------

export interface Mensalidade {
  id: number
  alunoId: number
  alunoNome: string
  alunoTelefone: string | null
  competencia: DataISO
  valor: number
  vencimento: DataISO
  status: StatusMensalidade
  atrasada: boolean
  dataPagamento: DataISO | null
  formaPagamento: FormaPagamento | null
  observacao: string | null
  link: string | null
  alunoComCpf: boolean
  responsavelNome: string | null
  responsavelTelefone: string | null
}

export interface LinksResponse {
  gerados: number
  semCpf: number
  falhas: string[]
}

export interface GeracaoResponse {
  competencia: string
  criadas: number
  jaExistentes: number
  bolsistasIsentos: number
  links: LinksResponse
}

export interface SincronizacaoAsaas {
  verificadas: number
  pagas: number
  falhas: string[]
}

export interface ResumoFinanceiro {
  competencia: string
  previsto: number
  recebido: number
  pendente: number
  atrasado: number
  qtdPagas: number
  qtdPendentes: number
  qtdAtrasadas: number
  bolsistasAtivos: number
}

export interface PagamentoRequest {
  formaPagamento: FormaPagamento
  dataPagamento?: DataISO | null
  valor?: number | null
  observacao?: string | null
}

export interface Cobranca {
  id: number
  alunoId: number
  alunoNome: string
  alunoTelefone: string | null
  tipo: TipoCobranca
  forma: FormaCobranca
  ciclo: CicloCobranca | null
  descricao: string | null
  valor: number
  vencimento: DataISO | null
  proximoVencimento: DataISO | null
  dataFim: DataISO | null
  status: StatusCobranca
  diasParaVencer: number | null
  link: string | null
  dataPagamento: DataISO | null
  atualizadoEm: DataHoraISO | null
  responsavelNome: string | null
  responsavelTelefone: string | null
}

export interface CobrancaRequest {
  alunoId: number
  tipo: TipoCobranca
  forma: FormaCobranca
  ciclo?: CicloCobranca | null
  valor: number
  vencimento: DataISO
  dataFim?: DataISO | null
  descricao?: string | null
  cpf?: string | null
  email?: string | null
}

export interface ConfigAsaas {
  configurado: boolean
  sandbox: boolean
  webhook: boolean
}

export interface SincronizacaoCobrancas {
  atualizadas: number
  falhas: string[]
}

// Dashboard -----------------------------------------------------------------

export interface Dashboard {
  alunosAtivos: number
  bolsistas: number
  presencasHoje: number
  aptosGraduacao: number
  inadimplentes: number
  financeiroMes: ResumoFinanceiro
  presencasUltimos14Dias: TotalDia[]
}

// Portal do aluno -----------------------------------------------------------

export interface LoginAlunoResponse {
  token: string
  expiraEm: DataHoraISO
  nome: string
  perfil: 'ALUNO'
  senhaPadrao: boolean
}

export interface MeuPerfil {
  nome: string
  cpf: string | null
  telefone: string | null
  email: string | null
  faixa: Faixa
  graus: number
  planoNome: string | null
  senhaPadrao: boolean
}

export interface MinhaMensalidade {
  id: number
  competencia: DataISO
  valor: number
  vencimento: DataISO
  status: StatusMensalidade
  atrasada: boolean
  dataPagamento: DataISO | null
  formaPagamento: FormaPagamento | null
  link: string | null
}

export interface MinhaCobranca {
  id: number
  tipo: TipoCobranca
  ciclo: CicloCobranca | null
  descricao: string | null
  valor: number
  vencimento: DataISO | null
  status: StatusCobranca
  dataPagamento: DataISO | null
  link: string | null
}

export interface MinhaEvolucao {
  semanaInicio: DataISO
  semanaFim: DataISO
  aulasNaSemana: number
  mesInicio: DataISO
  mesFim: DataISO
  aulasNoMes: number
}

export interface MinhaPresenca {
  data: DataISO
  turma: string | null
  horario: HoraISO | null
  origem: OrigemPresenca
}

export interface MinhaGraduacao {
  data: DataISO
  faixaAnterior: Faixa
  grausAnterior: number
  faixaNova: Faixa
  grausNova: number
  presencasNoPeriodo: number
}
