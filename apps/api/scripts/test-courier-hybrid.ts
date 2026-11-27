/** Same-phone identities, real courier OTP and staff sessions in a local scratch database. */
import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { SQL } from 'bun'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/bun-sql/migrator'
import { Elysia } from 'elysia'
import { Admin2Service } from '../src/domain/admin2/admin2.service'
import { SessionService } from '../src/domain/auth/session.service'
import { TokenService } from '../src/domain/auth/token.service'
import { CourierService } from '../src/domain/courier/courier.service'
import { LiveService } from '../src/domain/live/live.service'
import { AppError } from '../src/domain/shared/errors'
import { liveRoutes } from '../src/http/routes/live.routes'
import { AppConfig } from '../src/infra/config/env'
import { Database } from '../src/infra/db/client'
import { couriers, devices, deviceIdentities, orders, users, type UserRow } from '../src/infra/db/schema'
import { RedisService } from '../src/infra/redis/redis'

const pgUrl = new URL(process.env.DATABASE_URL ?? 'postgres://sinshin:sinshin_local@127.0.0.1:5432/sinshin')
const redisUrl = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379')
for (const url of [pgUrl, redisUrl]) {
  assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'This test requires local PostgreSQL and Redis')
}
const scratch = `sinshin_courier_hybrid_${process.pid}_${crypto.randomUUID().slice(0, 8)}`
pgUrl.pathname = '/postgres'
const pg = new SQL(pgUrl.toString(), { max: 1 })
pgUrl.pathname = `/${scratch}`
const redis = new RedisService(redisUrl.toString())
const phone = `099${String(randomInt(100_000_000)).padStart(8, '0')}`
const redisKeys: string[] = []
let database: Database | undefined

try {
  await pg.unsafe(`create database "${scratch}"`)
  database = new Database(pgUrl.toString())
  const db = database.db
  await migrate(db, { migrationsFolder: import.meta.dir + '/../drizzle' })
  const config = new AppConfig({ NODE_ENV: 'development', DATABASE_URL: pgUrl.toString(), GATEWAY_MODE: 'direct',
    JWT_SECRET: 'hybrid-courier-session-test-'.repeat(2), SITE_URL: 'https://sinshin.example' })
  const hub = { publish: () => {} } as never
  const admin2 = new Admin2Service({ db, config, settings: {} as never, hub })
  const sessions = new SessionService({ db, config, tokens: new TokenService(config) })
  let smsCode = ''
  const courier = new CourierService({ db, config, redis, sms: { sendCourierOtp: async (to: string, code: string) => {
    assert.equal(to, phone)
    smsCode = code
    return true
  } } as never })
  const live = new LiveService({ db, config, hub, admin2 })
  const app = new Elysia().onError(({ error, set }) => {
    if (error instanceof AppError) { set.status = error.status; return error.toJSON() }
  }).use(liveRoutes({ live, sessions, admin2, orders: {} as never }))
  const request = (accessToken: string, path: string, body?: unknown) => app.handle(
    new Request(`http://localhost/live${path}`, { method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body) }),
  )
  const loginStaff = async (user: UserRow) => {
    const hash = crypto.randomUUID()
    const [device] = await db.insert(devices).values({ fingerprintHash: hash, canvasHash: hash,
      webglHash: hash, audioHash: hash, fontsHash: hash }).returning()
    await db.insert(deviceIdentities).values({ deviceId: device!.id, phone: user.phone })
    return (await sessions.createSession(user, device!.id)).accessToken
  }
  assert((await admin2.add({ phone, firstName: 'Hybrid', lastName: 'Staff', scopeHall: false, scopeTakeaway: true })).success)
  const staff = await db.query.users.findFirst({ where: eq(users.phone, phone) })
  assert(staff)
  const staffToken = await loginStaff(staff)
  const [main] = await db.insert(users).values({ role: 'admin', phone: '09150001000' }).returning()
  const mainToken = await loginStaff(main!)

  assert((await courier.addCourier({ phone, name: 'Hybrid Courier' })).success)
  const driver = await db.query.couriers.findFirst({ where: eq(couriers.phone, phone) })
  assert(driver)
  assert.notEqual(driver.id, staff.id)
  await courier.requestOtp(phone)
  redisKeys.push(...['otp', 'cd', 'att', 'h'].map(part => `courier:${part}:${phone}`))
  const issued = await courier.verifyOtp(phone, smsCode)
  redisKeys.push(`courier:tok:${issued.token}`)
  assert.equal(issued.courierId, driver.id)

  const checkRoles = async (staffActive: boolean, courierActive: boolean) => {
    assert.equal((await admin2.profile(staff.id))?.isActive, staffActive)
    assert.equal((await db.query.couriers.findFirst({ where: eq(couriers.id, driver.id) }))?.isActive, courierActive)
    assert.equal((await sessions.authenticate(staffToken)).user.role, 'admin2')
    assert.equal((await request(staffToken, '/session')).status, staffActive ? 200 : 403)
    for (const token of staffActive ? [mainToken, staffToken] : [mainToken]) {
      const options = await request(token, '/couriers')
      assert.equal(options.status, 200)
      assert.deepEqual((await options.json() as { id: string }[]).map(row => row.id), courierActive ? [driver.id] : [])
    }
  }
  await checkRoles(true, true)
  const addOrder = async (displayId: string, values: Partial<typeof orders.$inferInsert> = {}) => {
    const [order] = await db.insert(orders).values({ displayId, userId: staff.id, deliveryType: 'DELIVERY',
      status: 'PAID', totalAmount: 1000, breakdown: {} as never, ...values }).returning()
    return order!
  }
  const assigned = await addOrder('ord-hybrid01', { status: 'CONFIRMED', courierId: driver.id,
    confirmedBy: staff.id, courierSecurityEnabled: true })
  const pending = await addOrder('ord-hybrid02')
  const unassigned = await addOrder('ord-hybrid03', { status: 'CONFIRMED', confirmedBy: staff.id })
  const staffProfile = await admin2.profile(staff.id)
  await courier.setActive(driver.id, false)
  await checkRoles(true, false)
  assert.deepEqual(await admin2.profile(staff.id), staffProfile)
  assert.deepEqual(await db.query.orders.findFirst({ where: eq(orders.id, assigned.id) }), assigned)
  assert.equal((await courier.scanArrival(assigned.displayId, issued.token)).success, false)

  const submit = async (token: string, displayId: string, action: 'confirm' | 'reassign') => {
    const res = await request(token, `/orders/${displayId}/${action}`, { courierId: driver.id })
    assert.equal(res.status, 200)
    return (await res.json() as { success: boolean }).success
  }
  for (const token of [mainToken, staffToken]) {
    assert.equal(await submit(token, pending.displayId, 'confirm'), false)
    assert.equal(await submit(token, unassigned.displayId, 'reassign'), false)
  }
  assert.deepEqual(await db.query.orders.findFirst({ where: eq(orders.id, pending.id) }), pending)
  assert.deepEqual(await db.query.orders.findFirst({ where: eq(orders.id, unassigned.id) }), unassigned)

  await admin2.toggleActive(staff.id)
  await checkRoles(false, false)
  await courier.setActive(driver.id, true)
  await checkRoles(false, true)
  assert.equal((await courier.scanArrival(assigned.displayId, issued.token)).success, true)
  await courier.setActive(driver.id, false)
  await checkRoles(false, false)
  await admin2.toggleActive(staff.id)
  await checkRoles(true, false)
  await courier.setActive(driver.id, true)
  await checkRoles(true, true)
  await admin2.toggleActive(staff.id)
  await checkRoles(false, true)
  assert.deepEqual(await db.query.couriers.findFirst({ where: eq(couriers.id, driver.id) }), driver)
  await admin2.toggleActive(staff.id)
  await checkRoles(true, true)
  assert.equal(await submit(staffToken, pending.displayId, 'confirm'), true)
  assert.equal(await submit(mainToken, unassigned.displayId, 'reassign'), true)
  console.log('PASS same-phone OTP and staff session, independent activation matrix, assignment endpoints and secure dispatch')
} finally {
  if (redisKeys.length) await redis.del(...redisKeys)
  await redis.close()
  await database?.close()
  await pg.unsafe(`drop database if exists "${scratch}" with (force)`)
  await pg.close()
}
