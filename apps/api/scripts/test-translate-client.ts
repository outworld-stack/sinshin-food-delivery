import assert from 'node:assert/strict'
import { TranslateClient, TranslatorError, type TranslationCall } from '../src/domain/translation/translate-client'
import { RedisService } from '../src/infra/redis/redis'

// Exercise the actual atomic admission scripts across two independent API connections.
const address = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379')
assert(['localhost', '127.0.0.1', '[::1]'].includes(address.hostname), 'Translation tests require local Redis')
const first = new RedisService(address.href)
const second = new RedisService(address.href)
const config = { translatorUrl: `http://${crypto.randomUUID()}.translator.test`, translatorToken: crypto.randomUUID() }
const timing = { pollMs: 5, queueMs: 1500, executionMs: 500, transportMs: 800, drainMs: 80 }
const client = new TranslateClient({ config, redis: first, timing })
const replica = new TranslateClient({ config, redis: second, timing })
const admin: TranslationCall = { caller: 'admin' }
const background: TranslationCall = { caller: 'background', jobAttempt: 2 }
const calls: string[][] = []
const logs: string[] = []
let active = 0
let peak = 0
const originalFetch = globalThis.fetch
const originalInfo = console.info
const ok = (texts: string[]) => Response.json({ translations: texts.map(text => 'ar-' + text) })
let respond: (texts: string[], signal: AbortSignal) => Promise<Response> = async texts => ok(texts)
const gate = () => Promise.withResolvers<void>()
const until = async (condition: () => boolean) => {
  const limit = Date.now() + 1500
  while (!condition()) {
    assert(Date.now() < limit, 'Test condition timed out')
    await Bun.sleep(3)
  }
}
const isFailure = (status: number, reason: string, disposition: TranslatorError['retryDisposition']) =>
  (error: unknown) => error instanceof TranslatorError && error.status === status && error.reason === reason && error.retryDisposition === disposition
const testKey = 'test:translation:' + crypto.randomUUID()

try {
  assert(await first.connect() && await second.connect(), 'Local Redis must be available')
  console.info = (label, record) => {
    assert.equal(label, '[translate] batch')
    logs.push(record)
  }
  globalThis.fetch = (async (input, init) => {
    assert.equal(String(input), config.translatorUrl + '/translate')
    assert.equal(init?.method, 'POST')
    assert.equal(new Headers(init.headers).get('x-translator-token'), config.translatorToken)
    assert.equal((init as BunFetchRequestInit).timeout, false, 'a runtime idle timer must not preempt the transport drain')
    assert.equal(init.keepalive, false)
    assert.equal(init.redirect, 'manual', 'redirects must not replay the inference POST')
    const { texts } = JSON.parse(String(init.body)) as { texts: string[] }
    calls.push(texts)
    peak = Math.max(peak, ++active)
    try { return await respond(texts, init.signal!) } finally { active-- }
  }) as typeof fetch

  const held = gate()
  respond = async texts => {
    if (texts[0] === 'sensitive content') await held.promise
    return ok(texts)
  }
  const firstBatch = client.translate(['sensitive content'], background)
  await until(() => calls.length === 1)
  const nextBackground = client.translate(['background'], background)
  const interactive = replica.translate(['admin'], { caller: 'admin', requestId: 'preview-id' })
  await Bun.sleep(60)
  assert.equal(calls.length, 1, 'only the active batch reaches the translator')
  held.resolve()
  assert.deepEqual(await Promise.all([firstBatch, nextBackground, interactive]), [['ar-sensitive content'], ['ar-background'], ['ar-admin']])
  assert.deepEqual(calls.map(batch => batch[0]), ['sensitive content', 'admin', 'background'])
  assert.equal(peak, 1)
  const record = logs.map(line => JSON.parse(line)).find(log => log.requestId === 'preview-id')
  assert.equal(record.caller, 'admin')
  assert.equal(record.attempt, 1)
  assert.equal(record.upstreamStatus, 200)
  assert(record.queueWaitMs >= 35 && record.totalMs >= record.queueWaitMs + record.executionMs)

  // Run the production deadlines and the observed 245s inference on the same accelerated clock.
  const normalTimeout = globalThis.setTimeout
  const normalSignalTimeout = AbortSignal.timeout
  try {
    globalThis.setTimeout = new Proxy(normalTimeout, {
      apply(target, receiver, [callback, delay, ...args]) {
        return Reflect.apply(target, receiver, [callback, delay / 1000, ...args])
      },
    })
    AbortSignal.timeout = ms => normalSignalTimeout.call(AbortSignal, ms / 1000)
    const defaults = new TranslateClient({ config, redis: {
      claimTranslation: async () => 'claimed', finishTranslation: async () => true,
    } })
    respond = (texts, signal) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(ok(texts)), 245_000)
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) }, { once: true })
    })
    assert.deepEqual(await defaults.translate(['observed slow operation'], admin), ['ar-observed slow operation'])
    assert.equal(calls.filter(batch => batch[0] === 'observed slow operation').length, 1)
  } finally {
    globalThis.setTimeout = normalTimeout
    AbortSignal.timeout = normalSignalTimeout
  }

  const slow = new TranslateClient({ config, redis: first, timing: { ...timing, executionMs: 35 } })
  const released = gate()
  respond = async texts => {
    if (texts[0] === 'slow') await released.promise
    return ok(texts)
  }
  await assert.rejects(slow.translate(['slow'], admin), isFailure(504, 'execution_deadline', 'terminal'))
  const after = replica.translate(['after'], admin)
  await Bun.sleep(40)
  assert.equal(calls.at(-1)![0], 'slow', 'the timed-out caller retains the active inference slot')
  assert.equal(active, 1)
  released.resolve()
  assert.deepEqual(await after, ['ar-after'])
  assert.equal(calls.filter(batch => batch[0] === 'slow').length, 1)
  assert(logs.some(line => JSON.parse(line).event === 'drained'))

  const stalled = new TranslateClient({ config, redis: first, timing: { ...timing, executionMs: 20, transportMs: 55 } })
  respond = (_texts, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  await assert.rejects(stalled.translate(['stalled'], background), isFailure(504, 'execution_deadline', 'terminal'))
  await until(() => logs.some(line => JSON.parse(line).reason === 'transport_deadline'))
  assert.equal(calls.filter(batch => batch[0] === 'stalled').length, 1)

  const statuses: [number, number, string, TranslatorError['retryDisposition']][] = [
    [400, 422, 'invalid_input', 'terminal'], [422, 422, 'invalid_input', 'terminal'],
    [401, 502, 'upstream_auth', 'terminal'], [403, 502, 'upstream_auth', 'terminal'],
    [429, 429, 'upstream_rate_limit', 'defer'], [503, 503, 'upstream_unavailable', 'defer'],
    [500, 502, 'upstream_http_error', 'retry'], [502, 502, 'upstream_http_error', 'terminal'],
    [504, 504, 'upstream_timeout', 'terminal'], [307, 502, 'upstream_http_error', 'terminal'],
  ]
  for (const [http, expected, reason, disposition] of statuses) {
    const before: number = calls.length
    respond = async () => new Response('sensitive upstream detail', { status: http, headers: { 'retry-after': '42' } })
    await assert.rejects(client.translate(['private'], admin), (error: unknown) => {
      assert(isFailure(expected, reason, disposition)(error) && error instanceof TranslatorError)
      assert.equal(error.upstreamStatus, http)
      if (http === 429 || http === 503) assert.equal(error.retryAfterSeconds, 42)
      return true
    })
    assert.equal(calls.length, before + 1)
  }
  respond = async () => Response.json({ translations: [null] })
  await assert.rejects(client.translate(['private'], admin), isFailure(502, 'invalid_response', 'terminal'))
  respond = async () => { throw new DOMException('sensitive abort detail', 'AbortError') }
  await assert.rejects(client.translate(['private'], admin), isFailure(502, 'transport_aborted', 'terminal'))
  const beforeNetwork = calls.length
  respond = async () => { throw new Error('sensitive connection detail') }
  await assert.rejects(client.translate(['private'], admin), isFailure(502, 'connection_lost', 'terminal'))
  assert.equal(calls.length, beforeNetwork + 1)
  const shortQueue = new TranslateClient({ config, redis: second, timing: { ...timing, queueMs: 20 } })
  await assert.rejects(shortQueue.translate(['never dispatched'], admin), isFailure(504, 'queue_deadline', 'defer'))
  assert.equal(calls.length, beforeNetwork + 1, 'ambiguous network failure reserves the lease during recovery')
  respond = async texts => ok(texts)
  const segments = Array.from({ length: 49 }, (_, i) => 'segment' + i)
  assert.deepEqual(await client.translate(segments, admin), segments.map(text => 'ar-' + text))
  assert(calls.slice(beforeNetwork + 1).every(batch => batch.length <= 16))
  assert(!logs.join('').includes('sensitive'))
  assert(!logs.join('').includes('private'))
  assert(!logs.join('').includes(config.translatorToken))

  // A background waiter can be promoted when an admin joins that same field/revision.
  const claim = (id: string, caller: 'admin' | 'background') => first.claimTranslation(testKey, id, caller, 3000)
  assert.equal(await claim('owner', 'background'), 'claimed')
  assert.equal(await claim('first-bg', 'background'), 'waiting')
  assert.equal(await claim('shared-field', 'background'), 'waiting')
  assert.equal(await claim('shared-field', 'admin'), 'waiting')
  for (const id of ['bg2', 'bg3', 'bg4']) assert.equal(await claim(id, 'background'), 'waiting')
  assert.equal(await claim('extra', 'background'), 'full')
  assert.equal(await first.finishTranslation(testKey, 'owner', 0), true)
  assert.equal(await claim('first-bg', 'background'), 'waiting')
  assert.equal(await claim('shared-field', 'admin'), 'claimed')
  assert.equal(await second.finishTranslation(testKey, 'owner', 0), false, 'a delayed former owner cannot release another batch')
  assert.equal(await claim('first-bg', 'background'), 'waiting')
  assert.equal(await second.finishTranslation(testKey, 'shared-field', 0), true)
  assert.equal(await claim('first-bg', 'background'), 'claimed')

  const offline = new TranslateClient({ config, redis: { claimTranslation: async () => null, finishTranslation: async () => false } })
  const n = calls.length
  await assert.rejects(offline.translate(['not sent'], background), isFailure(503, 'admission_unavailable', 'defer'))
  assert.equal(calls.length, n, 'coordination failure must fail closed')
} finally {
  globalThis.fetch = originalFetch
  console.info = originalInfo
  await first.del(testKey, testKey + ':admins', testKey + ':background', testKey + ':live')
  await Promise.all([first.close(), second.close()])
}
console.log('Translator transport, error mapping, Redis admission, cross-replica priority and timeout checks passed.')
