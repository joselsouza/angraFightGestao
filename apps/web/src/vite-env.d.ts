/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string
}

/** Dados da academia escolhida no build (academia.plugin.ts). */
declare module 'virtual:academia' {
  const academia: {
    id: string
    nome: string
    nomeCompleto: string
    marca: [string, string]
    subtitulo: string
    despedida: string
    apiUrl: string
    logotipo: string | null
    logotipoProporcao: number | null
  }
  export default academia
}
