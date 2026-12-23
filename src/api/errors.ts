/** O anime, filme ou série pedido não existe: tentar de novo não adianta. */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NotFoundError'
  }
}
