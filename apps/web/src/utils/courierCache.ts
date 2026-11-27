import type { QueryClient } from '@tanstack/react-query'
import { qk } from './queryKeys'

export function invalidateCourierQueries(client: QueryClient) {
	const keys = [qk.adminCouriersAll, qk.couriersAssignment, qk.courierOptions]
	return Promise.all(keys.map(async queryKey => {
		// Invalidation alone reuses an in-flight initial read that may predate the change.
		await client.cancelQueries({ queryKey })
		await client.invalidateQueries({ queryKey })
	}))
}
