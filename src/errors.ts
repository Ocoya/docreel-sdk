/**
 * Every error the SDK throws is a DocreelError. HTTP errors carry the API's
 * `code` and `message` ({"error": {"code", "message"}}) and the HTTP status;
 * each status has its own subclass so `instanceof` reads well in a catch.
 */
export class DocreelError extends Error {
  /** HTTP status, or 0 when no answer came back. */
  readonly status: number
  /** The API's error code, e.g. `invalid_goal`, `plan_required`, `rate_limited`. */
  readonly code: string
  readonly headers: Record<string, string>

  constructor(message: string, {status = 0, code = 'error', headers = {}}: {status?: number, code?: string, headers?: Record<string, string>} = {}) {
    super(message)
    this.name = new.target.name
    this.status = status
    this.code = code
    this.headers = headers
  }
}

/** 400: something sent is wrong. The message says what. */
export class DocreelValidationError extends DocreelError {}
/** 401: no key, or the key is wrong or revoked. */
export class DocreelAuthenticationError extends DocreelError {}
/** 403: the project's plan does not include the API (`plan_required`). */
export class DocreelPermissionError extends DocreelError {}
/** 404: no such guide or run in this key's project. */
export class DocreelNotFoundError extends DocreelError {}
/** 409: the guide is still being drafted (`still_drafting`). */
export class DocreelConflictError extends DocreelError {}
/** 429: too many requests. */
export class DocreelRateLimitError extends DocreelError {
  /** Seconds to wait before trying again, from `Retry-After`. */
  get retryAfter(): number {
    const seconds = Number(this.headers['retry-after'])
    return this.headers['retry-after'] !== undefined && Number.isFinite(seconds) && seconds >= 0 ? seconds : 60
  }
}
/** 5xx: Docreel's side failed. Try again. */
export class DocreelServerError extends DocreelError {}
/** The request never got an answer (DNS, TLS, connection reset). */
export class DocreelConnectionError extends DocreelError {}
/** The request or a wait took longer than allowed. */
export class DocreelTimeoutError extends DocreelError {}
/** A webhook's signature is missing, wrong or too old. */
export class DocreelSignatureVerificationError extends DocreelError {}

export const errorFor = (status: number, code: string, message: string, headers: Record<string, string>) => {
  const options = {status, code, headers}
  if (status === 400) return new DocreelValidationError(message, options)
  if (status === 401) return new DocreelAuthenticationError(message, options)
  if (status === 403) return new DocreelPermissionError(message, options)
  if (status === 404) return new DocreelNotFoundError(message, options)
  if (status === 409) return new DocreelConflictError(message, options)
  if (status === 429) return new DocreelRateLimitError(message, options)
  if (status >= 500) return new DocreelServerError(message, options)
  return new DocreelError(message, options)
}
