import assert from 'node:assert/strict'
import { mock } from 'bun:test'

mock.module('#/lib/api', () => ({ apiBase: () => 'https://example.test/api', ssrFetchSignal: () => undefined }))
mock.module('#/lib/auth-session', () => ({ getAccessToken: () => null, tryRefresh: async () => false }))
mock.module('#/lib/lang-header', () => ({ resolveRequestLang: async () => 'fa', langHeaders: async () => ({ 'x-sinshin-lang': 'fa' }) }))
const { translatePreview, translateContentField, translateArticleBlockField, translateArticleBlocksPreview } =
	await import('../src/server/translation')

const realFetch = globalThis.fetch
const realTimeout = globalThis.setTimeout
let pollingElapsed = 0
let expireHttpRequest = false
globalThis.setTimeout = ((callback: () => void, delay?: number) => {
	if (delay === 3_000) {
		pollingElapsed += delay
		return realTimeout(callback, 0)
	}
	assert.equal(delay, 30_000, 'each HTTP exchange uses the standard short body and headers deadline')
	return realTimeout(callback, expireHttpRequest ? 1 : delay)
}) as typeof setTimeout

const requestId = '76dd8619-6fa1-4226-9ae4-36d16cd6b4b1'
const receipt = () => Response.json({ requestId }, { status: 202 })
const pending = () => Response.json({ status: 'pending' })
const completed = (result: unknown) => Response.json({ status: 'completed', result })
const paths: string[] = []
let respond: (request: Request) => Response | Promise<Response>
globalThis.fetch = (async (input, init) => {
	const request = new Request(input, init)
	const url = new URL(request.url)
	paths.push(`${request.method} ${url.pathname}`)
	if (request.method === 'POST') assert.equal(request.headers.get('prefer'), 'respond-async')
	else assert.equal(url.pathname, `/api/admin/translate/requests/${requestId}`)
	return respond(request)
}) as typeof fetch

try {
	const field = { entityType: 'product' as const, entityId: 'one', fieldId: 'name', fieldPath: ['name'], revision: 2, sourceText: 'sample' }
	const fieldResult = { ...field, value: 'review' }
	const block = { blockType: 'heading' as const, blockId: 'one', fieldPath: ['text'], text: 'sample' }
	const blockResult = { blockType: block.blockType, blockId: block.blockId, fieldPath: block.fieldPath, sourceText: block.text, translation: 'review' }
	const document = { version: 1 as const, blocks: [] }
	for (const [submit, result, expected] of [
		[() => translatePreview(['sample']), { translations: ['review'] }, ['review']],
		[() => translateContentField(field), fieldResult, fieldResult],
		[() => translateArticleBlockField(block), blockResult, blockResult],
		[() => translateArticleBlocksPreview({ blocks: document }), { blocksAr: document }, document],
	] as const) {
		paths.length = 0
		pollingElapsed = 0
		respond = request => request.method === 'POST' ? receipt() : pollingElapsed < 245_000 ? pending() : completed(result)
		assert.deepEqual(await submit(), expected)
		assert.equal(paths.filter(path => path.startsWith('POST ')).length, 1, 'one submission for a 245-second translation')
	}

	const preview = () => translatePreview(['sample'])
	for (const error of [new TypeError('Connection lost'), new DOMException('Request aborted', 'AbortError')]) {
		paths.length = 0
		respond = () => { throw error }
		await assert.rejects(preview, error)
		assert.equal(paths.length, 1, 'ambiguous submission has no automatic replay')
	}
	paths.length = 0
	expireHttpRequest = true
	respond = ({ signal }) => new Promise((_resolve, reject) => {
		signal.addEventListener('abort', () => reject(signal.reason), { once: true })
	})
	await assert.rejects(preview, { name: 'TimeoutError' })
	assert.equal(paths.length, 1, 'an admission timeout is never replayed')
	expireHttpRequest = false

	for (const [status, code] of [[401, 'UNAUTHORIZED'], [409, 'CONFLICT'], [422, 'VALIDATION_ERROR'], [429, 'RATE_LIMITED'], [502, 'TRANSLATOR_AUTH_ERROR'], [503, 'SERVICE_UNAVAILABLE'], [504, 'TRANSLATOR_TIMEOUT']] as const) {
		paths.length = 0
		respond = req => req.method === 'POST' ? receipt() : Response.json({ error: { code, message: 'Original reason' } }, { status })
		await assert.rejects(preview, { message: 'Original reason', code, status })
		assert.equal(paths.length, 2, 'terminal API errors propagate through the status read')
	}
	for (const status of [502, 503, 504]) {
		paths.length = 0
		const gatewayError = () => new Response('Bad gateway', { status })
		respond = gatewayError
		await assert.rejects(preview, { status })
		assert.equal(paths.length, 1, 'a proxy error on submission can still mean the API accepted the work')

		paths.length = 0
		respond = req => {
			if (req.method === 'POST') return receipt()
			return paths.length <= 3 ? gatewayError() : completed({ translations: ['review'] })
		}
		assert.deepEqual(await preview(), ['review'])
		assert.deepEqual(paths.map(path => path.split(' ')[0]), ['POST', 'GET', 'GET', 'GET'])
	}
	for (const code of ['OFFLINE', 'PREVIEW_STATUS_UNAVAILABLE']) {
		paths.length = 0
		respond = req => {
			if (req.method === 'POST') return receipt()
			if (paths.length === 2) return Response.json({ error: { code, message: 'Status read unavailable' } }, { status: 503 })
			if (paths.length === 3) throw new TypeError('Connection lost')
			return completed({ translations: ['review'] })
		}
		assert.deepEqual(await preview(), ['review'])
		assert.deepEqual(paths.map(path => path.split(' ')[0]), ['POST', 'GET', 'GET', 'GET'], code)
	}

	paths.length = 0
	const disconnected = new TypeError('Network disconnected')
	respond = req => {
		if (req.method === 'POST') return receipt()
		throw disconnected
	}
	await assert.rejects(preview, disconnected)
	assert.deepEqual(paths.map(path => path.split(' ')[0]), ['POST', 'GET', 'GET', 'GET'], 'disconnected polling has a bounded retry budget')

	paths.length = 0
	let editing = true
	respond = req => {
		if (req.method === 'POST') return receipt()
		editing = false
		return pending()
	}
	await assert.rejects(() => translatePreview(['sample'], () => editing), { name: 'AbortError' })
	assert.equal(paths.length, 2, 'leaving an editor stops further polls')
	console.log('PASS slow translations, all four asynchronous previews, bounded HTTP requests, status errors and safe polling recovery')
} finally {
	globalThis.fetch = realFetch
	globalThis.setTimeout = realTimeout
}
