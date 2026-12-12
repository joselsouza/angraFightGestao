import type { CSSProperties } from 'react'
import academia from 'virtual:academia'

export default function Logotipo({ className = '' }: { className?: string }) {
  if (academia.logotipo) {
    return (
      <span className={`logotipo ${className}`} role="img" aria-label={academia.nome}
        style={{ '--logotipo-url': `url("${academia.logotipo}")`, '--logotipo-proporcao': academia.logotipoProporcao } as CSSProperties} />
    )
  }
  return <span className={className}>{academia.marca[0]}<b>{academia.marca[1]}</b></span>
}
