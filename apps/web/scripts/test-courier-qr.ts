import assert from 'node:assert/strict'
import { mock } from 'bun:test'
import type { ReactElement } from 'react'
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
mock.module('@tanstack/react-router', () => ({
  createFileRoute: () => (options: object) => ({ ...options, useParams: () => ({ orderId }), useSearch: () => search }),
  redirect: (options: unknown) => options,
  Link: () => null,
  useNavigate: () => (options: unknown) => { navigations.push(options) },
}))
mock.module('#/stores/toastStore', () => ({ useToastStore: () => () => {} }))
mock.module('#/components/site/articles/ArticleLocationMap', () => ({ ArticleLocationMap: () => null }))
mock.module('#/components/site/articles/ArticleRouteButton', () => ({ ArticleRouteButton: () => null }))

const requests: Array<{ path: string; body: Record<string, unknown> }> = []
let secure = true
mock.module('#/lib/api-fetch', () => ({
  postJson: async (path: string, body: Record<string, unknown>) => {
    requests.push({ path, body })
    if (path === '/courier/session') return { active: [token, 'other-active-courier'].includes(String(body.courierToken)) }
    if (path === '/courier/otp/request') return { cooldownSeconds: 0 }
    if (path === '/courier/otp/verify') return { token, courierId: assigned }
    assert.equal(path, '/courier/scan/' + orderId)
    return { success: !secure || body.courierToken === token }
  },
}))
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
await control(scan, 'button').onClick()
assert.deepEqual(requests.at(-1), { path: '/courier/scan/' + orderId, body: { courierToken: 'other-active-courier' } })
const rejectedScan = nodes(render(scan))
assert(rejectedScan.some(node => node.props.children === 'اسکن ناموفق بود'), 'a mismatched token leaves the scanner in the failure state')
assert(rejectedScan.some(node => node.props.to === '/courier/login'), 'a rejected scan offers account switching')

requests.length = 0
secure = false
clearCourierToken()
delete search.courier
const openUrl = new URL(courierScanUrl({ orderId, courierId: assigned, courierSecurityEnabled: false }))
await scan.beforeLoad({ params: { orderId }, search: Object.fromEntries(openUrl.searchParams) })
cells = []
render(scan)
await flush()
assert.equal(requests.length, 0, 'unsecured QR opens without an OTP check or dispatch')
await control(scan, 'button').onClick()
assert.deepEqual(requests, [{ path: '/courier/scan/' + orderId, body: { courierToken: undefined } }])
assert.equal(getAccessToken(), 'staff-access-token')
assert.equal(useAuthStore.getState(), adminState)
console.log('Courier QR passed: printed links, missing/revoked session redirects, OTP order return and single scan, independent admin session, mismatched courier and manual anonymous scan.')
