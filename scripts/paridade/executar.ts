/**
 * Teste de paridade: executa os mesmos cenários no back-end Java e na API Node, cada um com o
 * seu banco LOCAL zerado do mesmo jeito, e compara status, cabeçalhos relevantes e JSON.
 *
 *   JAVA_URL=http://localhost:8092 NODE_URL=http://localhost:8093 \
 *   JAVA_DB=postgresql://postgres@localhost:54329/angrafight_paridade \
 *   NODE_DB=postgresql://postgres@localhost:54329/angrafight_paridade_node \
 *   JWT_SECRET=... npx tsx scripts/paridade/executar.ts [filtro]
 *
 * Os dois servidores devem usar o mesmo APP_JWT_SECRET. Só aceita bancos locais.
 *
 * O Asaas nunca é chamado de verdade: o script sobe dois Asaas falsos locais (um por
 * back-end; ASAAS_BASE_URL=http://127.0.0.1:8094/v3 no Java e :8095/v3 no Node, com
 * ASAAS_API_KEY=chave-falsa) e compara também as requisições que cada um recebeu.
 */
import pg from 'pg'
import { exigirBancoLocal } from '../../apps/api/src/env.js'
import { ServicoDeTokens } from '../../apps/api/src/lib/token.js'
import { AsaasFalso } from '../../apps/api/test/asaas-falso.js'
import { CENARIOS, type AcaoAsaas, type Passo, type Quem } from './cenarios.js'
import { diferencas, normalizar, normalizarCabecalho, semOrdem, type Resposta } from './comparar.js'

const JAVA_URL = process.env.JAVA_URL ?? 'http://localhost:8092'
const NODE_URL = process.env.NODE_URL ?? 'http://localhost:8093'
const JAVA_DB = process.env.JAVA_DB ?? 'postgresql://postgres@localhost:54329/angrafight_paridade'
const NODE_DB = process.env.NODE_DB ?? 'postgresql://postgres@localhost:54329/angrafight_paridade_node'
const SEGREDO = process.env.JWT_SECRET ?? 'segredo-de-paridade-com-mais-de-32-caracteres'
/** bcrypt de "admin123" gerado pelo Java. */
const HASH_ADMIN123 = '$2a$10$HJ6WYr/jYvY73Jsc8foCy.hXCqHI3A.XAZDK9wRvFwSECCIM7vYia'

const TABELAS = [
  'push_avisos_enviados', 'push_inscricoes', 'aluno_acessos', 'cobrancas', 'graduacoes', 'presencas',
  'mensalidades', 'turma_horarios', 'turmas', 'alunos', 'responsaveis', 'plano_faixas', 'planos',
  'regras_graduacao', 'usuarios', 'keep_alive',
]

const SEED = [
  `INSERT INTO planos (nome, tipo, valor, descricao) VALUES
     ('Mensal Adulto', 'MENSALIDADE', 150.00, 'Plano mensal padrão'),
     ('Bolsista', 'BOLSISTA', 0.00, 'Aluno isento de mensalidade')`,
  `INSERT INTO regras_graduacao (faixa, presencas_minimas, meses_minimos, meses_minimos_grau) VALUES
     ('BRANCA', 40, 4, 4), ('CINZA', 40, 4, 4), ('AMARELA', 40, 4, 4), ('LARANJA', 40, 4, 4),
     ('VERDE', 40, 4, 4), ('AZUL', 80, 8, 8), ('ROXA', 80, 8, 8), ('MARROM', 80, 8, 8), ('PRETA', 120, 12, 12)`,
  `INSERT INTO usuarios (nome, email, senha_hash, perfil, criado_em) VALUES
     ('Admin Teste', 'admin@teste.com', '${HASH_ADMIN123}', 'ADMIN', '2026-01-01T12:00:00Z'),
     ('Prof Teste', 'prof@teste.com', '${HASH_ADMIN123}', 'INSTRUTOR', '2026-01-02T12:00:00Z')`,
]

async function zerar(url: string, sqlExtra: string[]): Promise<void> {
  exigirBancoLocal(url)
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    await c.query(`TRUNCATE ${TABELAS.join(', ')} RESTART IDENTITY CASCADE`)
    for (const s of [...SEED, ...sqlExtra]) await c.query(s)
  } finally {
    await c.end()
  }
}

// DATE como texto (o pg converteria para Date no fuso local); TIMESTAMPTZ é normalizado depois.
pg.types.setTypeParser(1082, (v: string) => v)

function normalizarLinha(linha: Record<string, unknown>): Record<string, unknown> {
  const r: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(linha)) {
    if (v instanceof Date) r[k] = '<data-hora>'
    else if (k === 'publica' || k === 'privada') r[k] = '<chave-vapid>'
    else if (typeof v === 'string' && v.startsWith('data:image/jpeg;base64,')) r[k] = '<jpeg>'
    else if (typeof v === 'string' && /^\$2[aby]\$/.test(v)) r[k] = '<bcrypt>'
    else r[k] = v
  }
  return r
}

/** Conteúdo de todas as tabelas (para comparar o efeito das requisições no banco). */
async function estadoDoBanco(url: string): Promise<Record<string, unknown[]>> {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    const estado: Record<string, unknown[]> = {}
    for (const t of [...TABELAS, 'push_chaves']) {
      const r = await c.query(`SELECT * FROM ${t} ORDER BY 1, 2`)
      estado[t] = r.rows.map(normalizarLinha)
    }
    return estado
  } finally {
    await c.end()
  }
}

const tokens = new ServicoDeTokens(SEGREDO, 12)

function autorizacao(quem: Quem | undefined): Record<string, string> {
  if (!quem || quem === 'admin') return { Authorization: 'Bearer ' + tokens.gerarUsuario({ id: 1, email: 'admin@teste.com', nome: 'Admin Teste', perfil: 'ADMIN' }).valor }
  if (quem === 'instrutor') return { Authorization: 'Bearer ' + tokens.gerarUsuario({ id: 2, email: 'prof@teste.com', nome: 'Prof Teste', perfil: 'INSTRUTOR' }).valor }
  if (quem === 'nenhum') return {}
  return { Authorization: 'Bearer ' + tokens.gerarAluno({ id: quem.aluno, nome: quem.nome ?? 'Aluno' }).valor }
}

const PORTA_ASAAS_JAVA = Number(process.env.PORTA_ASAAS_JAVA ?? 8094)
const PORTA_ASAAS_NODE = Number(process.env.PORTA_ASAAS_NODE ?? 8095)

async function acaoNoAsaas(base: string, a: AcaoAsaas): Promise<void> {
  const r = await fetch(base + a.asaas, { method: 'POST', body: a.corpo === undefined ? undefined : JSON.stringify(a.corpo) })
  if (!r.ok) throw new Error(`Ação ${a.asaas} falhou no Asaas falso (${r.status})`)
}

const CABECALHOS_COMPARADOS = ['allow', 'www-authenticate', 'access-control-allow-origin']

async function chamar(base: string, p: Passo): Promise<Resposta> {
  const cab: Record<string, string> = { 'Accept-Language': 'pt-BR', ...autorizacao(p.como), ...(p.cabecalhos ?? {}) }
  let body: string | undefined
  if (p.corpoBruto !== undefined) {
    body = p.corpoBruto
    cab['Content-Type'] = 'application/json'
  } else if (p.corpo !== undefined) {
    body = JSON.stringify(p.corpo)
    cab['Content-Type'] = 'application/json'
  }
  const r = await fetch(base + p.caminho, { method: p.metodo, headers: cab, body })
  const texto = await r.text()
  const ct = r.headers.get('content-type') ?? ''
  const tipo: Resposta['tipo'] = !texto
    ? 'vazio'
    : ct.includes('problem+json')
      ? 'problema'
      : ct.includes('json')
        ? 'json'
        : 'texto'
  const cabecalhos: Record<string, string> = {}
  for (const h of CABECALHOS_COMPARADOS) {
    const v = r.headers.get(h)
    if (v) cabecalhos[h] = normalizarCabecalho(h, v)
  }
  let corpo: unknown = texto
  if (tipo === 'json' || tipo === 'problema') corpo = JSON.parse(texto)
  return { status: r.status, tipo, corpo, cabecalhos }
}

async function main(): Promise<void> {
  const filtro = process.argv[2]
  const cenarios = CENARIOS.filter((c) => !filtro || c.nome.includes(filtro))
  let passos = 0
  let falhas = 0
  const asaasJava = new AsaasFalso()
  const asaasNode = new AsaasFalso()
  const [urlAsaasJava, urlAsaasNode] = [await asaasJava.iniciar(PORTA_ASAAS_JAVA), await asaasNode.iniciar(PORTA_ASAAS_NODE)]
  for (const cenario of cenarios) {
    await zerar(JAVA_DB, cenario.sql ?? [])
    await zerar(NODE_DB, cenario.sql ?? [])
    asaasJava.zerar()
    asaasNode.zerar()
    console.log(`\n▶ ${cenario.nome}`)
    for (const p of cenario.passos) {
      if ('asaas' in p) {
        await acaoNoAsaas(urlAsaasJava, p)
        await acaoNoAsaas(urlAsaasNode, p)
        continue
      }
      passos++
      const [j, n] = [await chamar(JAVA_URL, p), await chamar(NODE_URL, p)]
      const difs: string[] = []
      if (j.status !== n.status) difs.push(`status ${j.status} (Java) ≠ ${n.status} (Node)`)
      if (j.tipo !== n.tipo) difs.push(`tipo de corpo ${j.tipo} (Java) ≠ ${n.tipo} (Node)`)
      difs.push(...diferencas(j.cabecalhos, n.cabecalhos, 'cabeçalhos'))
      if (!p.ignorarCorpo) {
        const [cj, cn] = [normalizar(j.corpo), normalizar(n.corpo)]
        difs.push(...(p.semOrdem ? diferencas(semOrdem(cj), semOrdem(cn)) : diferencas(cj, cn)))
      }
      const rotulo = `${p.metodo} ${p.caminho}${p.nome ? ` (${p.nome})` : ''}`
      if (difs.length) {
        falhas++
        console.log(`  ✗ ${rotulo} → ${j.status}/${n.status}`)
        for (const d of difs.slice(0, 15)) console.log(`      ${d}`)
      } else {
        console.log(`  ✓ ${rotulo} → ${n.status}`)
      }
    }
    if (asaasJava.requisicoes.length || asaasNode.requisicoes.length) {
      passos++
      // Multiconjunto: consultas sem ORDER BY no Java (sincronizações) podem chamar em outra ordem.
      const difsAsaas = diferencas(semOrdem(normalizar(asaasJava.requisicoes)), semOrdem(normalizar(asaasNode.requisicoes)), 'asaas')
      if (difsAsaas.length) {
        falhas++
        console.log('  ✗ requisições enviadas ao Asaas')
        for (const d of difsAsaas.slice(0, 15)) console.log(`      ${d}`)
      } else {
        console.log(`  ✓ requisições enviadas ao Asaas (${asaasNode.requisicoes.length})`)
      }
    }
    passos++
    const difsBanco = diferencas(await estadoDoBanco(JAVA_DB), await estadoDoBanco(NODE_DB), 'banco')
    if (difsBanco.length) {
      falhas++
      console.log('  ✗ estado final do banco')
      for (const d of difsBanco.slice(0, 15)) console.log(`      ${d}`)
    } else {
      console.log('  ✓ estado final do banco (todas as tabelas)')
    }
  }
  await asaasJava.parar()
  await asaasNode.parar()
  console.log(`\nParidade: ${passos - falhas}/${passos} verificações idênticas (requisições + estado do banco) em ${cenarios.length} cenários.`)
  process.exit(falhas ? 1 : 0)
}

void main()
