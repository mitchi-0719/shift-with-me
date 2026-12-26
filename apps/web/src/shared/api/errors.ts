export class ApiError extends Error {
  constructor(public readonly code: string, public readonly status: number) {
    super(code)
    this.name = 'ApiError'
  }
}

export class ConflictError extends ApiError {
  constructor(code = 'REVISION_CONFLICT') {
    super(code, 409)
    this.name = 'ConflictError'
  }
}
