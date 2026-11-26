import assert from 'node:assert/strict'
import { Elysia } from 'elysia'
import { AppError } from '../src/domain/shared/errors'
import { PreviewRequests } from '../src/domain/translation/preview-requests'
import type { TranslationCall } from '../src/domain/translation/translate-client'
import { adminTranslateRoutes } from '../src/http/routes/admin-translate.routes'
import { RedisService } from '../src/infra/redis/redis'

const address = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379')
assert(['localhost', '127.0.0.1', '[::1]'].includes(address.hostname), 'Preview tests require local Redis')
const first = new RedisService(address.href)
const second = new RedisService(address.href)
const owner = crypto.randomUUID()
const other = crypto.randomUUID()
const prefix = 'test:preview:' + crypto.randomUUID()
let productsWrite = true
let statusReadable = true
let writesEnabled = true
let completedWrites = 0
const previews = new PreviewRequests({
  set: (key, value, opts) => writesEnabled ? first.set(key, value, opts) : Promise.resolve(null),
  expire: first.expire.bind(first),
  finishTranslationPreview: (key, index, result) => {
    completedWrites++
    return completedWrites === 1 ? Promise.resolve(false) : first.finishTranslationPreview(key, index, result)
  },
  readTranslationPreview: first.readTranslationPreview.bind(first),
}, prefix)
const replica = new PreviewRequests({
  set: second.set.bind(second),
  expire: second.expire.bind(second),
  finishTranslationPreview: second.finishTranslationPreview.bind(second),
  readTranslationPreview: key => statusReadable ? second.readTranslationPreview(key) : Promise.resolve(undefined),
}, prefix)
const gate = Promise.withResolvers<void>()
const field = { entityType: 'product', entityId: crypto.randomUUID(), fieldId: 'description', fieldPath: ['description'], sourceText: 'متن', revision: 7 }
const calls: TranslationCall[] = []
const routes = (tickets: PreviewRequests) => new Elysia().onError(({ error, set }) => {
  if (error instanceof AppError) { set.status = error.status; return error.toJSON() }
}).use(adminTranslateRoutes({
  sessions: { authenticate: async (id: string) => ({ user: { id, role: 'admin2' }, ctx: {} }) } as never,
  admin2: { permissionsOf: async () => ({ productsWrite }) } as never,
  previews: tickets,
  translation: {
    previewField: async (input: typeof field, call: TranslationCall) => {
      calls.push(call)
      await gate.promise
      return { ...input, value: 'نص' }
    },
    preview: async () => { throw new AppError('TRANSLATOR_TIMEOUT', 'مهلت پاسخ مترجم به پایان رسید.', 504, { reason: 'execution_deadline' }) },
  } as never,
}))
const submitter = routes(previews)
const reader = routes(replica)
const submit = (path: string, body: unknown) => submitter.handle(new Request('http://localhost/admin/translate/' + path, {
  method: 'POST', headers: { authorization: 'Bearer ' + owner, 'content-type': 'application/json', prefer: 'respond-async' },
  body: JSON.stringify(body),
}))
const poll = (id: string, user: string = owner) => reader.handle(new Request('http://localhost/admin/translate/requests/' + id, {
  headers: { authorization: 'Bearer ' + user },
}))
const receipts: string[] = []
const accepted = async (response: Response) => {
  assert.equal(response.status, 202)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  const { requestId } = await response.json() as { requestId: string }
  assert.match(requestId, /^[0-9a-f-]{36}$/)
  receipts.push(requestId)
  return requestId
}
const untilFinished = async (id: string) => {
  const until = Date.now() + 5_000
  while (Date.now() < until) {
    const response = await poll(id)
    const body = await response.json() as { status?: string; result?: unknown; error?: unknown }
    if (body.status !== 'pending') return { status: response.status, body }
    await Bun.sleep(25)
  }
  throw new Error('Timed out waiting for the fixture')
}

try {
  const id = await accepted(await submit('field', field))
  const pending = await poll(id)
  assert.equal(pending.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await pending.json(), { status: 'pending' }, 'a second API instance sees the pending ticket')
  assert.equal((await poll(id, other)).status, 404, 'a receipt is scoped to the authenticated owner')
  productsWrite = false
  assert.equal((await submit('field', field)).status, 403, 'submission checks the entity permission')
  assert.equal((await poll(id)).status, 403, 'permission revocation takes effect before reading the ticket')
  productsWrite = true
  statusReadable = false
  const offline = await poll(id)
  assert.equal(offline.status, 503)
  assert.equal((await offline.json() as { error: { code: string } }).error.code, 'PREVIEW_STATUS_UNAVAILABLE')
  statusReadable = true
  gate.resolve()
  assert.deepEqual(await untilFinished(id), { status: 200, body: { status: 'completed', result: { ...field, value: 'نص' } } })
  assert.equal(completedWrites, 2, 'a transient result-storage failure retries the Redis write')
  assert.equal((await poll(id)).status, 200)
  assert.deepEqual(calls, [{ caller: 'admin', requestId: id }], 'polling never executes translation work')
  const failed = await accepted(await submit('preview', { texts: ['متن'] }))
  assert.deepEqual(await untilFinished(failed), { status: 504, body: new AppError('TRANSLATOR_TIMEOUT',
    'مهلت پاسخ مترجم به پایان رسید.', 504, { reason: 'execution_deadline' }).toJSON() })
  writesEnabled = false
  const rejected = await submit('field', field)
  assert.equal(rejected.status, 503)
  assert.equal(calls.length, 1, 'if the receipt cannot be stored the translator is never contacted')
  await first.del(`${prefix}:${owner}:${id}`)
  assert.equal((await poll(id)).status, 404, 'expired requests cannot be replayed by polling')
  const index = prefix + ':finished'
  const keys = Array.from({ length: 33 }, (_, i) => prefix + ':bound:' + i)
  try {
    for (const key of keys) assert(await first.finishTranslationPreview(key, index, 'result'))
    assert.equal(await second.readTranslationPreview(keys[0]!), null, 'old results are evicted at the shared cap')
    assert.equal(await second.readTranslationPreview(keys[1]!), 'result')
  } finally {
    await first.del(...keys)
  }
} finally {
  gate.resolve()
  await first.del(prefix + ':finished', ...receipts.map(id => `${prefix}:${owner}:${id}`))
  await Promise.all([first.close(), second.close()])
}
console.log('Translation preview submission, replica polling, permissions, error mapping and expiry checks passed.')
