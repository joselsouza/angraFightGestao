import sharp from 'sharp'
import { ServicoDeTokens } from '../../apps/api/src/lib/token.js'

export type Quem = 'admin' | 'instrutor' | 'nenhum' | { aluno: number; nome?: string }

export interface Passo {
  nome?: string
  metodo: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'OPTIONS' | 'PATCH'
  caminho: string
  corpo?: unknown
  corpoBruto?: string
  como?: Quem
  cabecalhos?: Record<string, string>
  /** Compara só status/cabeçalhos (corpo com dados que mudam a cada execução). */
  ignorarCorpo?: boolean
}

export interface Cenario {
  nome: string
  /** SQL extra aplicado igual nos dois bancos depois do reset. */
  sql?: string[]
  passos: Passo[]
}

/** Foto JPEG 300x200 em data URL, para testar a miniatura. */
const jpeg = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#c0392b' } }).jpeg().toBuffer()
export const FOTO = 'data:image/jpeg;base64,' + jpeg.toString('base64')
const SEGREDO = process.env.JWT_SECRET ?? 'segredo-de-paridade-com-mais-de-32-caracteres'
const admin = { id: 1, email: 'admin@teste.com', nome: 'Admin Teste', perfil: 'ADMIN' }
const TOKEN_EXPIRADO = new ServicoDeTokens(SEGREDO, 1).gerarUsuario(admin, new Date(Date.now() - 3 * 3600_000)).valor
const TOKEN_OUTRO_SEGREDO = new ServicoDeTokens('outro-segredo-qualquer-com-mais-de-32-chars', 1).gerarUsuario(admin).valor
const DESCRITOR = Array.from({ length: 128 }, (_, i) => Math.round(Math.sin(i) * 1e4) / 1e5)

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

export const CENARIOS: Cenario[] = [
  {
    nome: 'Sprint 0/1: fundação, autenticação e usuários',
    passos: [
      { metodo: 'GET', caminho: '/api/health', como: 'nenhum' },
      { nome: 'JSON quebrado', metodo: 'POST', caminho: '/api/auth/login', corpoBruto: '{"email":', como: 'nenhum' },
      { metodo: 'POST', caminho: '/api/auth/login', corpo: { email: 'ADMIN@teste.com', senha: 'admin123' }, como: 'nenhum' },
      { nome: 'senha errada', metodo: 'POST', caminho: '/api/auth/login', corpo: { email: 'admin@teste.com', senha: 'x' }, como: 'nenhum' },
      { nome: 'validação', metodo: 'POST', caminho: '/api/auth/login', corpo: { email: 'naoemail', senha: '' }, como: 'nenhum' },
      { nome: 'validação em inglês (Accept-Language: *)', metodo: 'POST', caminho: '/api/auth/login', corpo: { email: 'naoemail', senha: '' }, como: 'nenhum', cabecalhos: { 'Accept-Language': '*' } },
      { nome: 'validação en-US', metodo: 'POST', caminho: '/api/planos', corpo: { nome: '', valor: -1 }, cabecalhos: { 'Accept-Language': 'en-US,en;q=0.9' } },
      { metodo: 'GET', caminho: '/api/auth/me' },
      { metodo: 'GET', caminho: '/api/auth/me', como: 'instrutor' },
      { nome: 'sem token', metodo: 'GET', caminho: '/api/usuarios', como: 'nenhum' },
      { nome: 'token inválido', metodo: 'GET', caminho: '/api/usuarios', como: 'nenhum', cabecalhos: { Authorization: 'Bearer a.b.c' } },
      { nome: 'token expirado', metodo: 'GET', caminho: '/api/usuarios', como: 'nenhum', cabecalhos: { Authorization: `Bearer ${TOKEN_EXPIRADO}` } },
      { nome: 'token de outro segredo', metodo: 'GET', caminho: '/api/usuarios', como: 'nenhum', cabecalhos: { Authorization: `Bearer ${TOKEN_OUTRO_SEGREDO}` } },
      { nome: 'instrutor', metodo: 'GET', caminho: '/api/usuarios', como: 'instrutor' },
      { nome: 'aluno na equipe', metodo: 'GET', caminho: '/api/auth/me', como: { aluno: 1 } },
      { metodo: 'GET', caminho: '/api/usuarios' },
      { metodo: 'POST', caminho: '/api/usuarios', corpo: { nome: ' Ana ', email: 'Ana@X.com', senha: '123456' } },
      { nome: 'duplicado', metodo: 'POST', caminho: '/api/usuarios', corpo: { nome: 'Ana', email: 'ana@x.com', senha: '123456' } },
      { nome: 'perfil inválido', metodo: 'POST', caminho: '/api/usuarios', corpo: { nome: 'B', email: 'b@x.com', senha: '123456', perfil: 'FOO' } },
      { nome: 'senha curta', metodo: 'POST', caminho: '/api/usuarios', corpo: { nome: 'B', email: 'b@x.com', senha: '1' } },
      { metodo: 'PUT', caminho: '/api/usuarios/3', corpo: { nome: 'Ana Maria', perfil: 'ADMIN', ativo: false } },
      { nome: 'desativar a si mesmo', metodo: 'PUT', caminho: '/api/usuarios/1', corpo: { nome: 'Admin', ativo: false } },
      { nome: 'tirar próprio admin', metodo: 'PUT', caminho: '/api/usuarios/1', corpo: { nome: 'Admin', perfil: 'INSTRUTOR' } },
      { nome: 'tipo errado', metodo: 'PUT', caminho: '/api/usuarios/1', corpo: { nome: 'Admin', ativo: 'talvez' } },
      { nome: 'inexistente', metodo: 'PUT', caminho: '/api/usuarios/999', corpo: { nome: 'X' } },
      { nome: 'id não numérico', metodo: 'PUT', caminho: '/api/usuarios/abc', corpo: { nome: 'X' } },
      { nome: 'método não suportado', metodo: 'DELETE', caminho: '/api/usuarios/1' },
      { nome: 'rota inexistente', metodo: 'GET', caminho: '/api/nao-existe' },
      { metodo: 'GET', caminho: '/api/usuarios' },
    ],
  },
  {
    nome: 'Sprint 2: planos',
    passos: [
      { metodo: 'GET', caminho: '/api/planos' },
      { metodo: 'POST', caminho: '/api/planos', corpo: { nome: ' Faixa Azul ', tipo: 'MENSALIDADE', valor: 120.5, faixas: ['PRETA', 'AZUL', 'AZUL'] } },
      { nome: 'bolsista zera valor', metodo: 'POST', caminho: '/api/planos', corpo: { nome: 'Bolsa', tipo: 'BOLSISTA', valor: 99 } },
      { nome: 'valor negativo', metodo: 'POST', caminho: '/api/planos', corpo: { nome: 'C', tipo: 'MENSALIDADE', valor: -1 } },
      { nome: 'sem tipo', metodo: 'POST', caminho: '/api/planos', corpo: { nome: 'C' } },
      { nome: 'faixa desconhecida', metodo: 'POST', caminho: '/api/planos', corpo: { nome: 'C', tipo: 'MENSALIDADE', faixas: ['ROSA'] } },
      { metodo: 'PUT', caminho: '/api/planos/3', corpo: { nome: 'Faixa Azul/Roxa', tipo: 'MENSALIDADE', valor: 130, faixas: ['ROXA', 'AZUL'], ativo: false } },
      { metodo: 'GET', caminho: '/api/planos' },
      { nome: 'inexistente', metodo: 'PUT', caminho: '/api/planos/99', corpo: { nome: 'X', tipo: 'BOLSISTA' } },
      { metodo: 'DELETE', caminho: '/api/planos/4' },
      { metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ planoId: 1 }) },
      { nome: 'plano com aluno só desativa', metodo: 'DELETE', caminho: '/api/planos/1' },
      { metodo: 'GET', caminho: '/api/planos' },
      { nome: 'instrutor acessa', metodo: 'GET', caminho: '/api/planos', como: 'instrutor' },
    ],
  },
  {
    nome: 'Sprint 2: turmas',
    passos: [
      { metodo: 'POST', caminho: '/api/turmas', corpo: { nome: ' Adulto ', professor: '  ', horarios: [{ diaSemana: 3, inicio: '19:00', fim: '20:30' }, { diaSemana: 1, inicio: '07:15:30', fim: '08:00' }] } },
      { metodo: 'POST', caminho: '/api/turmas', corpo: { nome: 'Infantil', professor: 'Junior', descricao: ' 4 a 12 anos ', horarios: [] } },
      { nome: 'fim antes do início', metodo: 'POST', caminho: '/api/turmas', corpo: { nome: 'X', horarios: [{ diaSemana: 1, inicio: '19:00', fim: '18:00' }] } },
      { nome: 'sobreposição', metodo: 'POST', caminho: '/api/turmas', corpo: { nome: 'X', horarios: [{ diaSemana: 2, inicio: '19:00', fim: '20:00' }, { diaSemana: 2, inicio: '19:30', fim: '21:00' }] } },
      { nome: 'dia inválido e fim nulo', metodo: 'POST', caminho: '/api/turmas', corpo: { nome: 'X', horarios: [{ diaSemana: 8, inicio: '19:00' }] } },
      { nome: 'horário nulo', metodo: 'POST', caminho: '/api/turmas', corpo: { nome: 'X', horarios: [null] } },
      { nome: 'hora inválida', metodo: 'POST', caminho: '/api/turmas', corpo: { nome: 'X', horarios: [{ diaSemana: 1, inicio: '25:00', fim: '26:00' }] } },
      { nome: 'mantém id 2, troca o 1, cria novo', metodo: 'PUT', caminho: '/api/turmas/1', corpo: { nome: 'Adulto', horarios: [{ id: 2, diaSemana: 3, inicio: '19:00', fim: '21:00' }, { diaSemana: 5, inicio: '18:00', fim: '19:00' }] } },
      { metodo: 'GET', caminho: '/api/turmas' },
      { metodo: 'GET', caminho: '/api/aluno/turmas', como: { aluno: 1 } },
      { metodo: 'DELETE', caminho: '/api/turmas/2' },
      { nome: 'inexistente', metodo: 'DELETE', caminho: '/api/turmas/2' },
      { metodo: 'GET', caminho: '/api/turmas' },
    ],
  },
  {
    nome: 'Sprint 2: alunos',
    passos: [
      { metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ foto: FOTO, faceDescriptor: DESCRITOR, consentimentoBiometria: true }) },
      { nome: 'CPF duplicado', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ nome: 'Outra', cpf: '52998224725' }) },
      { nome: 'menor com responsável', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ nome: 'joão pequeno', cpf: '', email: '', dataNascimento: '2015-01-20', sexo: 'MASCULINO', faixa: 'BRANCA', graus: 0, dataUltimaGraduacao: null, planoId: 2, diaVencimento: 5, dataInicio: '2026-02-01', responsavel: { nome: ' Pai ', cpf: '111.444.777-35', telefone: '24 98888-7777', email: 'PAI@X.COM', documento: ' ', sexo: 'MASCULINO' } }) },
      { nome: 'irmão reaproveita responsável pelo CPF', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ nome: 'Ana Pequena', cpf: null, dataNascimento: '2017-03-03', faixa: 'BRANCA', graus: 1, responsavel: { nome: 'Pai Atualizado', cpf: '11144477735', telefone: '24 97777-0000' } }) },
      { nome: 'graus acima do máximo', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ cpf: null, faixa: 'AZUL', graus: 5 }) },
      { nome: 'validações', metodo: 'POST', caminho: '/api/alunos', corpo: { nome: '', telefone: 'abc', cpf: 'x', email: 'naoemail', faixa: 'AZUL', graus: 9 } },
      { nome: 'data futura', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ cpf: null, dataNascimento: '2099-01-01', dataUltimaGraduacao: '2099-01-01' }) },
      { nome: 'CPF com tamanho errado', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ cpf: '123' }) },
      { nome: 'responsável inválido', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ cpf: null, responsavel: { nome: '', cpf: '12', telefone: 'x', email: 'y' } }) },
      { nome: 'responsável CPF com 14 dígitos', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ cpf: null, responsavel: { nome: 'R', cpf: '11.444.777/0001', telefone: '1' } }) },
      { nome: 'plano inexistente', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ cpf: null, planoId: 99 }) },
      { nome: 'vetor facial curto', metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ cpf: null, faceDescriptor: [1, 2] }) },
      { metodo: 'GET', caminho: '/api/alunos' },
      { metodo: 'GET', caminho: '/api/alunos?busca=PEQUEN' },
      { metodo: 'GET', caminho: '/api/alunos?busca=9999' },
      { metodo: 'GET', caminho: '/api/alunos?ativo=false' },
      { metodo: 'GET', caminho: '/api/alunos/1' },
      { metodo: 'GET', caminho: '/api/alunos/2' },
      { nome: 'id não numérico', metodo: 'GET', caminho: '/api/alunos/abc' },
      { nome: 'inexistente', metodo: 'GET', caminho: '/api/alunos/99' },
      { nome: 'sem consentimento apaga o vetor', metodo: 'PUT', caminho: '/api/alunos/1', corpo: aluno({ foto: FOTO, consentimentoBiometria: false, graus: 3 }) },
      { metodo: 'GET', caminho: '/api/alunos/1' },
      { nome: 'tira foto', metodo: 'PUT', caminho: '/api/alunos/1', corpo: aluno({ foto: null, ativo: true }) },
      { metodo: 'PUT', caminho: '/api/alunos/2/conferencia-graduacao', corpo: { faixa: 'CINZA', graus: 1, dataUltimaGraduacao: '2026-06-01' } },
      { nome: 'conferência sem data', metodo: 'PUT', caminho: '/api/alunos/2/conferencia-graduacao', corpo: { faixa: 'CINZA', graus: 1 } },
      { nome: 'conferência branca zero sem data', metodo: 'PUT', caminho: '/api/alunos/2/conferencia-graduacao', corpo: { faixa: 'BRANCA', graus: 0 } },
      { metodo: 'DELETE', caminho: '/api/alunos/3' },
      { nome: 'reativar com CPF livre', metodo: 'PUT', caminho: '/api/alunos/3', corpo: aluno({ nome: 'Ana Pequena', cpf: null, ativo: true, dataNascimento: '2017-03-03', faixa: 'BRANCA', graus: 1 }) },
      { metodo: 'GET', caminho: '/api/alunos' },
      { metodo: 'GET', caminho: '/api/planos' },
    ],
  },
]
