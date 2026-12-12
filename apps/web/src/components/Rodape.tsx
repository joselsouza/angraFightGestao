import { abrirPreferenciasCookies } from '../lib/cookies'

export default function Rodape({ escuro = false }: { escuro?: boolean }) {
  return (
    <footer className={`rodape-site ${escuro ? 'escuro' : ''}`}>
      <span>
        Feito por José Neto -{' '}
        <a href="https://wa.me/5524993147474" target="_blank" rel="noreferrer">(24)993147474</a>
      </span>
      <button className="btn-link" onClick={abrirPreferenciasCookies}>Preferências de cookies</button>
    </footer>
  )
}
