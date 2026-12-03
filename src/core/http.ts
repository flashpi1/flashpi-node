import { VERSION } from '../version'
import type { WithResponse } from './api-promise'
import { APIError, ConnectionError, FlashpiError, TimeoutError } from './errors'
import {
  type HeadersLike,
  MAX_TIMEOUT_MS,
  checkHeaders,
  headerValue,
  validRetries,
  validTimeout,
} from './validate'

/** Languages the API writes its messages in. Error codes are the same in both. */
export type Language = 'en' | 'es'

/** A `fetch` implementation (the runtime's global `fetch` by default). */
export type Fetch = (input: string, init: RequestInit) => Promise<Response>

/** Options every method accepts as its last argument. */
export interface RequestOptions {
  /**
   * Idempotency-Key of a POST: 1 to 255 visible ASCII characters (no spaces), unique per
   * operation, such as your order id or a UUID. The SDK creates one when it is missing and
   * reuses it on its retries, so a retry never issues a document twice. Ignored by other
   * methods. An `Idempotency-Key` in `headers` works too.
   */
  idempotencyKey?: string | undefined
  /** Milliseconds to wait for each attempt, overriding the client's `timeout`. */
  timeout?: number | undefined
  /** Retries after network errors, timeouts, 429 and 5xx, overriding the client's `maxRetries`. */
  maxRetries?: number | undefined
  /** Cancels the request (and its retries). */
  signal?: AbortSignal | undefined
  /** Language of the API's messages for this request, overriding the client's `language`. */
  language?: Language | undefined
  /**
   * Your own id for the request (`X-Correlation-Id`, 1 to 128 of `A-Za-z0-9._:/+=-`), echoed
   * back and logged by Flashpi.
   */
  correlationId?: string | undefined
  /**
   * Extra headers for this request, in any shape `new Headers()` takes: a plain object, a
   * `Headers` instance or `[name, value]` pairs (an array, a `Map`). A name given twice in pairs
   * gets both values, joined with ", ", as `Headers` does. They are read once, before the first
   * attempt: every retry sends what was read, even if you change them meanwhile.
   *
   * Not Content-Length, Transfer-Encoding, Keep-Alive, Upgrade or Expect, which fetch handles
   * itself. Such a header, or a value with a line break, another control character (other than
   * a tab), a lone surrogate or a character the runtime's `Headers` refuses (above U+00FF on
   * Node.js and Bun), throws a TypeError before anything is sent, as do such `idempotencyKey`,
   * `correlationId` and `language` values; the message never shows the value. The spaces, tabs
   * and line breaks around a value are trimmed, as `Headers` does. An `Idempotency-Key` here is
   * used when `idempotencyKey` is not given.
   */
  headers?: HeadersLike | undefined
}

/** The client settings the HTTP layer needs. */
export interface HttpConfig {
  apiKey: string
  baseUrl: string
  timeout: number
  maxRetries: number
  language: Language | undefined
  fetch: Fetch
  /** The client's `defaultHeaders` (or the copy read from an iterator), checked per request. */
  defaultHeaders: HeadersLike | undefined
}

export type QueryValue = string | number | boolean | null | undefined

type ResponseType = 'json' | 'text' | 'bytes' | 'none'

/** One API operation, as the resources describe it. */
export interface RequestSpec<T> {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  path: string
  query?: object | undefined
  /** A JSON body. */
  body?: unknown
  /** A multipart body, built again for every attempt. */
  multipart?: () => FormData
  /** The Accept header (application/json by default). */
  accept?: string
  /** How to read a successful answer (JSON by default). */
  responseType?: ResponseType
  options?: RequestOptions | undefined
  /** A floor for the per-attempt timeout, for requests the API holds open (sync issuing). */
  minTimeout?: number
  /**
   * For document POSTs: when a retry of this call is answered 422 `idempotency_key_reused`
   * with a `documentId`, an earlier attempt created the document, so this fetches it instead
   * of failing.
   */
  recoverDocument?: (documentId: string, options: RequestOptions) => Promise<WithResponse<T>>
}

/** Longest `Retry-After` the SDK waits for by itself; longer waits (daily quotas) are thrown. */
export const MAX_RETRY_AFTER_MS = 60_000

const INITIAL_RETRY_DELAY_MS = 500
const MAX_RETRY_DELAY_MS = 8_000
/** Waits between checks on an earlier attempt that the API is still running. */
const IN_PROGRESS_FIRST_WAIT_MS = 1_000
const IN_PROGRESS_MAX_WAIT_MS = 5_000

/** Sends requests to the Flashpi API with retries, timeouts and typed errors. */
export class HttpClient {
  readonly #config: HttpConfig

  constructor(config: HttpConfig) {
    this.#config = config
  }

  async request<T>(spec: RequestSpec<T>): Promise<WithResponse<T>> {
    // Checked before anything is sent: fetch would refuse some bad header values only while
    // sending, as a network error that would be retried. Every attempt is built from these
    // copies, so a header the caller changes while a retry waits is never sent unchecked.
    const defaultHeaders = checkHeaders('defaultHeaders', this.#config.defaultHeaders)
    // Read once, whatever their shape: an iterator gives its pairs only once.
    const requestHeaders = checkHeaders('headers', spec.options?.headers)
    const options = checkedOptions(spec.options ?? {}, requestHeaders)
    const maxRetries =
      options.maxRetries === undefined
        ? this.#config.maxRetries
        : validRetries('maxRetries', options.maxRetries)
    const requestTimeout =
      options.timeout === undefined
        ? this.#config.timeout
        : validTimeout('timeout', options.timeout)
    const timeout = Math.min(Math.max(requestTimeout, spec.minTimeout ?? 0), MAX_TIMEOUT_MS)
    const url = this.#url(spec.path, spec.query)
    const idempotencyKey =
      spec.method === 'POST'
        ? (options.idempotencyKey ?? requestHeaders.get('idempotency-key') ?? crypto.randomUUID())
        : undefined
    // Serialized once: every attempt sends the same bytes under the same Idempotency-Key, even
    // when the caller changes the object afterwards.
    const json = spec.body === undefined ? undefined : JSON.stringify(spec.body)
    const started = Date.now()
    let retries = 0
    let waits = 0
    // Whether an earlier attempt may have reached the API without its answer reaching us (a
    // network error, a timeout, or a 5xx from a proxy). Only then can a 409
    // idempotency_key_in_progress be this call's own attempt still running.
    let unanswered = false

    for (let attempt = 0; ; attempt++) {
      const init: RequestInit = {
        method: spec.method,
        headers: this.#headers(spec, options, defaultHeaders, requestHeaders, idempotencyKey),
      }
      if (spec.multipart) init.body = spec.multipart()
      else if (json !== undefined) init.body = json

      let failure: FlashpiError
      try {
        const result = await this.#send<T>(url, init, timeout, options.signal, spec.responseType)
        if (!(result instanceof APIError)) return result
        failure = result
      } catch (error) {
        // The caller's own abort reason goes back untouched.
        if (options.signal?.aborted && error === options.signal.reason) throw error
        if (error instanceof FlashpiError) error.idempotencyKey = idempotencyKey
        if (!(error instanceof ConnectionError)) throw error
        failure = error
      }
      failure.idempotencyKey = idempotencyKey

      if (attempt > 0 && failure instanceof APIError) {
        let recovered: WithResponse<T> | null
        try {
          recovered = await this.#recover(spec, failure, options)
        } catch (error) {
          // The document exists but could not be read: keep the key on the error, so trying
          // again later with it returns the document instead of issuing another.
          if (error instanceof FlashpiError) error.idempotencyKey = idempotencyKey
          throw error
        }
        if (recovered) return recovered

        // This call's earlier attempt is still running on the API (a sync issue whose answer
        // was lost): wait for it with the same key while this call has time left. These checks
        // do not count as retries; once the time is up, the normal retry rules apply.
        if (
          unanswered &&
          failure.status === 409 &&
          failure.code === 'idempotency_key_in_progress'
        ) {
          const wait = Math.min(IN_PROGRESS_FIRST_WAIT_MS * 2 ** waits, IN_PROGRESS_MAX_WAIT_MS)
          if (Date.now() + wait - started <= timeout) {
            waits++
            await sleep(wait, options.signal)
            continue
          }
        }
      }

      if (
        failure instanceof ConnectionError ||
        (failure instanceof APIError && failure.status >= 500 && failure.problem === null)
      ) {
        unanswered = true
      }
      const delay = retryDelay(failure, retries)
      if (delay === null || retries >= maxRetries) throw failure
      retries++
      await sleep(delay, options.signal)
    }
  }

  /** An answer that shows an earlier attempt of this call already did the work. */
  async #recover<T>(
    spec: RequestSpec<T>,
    failure: APIError,
    options: RequestOptions,
  ): Promise<WithResponse<T> | null> {
    if (
      spec.recoverDocument &&
      failure.status === 422 &&
      failure.code === 'idempotency_key_reused'
    ) {
      const documentId = failure.problem?.documentId
      if (typeof documentId === 'string' && documentId !== '') {
        const { idempotencyKey: _unused, ...readOptions } = options
        return spec.recoverDocument(documentId, readOptions)
      }
    }
    // A DELETE retried after a lost answer finds the resource already gone. Not one that
    // answers with the resource (a certificate stays readable once deleted): its 404 is real.
    if (spec.method === 'DELETE' && spec.responseType === 'none' && failure.status === 404) {
      return {
        data: undefined as T,
        response: new Response(null, { status: 204, headers: failure.headers }),
        requestId: failure.requestId,
      }
    }
    return null
  }

  /** One attempt: the answer's data, or the APIError of an error status. */
  async #send<T>(
    url: string,
    init: RequestInit,
    timeout: number,
    userSignal: AbortSignal | undefined,
    responseType: ResponseType = 'json',
  ): Promise<WithResponse<T> | APIError> {
    userSignal?.throwIfAborted()
    const controller = new AbortController()
    const timedOut = new TimeoutError(
      `${init.method ?? 'GET'} ${url} timed out after ${timeout} ms`,
    )
    const timer = setTimeout(() => {
      controller.abort(timedOut)
    }, timeout)
    const onAbort = (): void => {
      controller.abort(userSignal?.reason)
    }
    userSignal?.addEventListener('abort', onAbort, { once: true })

    try {
      let response: Response
      let text: string | undefined
      let bytes: Uint8Array<ArrayBuffer> | undefined
      try {
        response = await this.#config.fetch(url, { ...init, signal: controller.signal })
        if (!response.ok || responseType !== 'bytes') text = await response.text()
        else bytes = new Uint8Array(await response.arrayBuffer())
      } catch (error) {
        if (userSignal?.aborted) throw userSignal.reason
        if (controller.signal.reason === timedOut) throw timedOut
        // Node.js's fetch refused the request as invalid before sending it (a header it does not
        // allow): it would refuse every retry too.
        const refusal = refusalOf(error)
        if (refusal !== undefined) {
          const message = `fetch refused to send ${init.method ?? 'GET'} ${url}: ${refusal}`
          throw new FlashpiError(message, { cause: error })
        }
        throw new ConnectionError(`${init.method ?? 'GET'} ${url} failed: ${describe(error)}`, {
          cause: error,
        })
      }

      const requestId = response.headers.get('x-request-id')
      if (!response.ok) return APIError.from(response.status, response.headers, text ?? '')
      const data = readData(responseType, response.status, text, bytes) as T
      return { data, response, requestId }
    } finally {
      clearTimeout(timer)
      userSignal?.removeEventListener('abort', onAbort)
    }
  }

  #url(path: string, query: object | undefined): string {
    const base = this.#config.baseUrl.replace(/\/+$/, '')
    const search = new URLSearchParams()
    for (const [name, value] of Object.entries(query ?? {}) as [string, QueryValue][]) {
      if (value === undefined || value === null) continue
      search.append(name, String(value))
    }
    const queryString = search.toString()
    return `${base}${path}${queryString ? `?${queryString}` : ''}`
  }

  #headers<T>(
    spec: RequestSpec<T>,
    options: RequestOptions,
    defaultHeaders: Headers,
    requestHeaders: Headers,
    idempotencyKey: string | undefined,
  ): Headers {
    const headers = new Headers({
      accept: spec.accept ?? 'application/json',
      'user-agent': `flashpi-node/${VERSION}`,
    })
    // Lowest priority first: client language, client headers, request language, request headers.
    if (this.#config.language) headers.set('accept-language', this.#config.language)
    overlay(headers, defaultHeaders)
    if (options.language) headers.set('accept-language', options.language)
    overlay(headers, requestHeaders)
    if (options.correlationId !== undefined) headers.set('x-correlation-id', options.correlationId)
    if (idempotencyKey !== undefined) headers.set('idempotency-key', idempotencyKey)
    if (!spec.multipart && spec.body !== undefined) headers.set('content-type', 'application/json')
    // FormData sets its own multipart content type with the boundary.
    if (spec.multipart) headers.delete('content-type')
    headers.set('authorization', `Bearer ${this.#config.apiKey}`)
    return headers
  }
}

/**
 * The caller's options with the values that become headers checked and trimmed as `Headers`
 * trims them ({@link headerValue}), and `headers` replaced by their checked copy
 * ({@link checkHeaders}), so every attempt, every error and a recovered read use the same ones.
 */
function checkedOptions(options: RequestOptions, headers: Headers): RequestOptions {
  const checked: RequestOptions = { ...options, headers }
  if (options.idempotencyKey !== undefined) {
    checked.idempotencyKey = headerValue('idempotencyKey', options.idempotencyKey)
  }
  if (options.correlationId !== undefined) {
    checked.correlationId = headerValue('correlationId', options.correlationId)
  }
  if (options.language !== undefined) {
    checked.language = headerValue('language', options.language) as Language
  }
  return checked
}

/** Sets the headers of `layer` on `headers`, replacing the values `headers` had for their names. */
function overlay(headers: Headers, layer: Headers): void {
  layer.forEach((_value, name) => {
    headers.delete(name)
  })
  layer.forEach((value, name) => {
    headers.append(name, value)
  })
}

function readData(
  responseType: ResponseType,
  status: number,
  text: string | undefined,
  bytes: Uint8Array<ArrayBuffer> | undefined,
): unknown {
  if (responseType === 'bytes') return bytes
  if (responseType === 'text') return text
  if (responseType === 'none' || status === 204 || !text) return undefined
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new FlashpiError(`The API answered ${status} with a body that is not JSON`, {
      cause: error,
    })
  }
}

/**
 * Milliseconds to wait before retrying, or `null` when the failure must not be retried.
 *
 * Retried: network errors and timeouts, 408, 429 and 5xx (with `Retry-After` up to
 * {@link MAX_RETRY_AFTER_MS}), and 409 `idempotency_key_in_progress` (the first attempt is
 * still running). POSTs are safe to retry because they keep their Idempotency-Key.
 */
export function retryDelay(failure: FlashpiError, attempt: number): number | null {
  if (failure instanceof ConnectionError) return backoff(attempt)
  if (!(failure instanceof APIError)) return null
  const { status, code } = failure
  if (status === 409) {
    return code === 'idempotency_key_in_progress' ? Math.max(1_000, backoff(attempt)) : null
  }
  const transient = status === 408 || status === 429 || (status >= 500 && status !== 501)
  // The shared demo certificate is missing: no retry within seconds will fix that.
  if (!transient || code === 'demo_issuer_unavailable') return null
  const retryAfter = failure.retryAfter
  if (retryAfter === null) return backoff(attempt)
  const milliseconds = retryAfter * 1_000
  return milliseconds <= MAX_RETRY_AFTER_MS ? milliseconds : null
}

/** Exponential backoff from 0.5 s up to 8 s, minus up to 25 % of jitter. */
function backoff(attempt: number): number {
  const delay = Math.min(INITIAL_RETRY_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS)
  return Math.round(delay * (1 - Math.random() * 0.25))
}

function sleep(milliseconds: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason as Error)
      return
    }
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(signal?.reason as Error)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, milliseconds)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** The codes of the errors undici, Node.js's fetch, refuses an invalid request with. */
const REFUSAL_CODES = new Set(['UND_ERR_INVALID_ARG', 'UND_ERR_NOT_SUPPORTED'])

/**
 * Why fetch refused to send a request, when it did: the message of undici's error, which names
 * the header it refused, never its value (`invalid keep-alive header`). Otherwise `undefined`.
 */
function refusalOf(error: unknown): string | undefined {
  const cause: unknown = error instanceof Error ? error.cause : undefined
  if (!(cause instanceof Error)) return undefined
  const code: unknown = (cause as { code?: unknown }).code
  return typeof code === 'string' && REFUSAL_CODES.has(code) ? cause.message : undefined
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? ` (${error.cause.message})` : ''
    return `${error.message}${cause}`
  }
  return String(error)
}

/**
 * Encodes path parameters: `pathOf\`/v1/issuers/${issuerId}\``. Rejects empty ids, and `.` and
 * `..`, which URL parsing would turn into the parent path (another resource).
 */
export function pathOf(strings: TemplateStringsArray, ...ids: string[]): string {
  let result = strings[0] ?? ''
  ids.forEach((id, index) => {
    if (typeof id !== 'string' || id.trim() === '') {
      throw new FlashpiError(`Missing id in ${strings.join('{id}')}: got ${JSON.stringify(id)}`)
    }
    if (id === '.' || id === '..') {
      throw new FlashpiError(`Invalid id in ${strings.join('{id}')}: ${JSON.stringify(id)}`)
    }
    result += encodeURIComponent(id) + (strings[index + 1] ?? '')
  })
  return result
}
