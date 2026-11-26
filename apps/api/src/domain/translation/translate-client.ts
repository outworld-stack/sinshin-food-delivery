import { createHash } from 'node:crypto'
import type { AppConfig } from '#/infra/config/env'
import type { RedisService } from '#/infra/redis/redis'
import { AppError, type AppErrorCode } from '#/domain/shared/errors'

export type TranslationCall = { caller: 'admin' | 'background'; requestId?: string; jobAttempt?: number }

// Yield to waiting interactive requests between groups of at most one native batch of single-line texts.
const BATCH_SIZE = 16
const timing = {
  queueMs: 15 * 60_000,
  pollMs: 750,
  // Production completed individual requests in up to 245s. Queue time has its own clock.
  executionMs: 6 * 60_000,
  // A caller deadline cannot cancel Python inference. Keep its socket and lease while it drains.
  transportMs: 12 * 60_000,
  drainMs: 6 * 60_000,
}

export class TranslatorError extends AppError {
  constructor(
    code: AppErrorCode, status: number, message: string,
    readonly reason: string,
    readonly retryDisposition: 'terminal' | 'defer' | 'retry',
    readonly upstreamStatus?: number,
    readonly retryAfterSeconds?: number,
    readonly uncertain = false,
  ) {
    super(code, message, status, { reason, upstreamStatus, retryAfterSeconds })
  }
}

function retryAfter(response: Response): number | undefined {
  const value = response.headers.get('retry-after')?.trim()
  if (!value) return undefined
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000)
  return Number.isSafeInteger(seconds) && seconds >= 0 && Number.isFinite(new Date(Date.now() + seconds * 1000).getTime())
    ? seconds : undefined
}

function httpFailure(response: Response): TranslatorError {
  const status = response.status
  switch (status) {
    case 400:
    case 422:
      return new TranslatorError('VALIDATION_ERROR', 422, 'متن ارسالی برای مترجم معتبر نیست.', 'invalid_input', 'terminal', status)
    case 401:
    case 403:
      // The rejected credential belongs to the API, not the signed-in admin.
      return new TranslatorError('TRANSLATOR_AUTH_ERROR', 502, 'مترجم اعتبارنامهٔ سرویس ترجمه را نپذیرفت.', 'upstream_auth', 'terminal', status)
    case 429:
      return new TranslatorError('RATE_LIMITED', 429, 'مترجم تعداد درخواست‌ها را محدود کرده است.', 'upstream_rate_limit', 'defer', status, retryAfter(response))
    case 503:
      return new TranslatorError('SERVICE_UNAVAILABLE', 503, 'سرویس مترجم آماده نیست (HTTP 503).', 'upstream_unavailable', 'defer', status, retryAfter(response))
    case 408:
    case 504:
      return new TranslatorError('TRANSLATOR_TIMEOUT', 504, `مهلت پاسخ مترجم به پایان رسید (HTTP ${status}).`, 'upstream_timeout', 'terminal', status, undefined, true)
    default:
      // The direct Python service explicitly returns 500 on a finished handler failure.
      // A gateway response cannot establish whether inference is still running.
      return new TranslatorError('TRANSLATOR_UPSTREAM_ERROR', 502, `مترجم خطای HTTP ${status} برگرداند.`,
        'upstream_http_error', status === 500 ? 'retry' : 'terminal', status, undefined, status > 500 || status === 499)
  }
}

function transportFailure(error: unknown, aborted: boolean): TranslatorError {
  if (error instanceof TranslatorError) return error
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
  const name = error instanceof Error ? error.name : undefined
  if (aborted || name === 'TimeoutError' || code === 'ETIMEDOUT') {
    return new TranslatorError('TRANSLATOR_TIMEOUT', 504, 'مهلت ارتباط با مترجم به پایان رسید.',
      aborted ? 'transport_deadline' : 'transport_timeout', 'terminal', undefined, undefined, true)
  }
  if (code === 'ConnectionRefused' || code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return new TranslatorError('TRANSLATOR_UPSTREAM_ERROR', 502, 'برقراری اتصال به مترجم امکان‌پذیر نبود.', 'connect_failed', 'defer')
  }
  const reason = name === 'AbortError' ? 'transport_aborted' : 'connection_lost'
  return new TranslatorError('TRANSLATOR_UPSTREAM_ERROR', 502, 'ارتباط با مترجم پیش از دریافت پاسخ قطع شد.',
    reason, 'terminal', undefined, undefined, true)
}

type Admission = Pick<RedisService, 'claimTranslation' | 'finishTranslation'>
type TranslatorConfig = Pick<AppConfig, 'translatorUrl'> & Partial<Pick<AppConfig, 'translatorToken'>>

export class TranslateClient {
  private readonly limits: typeof timing
  private readonly key: string
  private readonly headers: Record<string, string> = { 'content-type': 'application/json' }

  constructor(private readonly deps: { config: TranslatorConfig; redis: Admission; timing?: Partial<typeof timing> }) {
    this.limits = { ...timing, ...deps.timing }
    const token = deps.config.translatorToken?.trim()
    if (token) this.headers['x-translator-token'] = token
    const endpoint = createHash('sha256').update(deps.config.translatorUrl).digest('hex')
    this.key = `translation:admission:{${endpoint}}`
  }

  /** Health does not acquire the Python inference lock. */
  async health(): Promise<{ up: boolean; model: string }> {
    try {
      const res = await fetch(`${this.deps.config.translatorUrl}/health`, { signal: AbortSignal.timeout(4_000) })
      if (!res.ok) return { up: false, model: '' }
      const body = await res.json() as { ready?: boolean; model?: string }
      return { up: body.ready === true, model: typeof body.model === 'string' ? body.model : '' }
    } catch {
      return { up: false, model: '' }
    }
  }

  async translate(texts: string[], call: TranslationCall): Promise<string[]> {
    const requestId = call.requestId ?? crypto.randomUUID()
    const out: string[] = []
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      out.push(...await this.translateBatch(texts.slice(i, i + BATCH_SIZE), call, requestId, i / BATCH_SIZE + 1))
    }
    return out
  }

  private async admit(ticket: string, call: TranslationCall, queuedAt: number): Promise<void> {
    const deadline = queuedAt + this.limits.queueMs
    while (Date.now() < deadline) {
      const result = await this.deps.redis.claimTranslation(this.key, ticket, call.caller, this.limits.transportMs + this.limits.drainMs)
      if (result === null) throw new TranslatorError('SERVICE_UNAVAILABLE', 503, 'صف هماهنگی مترجم در دسترس نیست.', 'admission_unavailable', 'defer')
      if (result === 'full') throw new TranslatorError('RATE_LIMITED', 429, 'صف انتظار مترجم پر است.', 'queue_full', 'defer')
      if (Date.now() >= deadline) break
      if (result === 'claimed') return
      await Bun.sleep(Math.max(0, Math.min(this.limits.pollMs, deadline - Date.now())))
    }
    throw new TranslatorError('TRANSLATOR_TIMEOUT', 504, 'مهلت انتظار در صف مترجم به پایان رسید.', 'queue_deadline', 'defer')
  }

  private async translateBatch(batch: string[], call: TranslationCall, requestId: string, batchNumber: number): Promise<string[]> {
    const queuedAt = Date.now()
    const ticket = crypto.randomUUID()
    let startedAt: number | undefined
    let admittedCaller: TranslationCall['caller'] | undefined
    let upstreamStatus: number | null = null
    const report = (event: string, failure?: TranslatorError) => {
      const now = Date.now()
      console.info('[translate] batch', JSON.stringify({
        requestId, caller: admittedCaller ?? call.caller, batch: batchNumber,
        jobAttempt: call.jobAttempt, attempt: startedAt === undefined ? 0 : 1,
        queueWaitMs: (startedAt ?? now) - queuedAt, executionMs: startedAt === undefined ? 0 : now - startedAt,
        totalMs: now - queuedAt, upstreamStatus, status: failure?.status ?? 200, event,
        reason: failure?.reason ?? null,
      }))
    }
    try {
      await this.admit(ticket, call, queuedAt)
    } catch (error) {
      // A Redis reply may have been lost after the claim. No inference was dispatched.
      await this.deps.redis.finishTranslation(this.key, ticket, 0)
      report('rejected', error as TranslatorError)
      throw error
    }

    startedAt = Date.now()
    admittedCaller = call.caller
    const signal = AbortSignal.timeout(this.limits.transportMs)
    let resultTimer: ReturnType<typeof setTimeout>
    let timedOut = false
    const deadline = new Promise<never>((_, reject) => {
      resultTimer = setTimeout(() => {
        timedOut = true
        const failure = new TranslatorError('TRANSLATOR_TIMEOUT', 504, 'مترجم در مهلت تعیین‌شده پاسخ نداد.', 'execution_deadline', 'terminal', undefined, undefined, true)
        report('timed_out', failure)
        reject(failure)
      }, this.limits.executionMs)
    })
    const execute = async () => {
      let failure: TranslatorError | undefined
      try {
        const response = await fetch(`${this.deps.config.translatorUrl}/translate`, {
          method: 'POST', headers: this.headers, body: JSON.stringify({ texts: batch, source: 'pes', target: 'arb' }),
          signal, timeout: false, keepalive: false, redirect: 'manual',
        })
        upstreamStatus = response.status
        if (!response.ok) {
          void response.body?.cancel().catch(() => {})
          throw httpFailure(response)
        }
        const body: unknown = await response.json()
        const out = body && typeof body === 'object' && 'translations' in body ? body.translations : null
        if (!Array.isArray(out) || out.length !== batch.length || !out.every(v => typeof v === 'string')) {
          throw new SyntaxError('invalid translation response')
        }
        return out as string[]
      } catch (error) {
        failure = error instanceof SyntaxError
          ? new TranslatorError('TRANSLATOR_UPSTREAM_ERROR', 502, 'پاسخ مترجم معتبر نیست.', 'invalid_response', 'terminal', upstreamStatus ?? undefined)
          : transportFailure(error, signal.aborted)
        throw failure
      } finally {
        clearTimeout(resultTimer!)
        report(timedOut ? 'drained' : failure ? 'failed' : 'completed', failure)
        await this.deps.redis.finishTranslation(this.key, ticket, failure?.uncertain ? this.limits.drainMs : 0)
      }
    }
    return Promise.race([deadline, execute()])
  }
}
