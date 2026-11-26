import type { TranslationEntityType } from '@sinshin/shared'
import { AppError, Err, type AppErrorCode } from '#/domain/shared/errors'
import type { RedisService } from '#/infra/redis/redis'
import type { TranslationCall } from './translate-client'

type PreviewState =
  | { status: 'pending' }
  | { status: 'completed'; result: unknown }
  | { status: 'failed'; code: AppErrorCode; httpStatus: number; message: string; details?: unknown }

// A crashed submitter stops renewing the pending receipt. Redis retains the last 32 results for 10 minutes.
const PENDING_TTL_SECONDS = 120
const MAX_ACTIVE = 16
type PreviewStore = Pick<RedisService, 'set' | 'expire' | 'readTranslationPreview' | 'finishTranslationPreview'>

export class PreviewRequests {
  private active = 0
  constructor(private readonly store: PreviewStore, private readonly prefix = 'translation:preview') {}

  async submit(owner: string, entityType: TranslationEntityType | undefined, work: (call: TranslationCall) => Promise<unknown>) {
    const requestId = crypto.randomUUID()
    const startedAt = performance.now()
    const report = (status: number, reason?: string) => console.info('[translate] preview', JSON.stringify({
      requestId, caller: 'admin', totalMs: Math.round(performance.now() - startedAt), status, reason: reason ?? null,
    }))
    if (this.active >= MAX_ACTIVE) {
      report(429, 'preview_queue_full')
      throw Err.rateLimited('صف پیش‌نمایش ترجمه پر است.')
    }
    this.active++
    const key = this.key(owner, requestId)
    try {
      const saved = await this.store.set(key, JSON.stringify({ entityType, state: { status: 'pending' } }), { ex: PENDING_TTL_SECONDS })
      if (saved !== 'OK') throw Err.serviceUnavailable('ثبت درخواست پیش‌نمایش ترجمه امکان‌پذیر نبود.')
    } catch (error) {
      this.active--
      report(503, 'preview_store_unavailable')
      throw error
    }

    const finish = async () => {
      const heartbeat = setInterval(() => { void this.store.expire(key, PENDING_TTL_SECONDS) }, 30_000)
      heartbeat.unref()
      let state: PreviewState
      try {
        state = { status: 'completed', result: await work({ caller: 'admin', requestId }) }
        report(200)
      } catch (error) {
        const failure = error instanceof AppError ? error : Err.internal()
        state = { status: 'failed', httpStatus: failure.status, code: failure.code, message: failure.message, details: failure.details }
        report(failure.status, failure.code)
      } finally {
        clearInterval(heartbeat)
      }
      const record = JSON.stringify({ entityType, state })
      // Redis can recover while a preview finishes. Repeat only the write of the finished result.
      for (const delay of [0, 2_000, 5_000, 25_000]) {
        if (delay) await Bun.sleep(delay)
        if (await this.store.finishTranslationPreview(key, this.prefix + ':finished', record)) return
      }
      console.error('[translate] could not store preview result', { requestId })
    }
    setImmediate(() => {
      void finish()
        .catch(() => console.error('[translate] preview status write failed', { requestId }))
        .finally(() => { this.active-- })
    })
    return { requestId }
  }

  async status(owner: string, requestId: string, authorize: (type: TranslationEntityType) => void) {
    const record = await this.store.readTranslationPreview(this.key(owner, requestId))
    if (record === undefined) throw new AppError('PREVIEW_STATUS_UNAVAILABLE', 'خواندن وضعیت ترجمه موقتاً امکان‌پذیر نیست.', 503)
    if (record === null) throw Err.notFound('درخواست ترجمه یافت نشد یا مهلت دریافت نتیجه پایان یافته است.')
    const { entityType, state } = JSON.parse(record) as { entityType?: TranslationEntityType; state: PreviewState }
    if (entityType) authorize(entityType)
    if (state.status === 'failed') throw new AppError(state.code, state.message, state.httpStatus, state.details)
    return state
  }

  private key(owner: string, requestId: string) {
    return `${this.prefix}:${owner}:${requestId}`
  }
}
