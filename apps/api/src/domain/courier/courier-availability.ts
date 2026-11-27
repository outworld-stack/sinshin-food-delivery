import { sql } from 'drizzle-orm'
import type { CourierId } from '#/domain/shared/brand'
import { couriers, type orders } from '#/infra/db/schema'

/** Check the current status in the same statement that writes the order. */
export function activeCourierExists(courierId: CourierId | typeof orders.courierId) {
  return sql`exists (
    select 1 from ${couriers}
    where ${couriers.id} = ${courierId} and ${couriers.isActive}
  )`
}
