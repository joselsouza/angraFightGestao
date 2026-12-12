export class NegocioException extends Error {
  override name = 'NegocioException'
}

export class NaoEncontradoException extends Error {
  override name = 'NaoEncontradoException'
  constructor(recurso: string, id: unknown) {
    super(`${recurso} não encontrado(a): ${String(id)}`)
  }
}

export class HttpErro extends Error {
  override name = 'HttpErro'
  constructor(
    readonly status: number,
    mensagem?: string,
  ) {
    super(mensagem)
  }
}

export class ValidacaoException extends Error {
  override name = 'ValidacaoException'
}

export class ErroPadrao extends Error {
  override name = 'ErroPadrao'
  constructor(readonly status: number) {
    super(String(status))
  }
}
