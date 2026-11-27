import assert from 'node:assert/strict'
import { mock } from 'bun:test'
import type { MutationObserverOptions, QueryKey } from '@tanstack/react-query'
import { qk } from '../src/utils/queryKeys'
import { invalidateCourierQueries } from '../src/utils/courierCache'

const react = { ...await import('react') }
const query = { ...await import('@tanstack/react-query') }
const client = new query.QueryClient({ defaultOptions: { queries: { retry: false } } })
const noop = () => {}
mock.module('react', () => ({
	...react, memo: (fn: unknown) => fn, useCallback: (fn: unknown) => fn, useEffect: noop,
	useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, noop],
}))
mock.module('@tanstack/react-query', () => ({
	...query, useQueryClient: () => client,
	useMutation: (opts: MutationObserverOptions) => {
		const observer = new query.MutationObserver(client, opts)
		return { mutate: observer.mutate.bind(observer), isPending: false }
	},
	useQuery: (opts: { queryKey: QueryKey; refetchOnMount: unknown }) => {
		assert.deepEqual(opts.queryKey, qk.couriersAssignment)
		assert.equal(opts.refetchOnMount, 'always', 'a newly opened modal checks remote availability')
		const state = client.getQueryState(opts.queryKey)
		return { data: state?.data, isSuccess: state?.status === 'success', fetchStatus: state?.fetchStatus }
	},
}))
const router = { ...await import('@tanstack/react-router') }
mock.module('@tanstack/react-router', () => ({ ...router, createFileRoute: () => (config: unknown) => config, Link: noop }))
mock.module('#/stores/toastStore', () => ({ useToastStore: () => noop }))
let isMainAdmin = false
mock.module('#/hooks/admin/usePermissions', () => ({
	usePermissions: () => ({ isMainAdmin, permissions: { couriersRead: true, couriersWrite: true } }),
}))

const filters = { page: 1, limit: 10, search: '', dateFrom: '', dateTo: '' }
const listKey = qk.adminCouriers(filters)
mock.module('#/hooks/admin/useCouriersPage', () => ({
	adminCouriersSearchSchema: {}, useCouriersPage: () => ({
		data: client.getQueryData(listKey), state: filters, stats: { totalDeliveries: 0, totalAmount: 0 },
	}),
}))

const courier = { id: 'courier-1', name: 'علی', phone: '09120000001', isActive: true, trips: [], createdAt: new Date() }
const option = { id: courier.id, name: courier.name, phone: courier.phone }
const submitted: unknown[] = []
const apiFetch = { ...await import('../src/lib/api-fetch') }
mock.module('#/lib/api-fetch', () => ({
	...apiFetch,
	authJson: async (path: string, method: string, body?: unknown) => {
		if (method === 'GET' && path.startsWith('/admin/couriers?')) return { couriers: [{ ...courier }], total: 1 }
		if (method === 'GET' && path === '/live/couriers') return courier.isActive ? [option] : []
		if (method === 'PATCH' && path === '/admin/couriers/courier-1/activation') {
			assert.equal(isMainAdmin, true)
			assert.deepEqual(body, { isActive: !courier.isActive })
			courier.isActive = !courier.isActive
			return { success: true, isActive: courier.isActive }
		}
		submitted.push(body)
		return { success: true }
	},
}))

const { adminCouriersOptions, courierFilterOptions, couriersAssignmentOptions } = await import('../src/utils/queryOptions')
const { Route } = await import('../src/routes/admin/couriers/index')
const { CourierCard } = await import('../src/components/admin/couriers/CourierCard')
const { Toggle } = await import('../src/components/shared/Toggle')
const { ConfirmOrderModal } = await import('../src/components/admin/admin2/ConfirmOrderModal')
type Element = { type: any; props: Record<string, any> }
function nodes(value: unknown): Element[] {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!react.isValidElement<{ children?: unknown }>(value)) return []
	return [value, ...nodes(value.props.children)]
}
function card() {
	const page = (Route as unknown as { component: () => unknown }).component()
	const row = nodes(page).find(node => node.type === CourierCard)
	assert(row, 'courier remains visible in management including when deactivated')
	return nodes(row.type(row.props))
}
function toggle() {
	return card().find(node => node.type === Toggle)
}
function modal(isReassign: boolean, courierId: string | null = courier.id) {
	return nodes(ConfirmOrderModal({ courierId, orderId: 'ord-12345678',
		deliveryType: 'DELIVERY', isReassign, onDone: noop, onCancel: noop }))
}
function assertAssignment(available: boolean) {
	for (const reassign of [false, true]) {
		const tree = modal(reassign)
		assert.equal(tree.some(node => node.type === 'option' && node.props.value === courier.id), available)
		assert.equal(tree.find(node => node.type === 'select')?.props.value, available ? courier.id : '')
		const submit = tree.filter(node => node.type === 'button').at(-1)!
		assert.equal(submit.props.disabled, !available)
		if (!available) submit.props.onClick()
	}
	assert.deepEqual(submitted, [], 'an inactive selection cannot be submitted by either action')
	assert.deepEqual(client.getQueryData(qk.courierOptions), available ? [{ id: courier.id, name: courier.name }] : [])
}

const list = new query.QueryObserver(client, adminCouriersOptions(filters))
const assignments = new query.QueryObserver(client, couriersAssignmentOptions)
const orderFilter = new query.QueryObserver(client, courierFilterOptions)
const unsubscribes = [list.subscribe(noop), assignments.subscribe(noop), orderFilter.subscribe(noop)]
try {
	await Promise.all([list.refetch(), assignments.refetch(), orderFilter.refetch()])
	assert.equal(toggle(), undefined, 'Admin Level 2 sees no activation switch even with couriersWrite')
	assertAssignment(true)
	isMainAdmin = true
	assert.equal(toggle()?.props.isOn, true)
	const oldPageKey = qk.adminCouriers({ ...filters, page: 2 })
	client.setQueryData(oldPageKey, { couriers: [], total: 1 })

	await toggle()!.props.onToggle()
	assert.equal(toggle()?.props.isOn, false)
	assert(card().some(node => node.props.children === 'پیک غیرفعال'))
	assertAssignment(false)
	assert.equal(client.getQueryState(oldPageKey)?.isInvalidated, true, 'inactive management pages are stale')

	await toggle()!.props.onToggle()
	assert.equal(toggle()?.props.isOn, true)
	assertAssignment(true)

	const cachedOptions = client.getQueryCache().find({ queryKey: qk.couriersAssignment })!
	for (const state of [
		{ fetchStatus: 'paused', status: 'success' },
		{ fetchStatus: 'idle', status: 'error' },
	] as const) {
		cachedOptions.setState(state)
		assert(!modal(false).some(node => node.type === 'option' && node.props.value === courier.id),
			'paused and failed refreshes hide unverified cached couriers')
		const unassigned = modal(false, null)
		assert.equal(unassigned.find(node => node.type === 'select')?.props.value, '__misc__')
		assert.equal(unassigned.filter(node => node.type === 'button').at(-1)?.props.disabled, false)
	}

	// Another panel opens its first selector just before this courier is deactivated.
	const otherPanel = new query.QueryClient()
	let finishOldRead!: (options: typeof option[]) => void
	const firstRead = new Promise<typeof option[]>(resolve => { finishOldRead = resolve })
	let reads = 0
	const slowQuery = new query.QueryObserver(otherPanel, {
		queryKey: qk.couriersAssignment,
		queryFn: () => ++reads === 1 ? firstRead : Promise.resolve([]),
	})
	const stop = slowQuery.subscribe(noop)
	try {
		assert.equal(reads, 1)
		const refresh = invalidateCourierQueries(otherPanel)
		finishOldRead([option])
		await refresh
		assert.deepEqual(otherPanel.getQueryData(qk.couriersAssignment), [],
			'an old first response racing the status change cannot restore a deactivated option')
	} finally {
		stop()
		otherPanel.clear()
	}
	console.log('PASS main-admin courier activation control, cache refresh, active assignment options and stale selections')
} finally {
	for (const unsubscribe of unsubscribes) unsubscribe()
	client.clear()
}
