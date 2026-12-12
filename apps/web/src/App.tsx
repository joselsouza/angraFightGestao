import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { carregarModelos } from './lib/face'
import Layout from './components/Layout'
import { ultimoPerfil, useAuth } from './lib/auth'
import { MENU_ALUNO } from './lib/menu'
import { loginInicial } from './lib/host'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import AlunosLista from './pages/alunos/AlunosLista'
import AlunoForm from './pages/alunos/AlunoForm'
import Planos from './pages/planos/Planos'
import Mensalidades from './pages/financeiro/Mensalidades'
import Inadimplentes from './pages/financeiro/Inadimplentes'
import CobrancasAvulsas from './pages/financeiro/CobrancasAvulsas'
import NovaCobranca from './pages/financeiro/NovaCobranca'
import Reconhecimento from './pages/presenca/Reconhecimento'
import Chamada from './pages/presenca/Chamada'
import HistoricoPresenca from './pages/presenca/HistoricoPresenca'
import ProximasGraduacoes from './pages/graduacao/ProximasGraduacoes'
import Regras from './pages/graduacao/Regras'
import HistoricoGraduacao from './pages/graduacao/HistoricoGraduacao'
import Conferencia from './pages/graduacao/Conferencia'
import Usuarios from './pages/usuarios/Usuarios'
import CookieBanner from './components/CookieBanner'
import LoginAluno from './pages/portal/LoginAluno'
import MinhasMensalidades from './pages/portal/MinhasMensalidades'
import MeuPerfil from './pages/portal/MeuPerfil'
import PrimeiroAcesso from './pages/portal/PrimeiroAcesso'
import InicioAluno from './pages/portal/InicioAluno'
import MinhaEvolucao, { MinhasGraduacoes, MinhasPresencas } from './pages/portal/MinhaEvolucao'
import TurmasHorarios from './pages/portal/TurmasHorarios'
import Turmas from './pages/turmas/Turmas'

export default function App() {
  const { usuario } = useAuth()
  const { pathname } = useLocation()

  const login = loginInicial({ pathname, hostname: window.location.hostname, ultimoPerfil: ultimoPerfil() })
  const ehAluno = usuario ? usuario.perfil === 'ALUNO' : login === 'aluno'
  useEffect(() => {
    const link = document.querySelector('link[rel="manifest"]')
    if (link) link.setAttribute('href', ehAluno ? '/site-aluno.webmanifest' : '/site.webmanifest')
  }, [ehAluno])

  useEffect(() => {
    if (!usuario || usuario.perfil === 'ALUNO') return undefined
    const t = setTimeout(() => { carregarModelos().catch(() => {}) }, 4000)
    return () => clearTimeout(t)
  }, [usuario])

  if (!usuario) {
    return (
      <>
        <Routes>
          <Route path="aluno" element={<LoginAluno />} />
          <Route path="entrar" element={<Login />} />
          <Route path="*" element={login === 'aluno' ? <LoginAluno /> : <Login />} />
        </Routes>
        <CookieBanner />
      </>
    )
  }

  if (usuario.perfil !== 'ALUNO' && /^\/aluno\/?$/.test(pathname)) {
    return <LoginAluno />
  }

  if (usuario.perfil === 'ALUNO' && usuario.senhaPadrao) {
    return (
      <Routes>
        <Route path="primeiro-acesso" element={<PrimeiroAcesso />} />
        <Route path="*" element={<Navigate to="/primeiro-acesso" replace />} />
      </Routes>
    )
  }

  if (usuario.perfil === 'ALUNO') {
    return (
      <>
        <Routes>
          <Route element={<Layout menu={MENU_ALUNO} />}>
            <Route index element={<InicioAluno />} />
            <Route path="evolucao" element={<MinhaEvolucao />} />
            <Route path="evolucao/presencas" element={<MinhasPresencas />} />
            <Route path="evolucao/graduacoes" element={<MinhasGraduacoes />} />
            <Route path="financeiro" element={<MinhasMensalidades />} />
            <Route path="turmas" element={<TurmasHorarios />} />
            <Route path="perfil" element={<MeuPerfil />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        <CookieBanner />
      </>
    )
  }

  return (
    <>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="alunos" element={<AlunosLista />} />
        <Route path="alunos/novo" element={<AlunoForm />} />
        <Route path="alunos/:id" element={<AlunoForm />} />
        <Route path="planos" element={<Planos />} />
        <Route path="financeiro/mensalidades" element={<Mensalidades />} />
        <Route path="financeiro/inadimplentes" element={<Inadimplentes />} />
        <Route path="financeiro/cobrancas" element={<CobrancasAvulsas />} />
        <Route path="financeiro/cobrancas/nova" element={<NovaCobranca />} />
        <Route path="cobrancas/*" element={<Navigate to="/financeiro/mensalidades" replace />} />
        <Route path="presenca/reconhecimento" element={<Reconhecimento />} />
        <Route path="presenca/chamada" element={<Chamada />} />
        <Route path="presenca/historico" element={<HistoricoPresenca />} />
        <Route path="turmas" element={<Turmas />} />
        <Route path="graduacao/proximas" element={<ProximasGraduacoes />} />
        <Route path="graduacao/aptos" element={<Navigate to="/graduacao/proximas" replace />} />
        <Route path="graduacao/regras" element={<Regras />} />
        <Route path="graduacao/historico" element={<HistoricoGraduacao />} />
        <Route path="graduacao/conferencia" element={<Conferencia />} />
        {usuario.perfil === 'ADMIN' && <Route path="usuarios" element={<Usuarios />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    <CookieBanner />
    </>
  )
}
