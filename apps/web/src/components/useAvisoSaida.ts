import { useEffect } from 'react'

export function useAvisoSaida(ativo: boolean): void {
  useEffect(() => {
    if (!ativo) return undefined
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [ativo])
}
