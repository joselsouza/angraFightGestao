/**
 * Fluxos principais no navegador, em sequência e sobre o mesmo banco local (angrafight_e2e):
 * login → turma → alunos com foto → chamada → reconhecimento facial → graduação → mensalidades → portal.
 */
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FOTOS = fileURLToPath(new URL('../../.local/e2e-fotos/', import.meta.url))
const foto = (n: string) => `${FOTOS}${n}`

test.describe.configure({ mode: 'serial' })
test.skip(!existsSync(foto('turma.jpg')), 'rode e2e/baixar-fotos.sh antes')

let page: Page
const avisos: string[] = []
const workers: string[] = []

/** Data local (America/Sao_Paulo) deslocada em meses, no formato AAAA-MM-DD. */
function mesesAtras(n: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
}

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() === 'warning' || m.type() === 'error') avisos.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => avisos.push(`pageerror: ${e.message}`))
  page.on('worker', (w) => {
    workers.push(w.url())
    if (process.env.E2E_DEBUG) console.log('worker', w.url())
  })
  if (process.env.E2E_DEBUG) page.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 160)))
})

test.afterAll(async () => {
  if (process.env.E2E_DEBUG) console.log({ workers, avisos })
  await page.close()
})

test('login da equipe', async () => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Aceitar todos' }).click()
  await page.getByLabel('E-mail', { exact: true }).fill('admin@e2e.local')
  await page.getByLabel('Senha', { exact: true }).fill('errada')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha inválidos.')

  await page.getByLabel('Senha', { exact: true }).fill('admin123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible()
  await expect(page.getByText('Admin E2E')).toBeVisible()
})

test('cadastro de turma com horário hoje', async () => {
  await page.goto('/turmas')
  await page.getByRole('button', { name: 'Nova turma' }).click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Nome *').fill('Adulto')
  const dia = new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Sao_Paulo' })
  const n = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(dia) + 1
  await modal.locator('#hd0').selectOption(String(n))
  await modal.locator('#hi0').fill('00:00')
  await modal.locator('#hf0').fill('23:59')
  await modal.getByRole('button', { name: 'Salvar' }).click()
  await expect(modal).toBeHidden()
  await expect(page.getByRole('cell', { name: /Adulto/ }).first()).toBeVisible()
})

async function cadastrarAluno(dados: {
  nome: string
  arquivo: string
  cpf?: string
  graus?: string
  ultimaGraduacao?: string
}): Promise<void> {
  await page.goto('/alunos/novo')
  await expect(page.getByRole('heading', { name: 'Novo aluno' })).toBeVisible()
  await page.getByLabel('Nome completo *').fill(dados.nome)
  await page.getByLabel('Data de nascimento *').fill('1990-05-10')
  await page.getByLabel('Sexo *').selectOption('MASCULINO')
  if (dados.cpf) await page.getByLabel('CPF', { exact: true }).fill(dados.cpf)
  if (dados.graus) await page.getByLabel('Graus').selectOption(dados.graus)
  if (dados.ultimaGraduacao) await page.locator('#graduacao').fill(dados.ultimaGraduacao)
  await page.getByLabel('Plano', { exact: true }).selectOption({ label: 'Mensal Adulto · R$ 150,00' })

  // foto pela "Galeria": o input escondido recebe o arquivo, o worker acha o rosto e gera o vetor
  await page.locator('input[type=file]:not([capture])').setInputFiles(foto(dados.arquivo))
  await expect(page.getByText('✔ Rosto identificado na foto.')).toBeVisible({ timeout: 120_000 })
  await page.getByText(/autorizou/).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page).toHaveURL(/\/alunos$/)
}

test('cadastro de alunos com foto (rosto detectado no worker TS)', async () => {
  await cadastrarAluno({ nome: 'Barack Obama', arquivo: 'obama-2012.jpg', cpf: '529.982.247-25' })
  await cadastrarAluno({ nome: 'Joe Biden', arquivo: 'biden.jpg', graus: '1', ultimaGraduacao: mesesAtras(6) })

  await expect(page.getByRole('row', { name: /Barack Obama/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /Joe Biden/ })).toBeVisible()
  // o reconhecimento rodou no worker (face.worker), sem cair no modo "página"
  expect(workers.some((u) => /face\.worker/.test(u))).toBe(true)
  expect(avisos.filter((a) => a.includes('usando a página'))).toEqual([])
})

test('chamada manual', async () => {
  await page.goto('/presenca/chamada')
  await expect(page.locator('#turma')).toHaveValue(/^\d+:\d+$/)
  const biden = page.getByRole('button', { name: /Joe Biden/ })
  await biden.click()
  await expect(biden).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Salvar presença' }).click()
  await expect(page.getByText(/Presença salva: 1 aluno\(s\) presente\(s\) na turma Adulto/)).toBeVisible()
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible()
})

test('reconhecimento facial da foto da turma', async () => {
  await page.goto('/presenca/reconhecimento')
  await expect(page.getByRole('button', { name: 'Escolher da galeria' })).toBeEnabled({ timeout: 120_000 })
  await page.locator('input[type=file][multiple]').setInputFiles(foto('turma.jpg'))

  // 3 rostos: Obama (foto DIFERENTE da do cadastro) e Biden reconhecidos; Harris não cadastrada
  await expect(page.getByText(/Última foto: 3 rosto\(s\), 2 reconhecido\(s\), 1 não reconhecido\(s\)\./)).toBeVisible({
    timeout: 120_000,
  })
  const lista = page.locator('.lista-reconhecidos')
  await expect(lista.getByText('Barack Obama')).toBeVisible()
  await expect(lista.getByText('Joe Biden')).toBeVisible()
  await expect(lista.locator('.item', { hasText: 'Joe Biden' }).getByText('já registrado')).toBeVisible()
  await expect(lista.locator('.item', { hasText: 'Barack Obama' }).getByText(/\d+% de confiança/)).toBeVisible()

  await page.getByRole('button', { name: 'Salvar presença' }).click()
  await expect(page.getByText(/Presença salva: 1 nova\(s\) presença\(s\) na turma Adulto/)).toBeVisible()
})

test('graduação: dar grau e ver no histórico', async () => {
  await page.goto('/graduacao/proximas')
  const linha = page.getByRole('row', { name: /Joe Biden/ })
  await expect(linha).toBeVisible()
  await linha.getByRole('button', { name: 'Dar grau' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal.locator('#gn')).toHaveValue('2')
  await modal.getByRole('button', { name: 'Dar grau' }).click()
  await expect(page.getByText(/Joe Biden graduado\(a\) para Branca · 2º grau\./)).toBeVisible()

  await page.goto('/graduacao/historico')
  await expect(page.getByRole('row', { name: /Joe Biden/ })).toBeVisible()
})

test('mensalidades: gerar o mês e receber', async () => {
  await page.goto('/financeiro/mensalidades')
  await expect(page.getByText(/Integração com o Asaas ainda não configurada/)).toBeVisible()
  await page.getByRole('button', { name: 'Gerar mensalidades do mês' }).click()
  await expect(page.getByText(/2 mensalidade\(s\) gerada\(s\)\./)).toBeVisible()

  const linha = page.getByRole('row', { name: /Barack Obama/ })
  await linha.getByRole('button', { name: 'Receber' }).click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Forma de pagamento').selectOption('DINHEIRO')
  await modal.getByRole('button', { name: 'Confirmar pagamento' }).click()
  await expect(modal).toBeHidden()
  await expect(page.getByRole('row', { name: /Barack Obama/ }).getByText('Pago', { exact: true })).toBeVisible()
  // vencimento no dia 10: depois disso a mensalidade em aberto aparece como atrasada
  const emAberto = new Date().getDate() > 10 ? 'Atrasado' : 'Pendente'
  await expect(page.getByRole('row', { name: /Joe Biden/ }).getByText(emAberto, { exact: true })).toBeVisible()
})

test('portal do aluno: primeiro acesso, financeiro, presenças e graduações', async () => {
  await page.getByRole('button', { name: 'Sair' }).click()
  await page.goto('/aluno')
  await page.getByLabel('CPF', { exact: true }).fill('52998224725')
  await page.getByLabel('Senha', { exact: true }).fill('123456')
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(page.getByRole('heading', { name: 'Crie a sua senha' })).toBeVisible()
  await page.getByLabel('Nova senha', { exact: true }).fill('senha-nova-1')
  await page.getByLabel('Confirme a nova senha').fill('senha-nova-1')
  await page.getByRole('button', { name: 'Salvar e entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Olá, Barack' })).toBeVisible()
  await expect(page.getByText('Registrada')).toBeVisible()

  await page.goto('/financeiro')
  await expect(page.getByText('Tudo em dia')).toBeVisible()
  await expect(page.locator('tr', { hasText: 'Pago' })).toHaveCount(1)

  await page.goto('/evolucao/presencas')
  await expect(page.getByText('Presença de hoje registrada.')).toBeVisible()
  await expect(page.getByRole('cell', { name: /Adulto/ })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Reconhecimento facial' })).toBeVisible()

  await page.goto('/evolucao/graduacoes')
  await expect(page.getByText('Nenhuma graduação registrada no sistema ainda.')).toBeVisible()
})

test('portal do aluno: página de graduações com graduação (bug do <Faixa> sem import)', async () => {
  // Biden recebeu grau; dá a ele um acesso e confere a página que quebrava no front-end atual.
  await page.getByRole('button', { name: 'Sair' }).click()
  await page.goto('/entrar')
  await page.getByLabel('E-mail', { exact: true }).fill('admin@e2e.local')
  await page.getByLabel('Senha', { exact: true }).fill('admin123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible()
  await page.goto('/alunos')
  await page.getByRole('row', { name: /Joe Biden/ }).click()
  await page.getByLabel('CPF', { exact: true }).fill('111.444.777-35')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page).toHaveURL(/\/alunos$/)
  await page.getByRole('button', { name: 'Sair' }).click()

  await page.goto('/aluno')
  await page.getByLabel('CPF', { exact: true }).fill('11144477735')
  await page.getByLabel('Senha', { exact: true }).fill('123456')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByLabel('Nova senha', { exact: true }).fill('senha-nova-2')
  await page.getByLabel('Confirme a nova senha').fill('senha-nova-2')
  await page.getByRole('button', { name: 'Salvar e entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Olá, Joe' })).toBeVisible()
  await page.goto('/evolucao/graduacoes')
  await expect(page.getByRole('heading', { name: 'Histórico de graduação' })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Branca' })).toHaveCount(1)
  expect(avisos.filter((a) => a.startsWith('pageerror'))).toEqual([])
})
