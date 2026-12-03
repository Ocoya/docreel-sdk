import {DocreelAuthenticationError, DocreelConnectionError, DocreelError, DocreelRateLimitError, DocreelTimeoutError, DocreelValidationError, errorFor} from './errors'
import type {
  CreateGuideParams,
  CreateGuideResult,
  Guide,
  GuideDetail,
  GuideLinks,
  HookResult,
  List,
  ListGuidesParams,
  Page,
  Project,
  RateLimit,
  Run,
  UpdateProjectParams,
  Version,
} from './types'

export const VERSION = '0.1.0'
export const DEFAULT_BASE_URL = 'https://app.docreel.io'

type Fetch = (input: string, init: RequestInit) => Promise<Response>

export type DocreelOptions = {
  /** Project API key (`dr_live_...`), from Settings → API and MCP. Defaults to `DOCREEL_API_KEY`. */
  apiKey?: string
  /** Defaults to `DOCREEL_BASE_URL` or https://app.docreel.io. */
  baseUrl?: string
  /** Per request. Default 60 seconds. */
  timeoutMs?: number
  /** Retries for rate limits, server errors and dropped connections. Default 2. */
  maxRetries?: number
  /** A fetch to use instead of the global one (tests, proxies, older runtimes). */
  fetch?: Fetch
}

export type WaitOptions = {
  /** How often to check. Default 10 seconds, as the docs advise. */
  intervalMs?: number
  /** Give up after this long. Default 20 minutes. */
  timeoutMs?: number
  /** Called after every check. */
  onUpdate?: (value: any) => void
  signal?: AbortSignal
}

const env = (name: string): string | undefined => {
  const value = (globalThis as {process?: {env?: Record<string, string | undefined>}}).process?.env?.[name]
  return value?.trim() || undefined
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason)
  const timer = setTimeout(resolve, ms)
  signal?.addEventListener('abort', () => {
    clearTimeout(timer)
    reject(signal.reason)
  }, {once: true})
})

const query = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') q.set(key, String(value))
  const s = q.toString()
  return s ? `?${s}` : ''
}

const id = (value: string, what: string) => {
  if (!value || typeof value !== 'string') throw new DocreelValidationError(`A ${what} id is required.`, {code: 'invalid_id'})
  return encodeURIComponent(value)
}

/** A step's screenshot from a guide's stable links. Steps count from 1. */
export const screenshotUrl = (links: Pick<GuideLinks, 'screenshot'>, step: number) => links.screenshot.replace('{step}', String(step))

/** The deploy hook URL from a full URL or a bare token. */
export const hookUrl = (urlOrToken: string, baseUrl = DEFAULT_BASE_URL) =>
  /^https?:\/\//.test(urlOrToken) ? urlOrToken : `${baseUrl.replace(/\/+$/, '')}/api/hooks/${encodeURIComponent(urlOrToken)}`

const isFinished = (run: Run) => run.status === 'done' || run.status === 'failed'

/**
 * The Docreel REST API client.
 *
 *   const docreel = new Docreel({ apiKey: process.env.DOCREEL_API_KEY })
 *   const { data } = await docreel.guides.list({ status: 'broken' })
 */
export class Docreel {
  readonly baseUrl: string
  /** Rate-limit headers from the most recent answer. */
  rateLimit: RateLimit | null = null
  private readonly apiKey?: string
  private readonly timeoutMs: number
  private readonly maxRetries: number
  private readonly fetchImpl: Fetch

  constructor(options: DocreelOptions = {}) {
    this.apiKey = options.apiKey?.trim() || env('DOCREEL_API_KEY')
    this.baseUrl = (options.baseUrl || env('DOCREEL_BASE_URL') || DEFAULT_BASE_URL).replace(/\/+$/, '')
    this.timeoutMs = options.timeoutMs ?? 60_000
    this.maxRetries = options.maxRetries ?? 2
    const f = options.fetch ?? (globalThis.fetch as Fetch | undefined)
    if (!f) throw new DocreelError('No fetch available. Use Node.js 18 or newer, or pass `fetch` in the options.')
    this.fetchImpl = f
  }

  // ---- Guides -------------------------------------------------------------

  readonly guides = {
    /** One page of guides, newest first. */
    list: (params: ListGuidesParams = {}) =>
      this.request<Page<Guide>>('GET', `/guides${query({limit: params.limit, cursor: params.cursor, status: params.status})}`),

    /** Every guide, page after page: `for await (const guide of docreel.guides.listAll())`. */
    listAll: (params: Omit<ListGuidesParams, 'cursor'> = {}) => this.everyGuide(params),

    /** Steps, narration, the live version with screenshot and video URLs, the run in progress and the last run. */
    get: (guideId: string) => this.request<GuideDetail>('GET', `/guides/${id(guideId, 'guide')}`),

    /** Makes a guide from a goal. The agent drafts the steps, then a recording starts by itself. */
    create: (params: CreateGuideParams) => this.request<CreateGuideResult>('POST', '/guides', params),

    /** Queues a recording. If one is already queued or running, that run comes back instead. */
    rerecord: (guideId: string) => this.request<Run>('POST', `/guides/${id(guideId, 'guide')}/rerecord`),

    /** Versions, newest first. */
    versions: (guideId: string, params: {limit?: number} = {}) =>
      this.request<List<Version>>('GET', `/guides/${id(guideId, 'guide')}/versions${query({limit: params.limit})}`),

    /** Draft and recording runs, newest first. */
    runs: (guideId: string, params: {limit?: number} = {}) =>
      this.request<List<Run>>('GET', `/guides/${id(guideId, 'guide')}/runs${query({limit: params.limit})}`),

    /**
     * Waits until nothing is queued or running for the guide and it is past
     * drafting: after `create()` that covers the draft and the first recording.
     */
    wait: (guideId: string, options: WaitOptions = {}) =>
      this.poll(() => this.guides.get(guideId), (g) => !g.activeRun && g.status !== 'drafting' && g.status !== 'ready', `guide ${guideId}`, options),
  }

  // ---- Runs ---------------------------------------------------------------

  readonly runs = {
    /** A run with its counts, the version it made and its last 50 log lines. */
    get: (runId: string) => this.request<Run>('GET', `/runs/${id(runId, 'run')}`),

    /** Polls a run until it is `done` or `failed`, and returns it. */
    wait: (runId: string, options: WaitOptions = {}) => this.poll(() => this.runs.get(runId), isFinished, `run ${runId}`, options),
  }

  // ---- Project ------------------------------------------------------------

  readonly project = {
    /** The key's project: name, app URL, languages, webhook URL, voice and captions. */
    get: () => this.request<Project>('GET', '/project'),

    /** Sets the narration voice and the caption look. Applies from the next recording. */
    update: (params: UpdateProjectParams) => this.request<Project>('PATCH', '/project', params),
  }

  // ---- Deploy hook --------------------------------------------------------

  readonly hooks = {
    /**
     * Calls a project's deploy hook: queues a re-record of every guide. Needs
     * no API key; the token in the URL is the secret. `wait` holds the
     * recordings back that many seconds (up to 3600).
     */
    trigger: async (urlOrToken: string, options: {wait?: number} = {}) => {
      if (!urlOrToken) throw new DocreelValidationError('A deploy hook URL is required. Find it in Settings → Re-recording.', {code: 'invalid_hook'})
      const url = new URL(hookUrl(urlOrToken, this.baseUrl))
      if (options.wait) url.searchParams.set('wait', String(Math.round(options.wait)))
      return this.send<HookResult>('POST', url.toString(), undefined, false)
    },
  }

  // ---- Plumbing -----------------------------------------------------------

  private async *everyGuide(params: Omit<ListGuidesParams, 'cursor'>): AsyncGenerator<Guide> {
    let cursor: string | undefined
    do {
      const page = await this.guides.list({limit: 100, ...params, cursor})
      yield* page.data
      cursor = page.nextCursor ?? undefined
    } while (cursor)
  }

  /** Calls any /api/v1 path, for endpoints newer than this SDK. */
  request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.send<T>(method, `${this.baseUrl}/api/v1${path.startsWith('/') ? path : `/${path}`}`, body, true)
  }

  private async send<T>(method: string, url: string, body: unknown, auth: boolean): Promise<T> {
    if (auth && !this.apiKey) {
      throw new DocreelAuthenticationError('No API key. Pass `apiKey` or set DOCREEL_API_KEY. Create one in Docreel under Settings → API and MCP.', {status: 401, code: 'unauthorized'})
    }
    // Only reads and refused (429) writes are safe to send twice; rerecord returns the same run either way.
    const retryable = (status: number) => status === 429 || (status >= 500 && (method === 'GET' || url.endsWith('/rerecord')))

    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), this.timeoutMs)
      let response: Response
      try {
        response = await this.fetchImpl(url, {
          method,
          headers: {
            Accept: 'application/json',
            'User-Agent': `docreel-sdk/${VERSION}`,
            ...(auth ? {Authorization: `Bearer ${this.apiKey}`} : {}),
            ...(body === undefined ? {} : {'Content-Type': 'application/json'}),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        })
      }
      catch (error: any) {
        clearTimeout(timer)
        const timedOut = controller.signal.aborted
        if (method === 'GET' && attempt < this.maxRetries) {
          await sleep(500 * 2 ** attempt)
          continue
        }
        if (timedOut) throw new DocreelTimeoutError(`Docreel did not answer within ${this.timeoutMs / 1000}s (${method} ${url}).`, {code: 'timeout'})
        throw new DocreelConnectionError(`Could not reach Docreel (${method} ${url}): ${error?.message || error}`, {code: 'connection_error'})
      }
      clearTimeout(timer)

      const headers: Record<string, string> = {}
      response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value })
      if (headers['x-ratelimit-limit']) {
        this.rateLimit = {limit: Number(headers['x-ratelimit-limit']), remaining: Number(headers['x-ratelimit-remaining']), reset: Number(headers['x-ratelimit-reset'])}
      }

      const text = await response.text()
      let data: any = undefined
      try {
        data = text ? JSON.parse(text) : undefined
      }
      catch {}

      if (response.ok) return data as T

      const code = data?.error?.code || (typeof data?.error === 'string' ? 'error' : `http_${response.status}`)
      const message = data?.error?.message || (typeof data?.error === 'string' ? data.error : `Docreel answered HTTP ${response.status}.`)
      const error = errorFor(response.status, code, message, headers)

      if (attempt < this.maxRetries && retryable(response.status)) {
        const wait = error instanceof DocreelRateLimitError ? error.retryAfter * 1000 : 500 * 2 ** attempt
        // Don't sit for an hour on the guide-creation limit; let the caller decide.
        if (wait <= 60_000) {
          await sleep(wait)
          continue
        }
      }
      throw error
    }
  }

  private async poll<T>(load: () => Promise<T>, done: (value: T) => boolean, what: string, {intervalMs = 10_000, timeoutMs = 20 * 60_000, onUpdate, signal}: WaitOptions): Promise<T> {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      const value = await load()
      onUpdate?.(value)
      if (done(value)) return value
      if (Date.now() + intervalMs > deadline) throw new DocreelTimeoutError(`Gave up waiting for ${what} after ${Math.round(timeoutMs / 1000)}s.`, {code: 'wait_timeout'})
      await sleep(intervalMs, signal)
    }
  }
}
