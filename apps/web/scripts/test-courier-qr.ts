import assert from 'node:assert/strict'
import { mock } from 'bun:test'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { courierScanUrl } from '../src/utils/invoicePrint'
import { getAccessToken, setAccessToken } from '../src/lib/auth-session'
import { useAuthStore } from '../src/stores/authStore'
import { clearCourierToken, getCourierToken, setCourierToken } from '../src/utils/courierSession'

const orderId = 'ord-012a3z89'
const phone = '09121111111'
const assigned = '1a45aff4-15e5-4ff4-96bd-169024311cfd'
const token = 'verified-courier-token'
const search: { orderId?: string; courier?: string } = {}
const navigations: unknown[] = []
const storage = new Map<string, string>()
Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: new URL('https://example.test') } })
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
} })

// Drive the real route handlers, keeping React state across phone and OTP form renders.
const react = { ...await import('react') }
let cells: any[] = []
let cursor = 0
let effects: Array<() => void> = []
function state(initial: any) {
  const slot = cursor++
  if (!(slot in cells)) cells[slot] = typeof initial === 'function' ? initial() : initial
  return [cells[slot], (next: any) => { cells[slot] = typeof next === 'function' ? next(cells[slot]) : next }]
}
mock.module('react', () => ({
  ...react, useState: state,
  useRef: (initial: unknown) => state(() => ({ current: initial }))[0],
  useMemo: (fn: () => unknown) => fn(),
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void) => { effects.push(fn) },
}))
const router = { ...await import('@tanstack/react-router') }
mock.module('@tanstack/react-router', () => ({
  ...router,
  createFileRoute: () => (options: object) => ({ ...options, useParams: () => ({ orderId }), useSearch: () => search }),
  redirect: (options: unknown) => options,
  Link: () => null,
  useNavigate: () => (options: unknown) => { navigations.push(options) },
}))
mock.module('#/stores/toastStore', () => ({ useToastStore: () => () => {} }))

const requests: Array<{ path: string; body: Record<string, unknown> }> = []
let secure = true
let beforeScanResponse = () => {}
const activeTokens = new Set([token, 'other-active-courier'])
const originalFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init)
  const path = new URL(request.url).pathname.replace(/^\/api/, '')
  assert.equal(request.method, 'POST')
  assert.equal(request.headers.get('content-type'), 'application/json')
  assert.equal(request.headers.get('authorization'), null)
  const body = await request.json() as Record<string, unknown>
  requests.push({ path, body })
  if (path === '/courier/session') return Response.json({ active: activeTokens.has(String(body.courierToken)) })
  if (path === '/courier/otp/request') return Response.json({ cooldownSeconds: 0 })
  if (path === '/courier/otp/verify') return Response.json({ token, courierId: assigned })
  assert.equal(path, '/courier/scan/' + orderId)
  beforeScanResponse()
  return Response.json({
    success: !secure || (body.courierToken === token && activeTokens.has(token)), trackingEnabled: !secure,
    route: { origin: { lat: 37, lng: 49 }, destination: { lat: 37.5, lng: 49.5 }, address: 'Customer destination',
      polyline: null, distanceMeters: null, durationSeconds: null },
  })
}) as typeof fetch
const { Route: scanRoute } = await import('../src/routes/courier/scan/$orderId')
const { Route: loginRoute } = await import('../src/routes/courier/login')
type Page = { component: () => ReactElement }
type Entry = { params: { orderId: string }; search: { courier?: string } }
const scan = scanRoute as unknown as Page & {
  beforeLoad: (entry: Entry) => Promise<void>
  ssr: (context: { search: { status: 'success'; value: Entry['search'] } }) => boolean
}
const login = loginRoute as unknown as Page & { validateSearch: { parse(input: unknown): typeof search } }
function render(page: Page) {
  cursor = 0
  effects = []
  const tree = page.component()
  for (const effect of effects) effect()
  return tree
}
type Element = { type: unknown; props: Record<string, any> }
function nodes(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!value || typeof value !== 'object' || !('props' in value)) return []
  const element = value as Element
  return [element, ...nodes(element.props.children)]
}
function control(page: Page, type: string) {
  const node = nodes(render(page)).find((item) => item.type === type)
  assert(node, 'Expected form control: ' + type)
  return node.props
}
const flush = () => new Promise<void>((resolve) => setImmediate(resolve))
const secureUrl = new URL(courierScanUrl({ orderId, courierId: assigned, courierSecurityEnabled: true }))
const secureEntry = { params: { orderId: secureUrl.pathname.split('/').at(-1)! }, search: Object.fromEntries(secureUrl.searchParams) }
const loginDestination = { to: '/courier/login', search: { orderId, courier: assigned }, replace: true }
const expectLogin = async () => assert.rejects(scan.beforeLoad(secureEntry), (redirect) => {
  assert.deepEqual(redirect, loginDestination)
  return true
})

assert.equal(scan.ssr({ search: { status: 'success', value: secureEntry.search } }), false, 'secure QR checks browser-local credentials before rendering')
assert.equal(scan.ssr({ search: { status: 'success', value: {} } }), true, 'unsecured QR retains its initial server-rendered page')
useAuthStore.getState().login(true, 'admin2', 'staff-user-id')
setAccessToken('staff-access-token')
const adminState = useAuthStore.getState()
await expectLogin()
assert.equal(requests.length, 0, 'a missing courier token redirects before scanning or validating the admin session')
setCourierToken('revoked-or-expired')
await expectLogin()
assert.equal(getCourierToken(), null)
assert.deepEqual(requests.pop(), { path: '/courier/session', body: { courierToken: 'revoked-or-expired' } })

Object.assign(search, login.validateSearch.parse(loginDestination.search))
control(login, 'input').onChange({ target: { value: phone } })
await control(login, 'button').onClick()
control(login, 'input').onChange({ target: { value: '123456' } })
await control(login, 'button').onClick()
assert.deepEqual(requests.splice(0), [
  { path: '/courier/otp/request', body: { phone } },
  { path: '/courier/otp/verify', body: { phone, code: '123456' } },
])
assert.deepEqual(navigations, [{ to: '/courier/scan/$orderId', params: { orderId }, search: { courier: assigned }, replace: true }])
await scan.beforeLoad(secureEntry)
cells = []
render(scan)
await flush()
assert.deepEqual(requests.splice(0), [
  { path: '/courier/session', body: { courierToken: token } },
  { path: '/courier/scan/' + orderId, body: { courierToken: token } },
], 'return from OTP automatically scans the original order with the verified courier token')
cells = []
render(scan)
await flush()
assert.equal(requests.length, 0, 'reopening the page cannot replay the automatic scan')
assert.equal(getAccessToken(), 'staff-access-token')
assert.equal(useAuthStore.getState(), adminState, 'courier login preserves the Admin Level 2 session')

setCourierToken('other-active-courier')
await scan.beforeLoad(secureEntry)
cells = []
navigations.length = 0
requests.length = 0
await control(scan, 'button').onClick()
assert.deepEqual(requests.map(({ path }) => path), ['/courier/scan/' + orderId, '/courier/session'])
assert.equal(navigations.length, 0, 'a valid wrong-courier session is denied without an OTP redirect loop')
const rejectedScan = nodes(render(scan))
assert(rejectedScan.some(node => node.props.children === 'اسکن ناموفق بود'), 'a mismatched token leaves the scanner in the failure state')
assert(rejectedScan.some(node => node.props.to === '/courier/login'), 'a rejected scan offers account switching')

setCourierToken(token)
await scan.beforeLoad(secureEntry)
activeTokens.delete(token)
cells = []
requests.length = 0
await control(scan, 'button').onClick()
assert.deepEqual(requests.map(({ path }) => path), ['/courier/scan/' + orderId, '/courier/session'])
assert.deepEqual(navigations.splice(0), [loginDestination], 'a session revoked after opening the secure QR returns to OTP for the same order')
assert.equal(getCourierToken(), null)

cells = []
requests.length = 0
await control(scan, 'button').onClick()
assert.deepEqual(requests, [{ path: '/courier/scan/' + orderId, body: {} }])
assert.deepEqual(navigations.splice(0), [loginDestination], 'a locally expired session needs no token validation request')

setCourierToken(token)
beforeScanResponse = () => setCourierToken('other-active-courier')
cells = []
await control(scan, 'button').onClick()
assert.equal(navigations.length, 0)
assert.equal(getCourierToken(), 'other-active-courier', 'a late denied scan cannot remove a replacement session')
beforeScanResponse = () => {}
activeTokens.add(token)

requests.length = 0
secure = false
clearCourierToken()
delete search.courier
let gpsReads = 0
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  get geolocation() { gpsReads++; throw new DOMException('Location blocked', 'SecurityError') },
} })
const openUrl = new URL(courierScanUrl({ orderId, courierId: assigned, courierSecurityEnabled: false }))
await scan.beforeLoad({ params: { orderId }, search: Object.fromEntries(openUrl.searchParams) })
cells = []
render(scan)
await flush()
assert.equal(requests.length, 0, 'unsecured QR opens without an OTP check or dispatch')
await control(scan, 'button').onClick()
const anonymousResult = render(scan)
assert.deepEqual(requests, [{ path: '/courier/scan/' + orderId, body: {} }])
assert.equal(gpsReads, 0, 'anonymous dispatch with tracking enabled never opens GPS or posts a location')
beforeScanResponse = () => setCourierToken(token)
cells = []
await control(scan, 'button').onClick()
assert.deepEqual(requests.at(-1), { path: '/courier/scan/' + orderId, body: {} })
assert.equal(gpsReads, 0, 'a newly available session cannot start tracking for an in-flight anonymous scan')
beforeScanResponse = () => {}
cells = []
await control(scan, 'button').onClick()
const blockedGpsResult = render(scan)
assert.equal(gpsReads, 1)
assert.equal(getAccessToken(), 'staff-access-token')
assert.equal(useAuthStore.getState(), adminState)
globalThis.fetch = originalFetch

// Render the successful page, including its map and directions, in the actual courier context (no site provider).
mock.module('react', () => react)
const html = renderToStaticMarkup(anonymousResult)
assert(html.includes('اسکن سفارش ثبت شد'))
assert(html.includes('aria-label="Customer destination"'))
assert(html.includes('مسیریابی از موقعیت من'))
assert(html.includes('برای ارسال موقعیت، وارد حساب پیک تخصیص‌یافته شوید'))
assert(renderToStaticMarkup(blockedGpsResult).includes('اسکن سفارش ثبت شد'), 'GPS setup failures keep a successful scan visible')
console.log('Courier QR passed: printed links, session redirects, OTP return, independent admin login, public request serialization, destination rendering and optional GPS.')
