/** Erro de regra de negócio: vira 400 (igual à NegocioException do Java). */
export class NegocioException extends Error {
  override name = 'NegocioException'
}

/** Recurso inexistente: vira 404 (igual à NaoEncontradoException do Java). */
export class NaoEncontradoException extends Error {
  override name = 'NaoEncontradoException'
  constructor(recurso: string, id: unknown) {
    super(`${recurso} não encontrado(a): ${String(id)}`)
  }
}

/** Erro com status HTTP explícito (equivale ao ResponseStatusException do Spring). */
export class HttpErro extends Error {
  override name = 'HttpErro'
  constructor(
    readonly status: number,
    mensagem?: string,
  ) {
    super(mensagem)
  }
}

/** Corpo de entrada inválido (equivale ao MethodArgumentNotValidException). */
export class ValidacaoException extends Error {
  override name = 'ValidacaoException'
}
