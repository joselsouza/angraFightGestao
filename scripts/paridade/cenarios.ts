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

function dataSP(deslocamentoDias = 0): string {
  const d = new Date(Date.now() + deslocamentoDias * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
}
export const HOJE = dataSP()
export const ONTEM = dataSP(-1)
export const AMANHA = dataSP(1)
const vetor = (base: number) => Array<number>(128).fill(base)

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
  {
    nome: 'Sprint 3: presença e reconhecimento facial',
    passos: [
      { metodo: 'POST', caminho: '/api/turmas', corpo: { nome: 'Adulto', horarios: [{ diaSemana: 1, inicio: '19:00', fim: '20:00' }, { diaSemana: 3, inicio: '19:00', fim: '20:00' }] } },
      { metodo: 'POST', caminho: '/api/turmas', corpo: { nome: 'Infantil', horarios: [{ diaSemana: 2, inicio: '17:00', fim: '18:00' }] } },
      { metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ nome: 'Carlos', cpf: null, foto: FOTO, faceDescriptor: vetor(0.1), consentimentoBiometria: true }) },
      { metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ nome: 'Bianca', cpf: null, foto: FOTO, faceDescriptor: vetor(0.3), consentimentoBiometria: true }) },
      { metodo: 'POST', caminho: '/api/alunos', corpo: aluno({ nome: 'Ana', cpf: null, foto: FOTO, faceDescriptor: vetor(0.5), consentimentoBiometria: false }) },
      { nome: 'sem turma', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: HOJE, itens: [] } },
      { nome: 'data futura', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: AMANHA, turmaId: 1, itens: [] } },
      { nome: 'turma inexistente', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: HOJE, turmaId: 9, itens: [] } },
      { nome: 'horário de outra turma', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: HOJE, turmaId: 1, horarioId: 3, itens: [] } },
      { nome: 'aluno inexistente desfaz tudo', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: HOJE, turmaId: 1, itens: [{ alunoId: 1 }, { alunoId: 99 }] } },
      { nome: 'itens nulo e alunoId nulo', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: HOJE, turmaId: 1, itens: [{ origem: 'MANUAL' }] } },
      { metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: HOJE, turmaId: 1, horarioId: 1, itens: [{ alunoId: 1, origem: 'RECONHECIMENTO_FACIAL', confianca: 0.876549 }, { alunoId: 2 }, { alunoId: 2, origem: 'RECONHECIMENTO_FACIAL' }] } },
      { nome: 'outra turma no mesmo dia', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: HOJE, turmaId: 2, itens: [{ alunoId: 3 }] } },
      { nome: 'ontem', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: ONTEM, turmaId: 1, itens: [{ alunoId: 3 }, { alunoId: 1 }] } },
      { nome: 'troca horário e remove ausentes', metodo: 'POST', caminho: '/api/presencas/salvar', corpo: { data: HOJE, turmaId: 1, horarioId: 2, removerAusentes: true, itens: [{ alunoId: 1 }, { alunoId: 3 }] } },
      { metodo: 'GET', caminho: '/api/presencas' },
      { metodo: 'GET', caminho: `/api/presencas?inicio=${ONTEM}&fim=${HOJE}` },
      { metodo: 'GET', caminho: `/api/presencas?inicio=${ONTEM}&fim=${HOJE}&turmaId=1` },
      { metodo: 'GET', caminho: `/api/presencas?inicio=${ONTEM}` },
      { nome: 'fim antes do início', metodo: 'GET', caminho: `/api/presencas?inicio=${HOJE}&fim=${ONTEM}` },
      { nome: 'data inválida', metodo: 'GET', caminho: '/api/presencas?inicio=2026-13-45' },
      { nome: 'turmaId inválido', metodo: 'GET', caminho: '/api/presencas?turmaId=x' },
      { metodo: 'POST', caminho: '/api/presencas/reconhecimento', corpo: { turmaId: 1, rostos: [vetor(0.301), vetor(0.102), vetor(0.9), vetor(0.5)] } },
      { nome: 'dois rostos do mesmo aluno', metodo: 'POST', caminho: '/api/presencas/reconhecimento', corpo: { data: ONTEM, rostos: [vetor(0.105), vetor(0.101)] } },
      { nome: 'sem rostos', metodo: 'POST', caminho: '/api/presencas/reconhecimento', corpo: { rostos: [] } },
      { nome: 'rostos ausente', metodo: 'POST', caminho: '/api/presencas/reconhecimento', corpo: {} },
      { metodo: 'DELETE', caminho: '/api/presencas/2' },
      { nome: 'inexistente', metodo: 'DELETE', caminho: '/api/presencas/2' },
      { nome: 'data em formato errado', metodo: 'GET', caminho: '/api/presencas?inicio=abc' },
      { metodo: 'GET', caminho: '/api/turmas' },
      { nome: 'turma com presença só desativa', metodo: 'DELETE', caminho: '/api/turmas/2' },
      { metodo: 'GET', caminho: `/api/presencas?inicio=${ONTEM}&fim=${HOJE}` },
    ],
  },
  {
    nome: 'Sprint 4: graduação',
    sql: [
      `INSERT INTO planos (id, nome, tipo, valor) VALUES
         (3, 'Faixa Azul', 'MENSALIDADE', 120), (4, 'Faixa Roxa', 'MENSALIDADE', 130),
         (5, 'Roxa bolsa', 'BOLSISTA', 0), (6, 'Preta A', 'MENSALIDADE', 150), (7, 'Preta B', 'MENSALIDADE', 160)`,
      `SELECT setval('planos_id_seq', 7)`,
      `INSERT INTO plano_faixas (plano_id, faixa) VALUES (3, 'AZUL'), (4, 'ROXA'), (5, 'ROXA'), (6, 'PRETA'), (7, 'PRETA')`,
      `INSERT INTO alunos (nome, faixa, graus, plano_id, data_inicio, data_ultima_graduacao, graduacao_conferida, data_exame_faixa, ativo, foto_miniatura) VALUES
         ('Carlos', 'AZUL', 4, 3, '2020-01-10', (CURRENT_DATE - interval '9 months')::date, true, NULL, true, 'mini'),
         ('Bianca', 'AZUL', 1, 3, '2020-01-10', (CURRENT_DATE - interval '2 months')::date, true, NULL, true, NULL),
         ('Ana', 'BRANCA', 0, 1, (CURRENT_DATE - interval '5 months')::date, NULL, true, NULL, true, NULL),
         ('Davi', 'ROXA', 2, 4, '2020-01-10', '2024-01-01', false, NULL, true, NULL),
         ('Edu', 'PRETA', 6, 6, '2010-01-10', '2022-01-01', true, NULL, true, NULL),
         ('Fabi', 'BRANCA', 2, 1, '2020-01-10', NULL, true, NULL, true, NULL),
         ('Gabi', 'MARROM', 4, 3, '2015-01-10', (CURRENT_DATE - interval '13 months')::date, true, (CURRENT_DATE + 10), true, NULL),
         ('Heitor', 'AZUL', 4, 3, '2020-01-10', '2020-01-10', true, NULL, false, NULL),
         ('Ivo', 'AZUL', 4, 3, '2020-01-10', (CURRENT_DATE - interval '8 months')::date, true, NULL, true, NULL)`,
      `INSERT INTO turmas (nome) VALUES ('Adulto')`,
      `INSERT INTO presencas (aluno_id, data, origem, turma_id) VALUES
         (1, CURRENT_DATE, 'MANUAL', 1), (1, CURRENT_DATE - 1, 'MANUAL', 1), (1, CURRENT_DATE - 1, 'MANUAL', NULL),
         (1, (CURRENT_DATE - interval '10 months')::date, 'MANUAL', 1),
         (2, CURRENT_DATE - 3, 'MANUAL', 1), (3, CURRENT_DATE - 3, 'MANUAL', 1), (6, CURRENT_DATE - 3, 'MANUAL', 1)`,
    ],
    passos: [
      { metodo: 'GET', caminho: '/api/graduacao/regras' },
      { metodo: 'PUT', caminho: '/api/graduacao/regras/BRANCA', corpo: { presencasMinimas: 3, mesesMinimos: 0, mesesMinimosGrau: 0 } },
      { nome: 'sem mesesMinimosGrau mantém', metodo: 'PUT', caminho: '/api/graduacao/regras/ROXA', corpo: { presencasMinimas: 60, mesesMinimos: 10 } },
      { nome: 'faixa inválida', metodo: 'PUT', caminho: '/api/graduacao/regras/ROSA', corpo: { presencasMinimas: 1, mesesMinimos: 1 } },
      { nome: 'limites', metodo: 'PUT', caminho: '/api/graduacao/regras/AZUL', corpo: { presencasMinimas: 1001, mesesMinimos: -1, mesesMinimosGrau: 241 } },
      { metodo: 'GET', caminho: '/api/graduacao/regras' },
      { metodo: 'GET', caminho: '/api/graduacao/status' },
      { metodo: 'GET', caminho: '/api/graduacao/status?somenteAptos=true' },
      { nome: 'somenteAptos inválido', metodo: 'GET', caminho: '/api/graduacao/status?somenteAptos=talvez' },
      { metodo: 'GET', caminho: '/api/graduacao/status/aluno/1' },
      { metodo: 'GET', caminho: '/api/graduacao/status/aluno/6' },
      { nome: 'inexistente', metodo: 'GET', caminho: '/api/graduacao/status/aluno/99' },
      { nome: 'ainda tem grau', metodo: 'PUT', caminho: '/api/graduacao/2/exame', corpo: { dataExame: AMANHA } },
      { nome: 'em conferência', metodo: 'PUT', caminho: '/api/graduacao/4/exame', corpo: { dataExame: AMANHA } },
      { nome: 'sem tempo mínimo', metodo: 'PUT', caminho: '/api/graduacao/5/exame', corpo: { dataExame: AMANHA } },
      { metodo: 'PUT', caminho: '/api/graduacao/1/exame', corpo: { dataExame: AMANHA } },
      { nome: 'desmarcar', metodo: 'PUT', caminho: '/api/graduacao/9/exame', corpo: { dataExame: null } },
      { nome: 'data inválida', metodo: 'PUT', caminho: '/api/graduacao/1/exame', corpo: { dataExame: '2026-02-31' } },
      { nome: 'sem corpo', metodo: 'PUT', caminho: '/api/graduacao/1/exame' },
      { nome: 'troca para o plano da nova faixa', metodo: 'POST', caminho: '/api/graduacao', corpo: { alunoId: 1, faixaNova: 'ROXA', grausNova: 0, observacao: 'Exame ok' } },
      { nome: 'dois planos na faixa: aviso', metodo: 'POST', caminho: '/api/graduacao', corpo: { alunoId: 7, faixaNova: 'PRETA', grausNova: 0, data: ONTEM } },
      { nome: 'grau na mesma faixa', metodo: 'POST', caminho: '/api/graduacao', corpo: { alunoId: 2, faixaNova: 'AZUL', grausNova: 2 } },
      { nome: 'igual à atual', metodo: 'POST', caminho: '/api/graduacao', corpo: { alunoId: 3, faixaNova: 'BRANCA', grausNova: 0 } },
      { nome: 'graus demais', metodo: 'POST', caminho: '/api/graduacao', corpo: { alunoId: 3, faixaNova: 'BRANCA', grausNova: 5 } },
      { nome: 'aluno inexistente', metodo: 'POST', caminho: '/api/graduacao', corpo: { alunoId: 99, faixaNova: 'AZUL', grausNova: 0 } },
      { nome: 'validação', metodo: 'POST', caminho: '/api/graduacao', corpo: { grausNova: 7 } },
      { nome: 'observação longa demais', metodo: 'POST', caminho: '/api/graduacao', corpo: { alunoId: 3, faixaNova: 'BRANCA', grausNova: 1, observacao: 'x'.repeat(300) } },
      { metodo: 'GET', caminho: '/api/graduacao/historico' },
      { metodo: 'GET', caminho: '/api/graduacao/historico?alunoId=1' },
      { metodo: 'GET', caminho: '/api/graduacao/status' },
      { metodo: 'GET', caminho: '/api/alunos/1' },
    ],
  },
]
