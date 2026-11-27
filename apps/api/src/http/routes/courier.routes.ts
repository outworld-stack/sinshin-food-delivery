// src/http/routes/courier.routes.ts
import { Elysia, t } from 'elysia'

import type { SessionService } from '#/domain/auth/session.service'
import type { Admin2Service } from '#/domain/admin2/admin2.service'
import type { CourierService } from '#/domain/courier/courier.service'
import type { RedisService } from '#/infra/redis/redis'
import type { SseHub } from '#/infra/realtime/sse-hub'
import { requireAdmin } from '#/http/hooks/require-auth'
import { requireAdmin2Permission } from '#/http/hooks/require-admin2'
import { ipRateLimit } from '#/http/hooks/ip-rate-limit'
import { UUID_PATTERN } from '#/domain/shared/ids'
import { DISPLAY_PATTERN } from '#/domain/shared/ids'


export interface CourierRoutesDeps {
  sessions: SessionService
  admin2: Admin2Service
  couriers: CourierService
  hub: SseHub
  redis: RedisService // ← phase-1: محدودیت نرخ روت‌های عمومی پیک
}

export const courierRoutes = (deps: CourierRoutesDeps) => {
  // ══ سمت پیک — عمومی؛ توکن/OTP خودش گارد است — ولی حالا با سقف IP ══
  // phase-1: قبلاً این روت‌ها بدون هیچ محدودیت نرخی بودند
  const publicCourier = new Elysia({ prefix: '/courier', tags: ['Courier'] })

    .post(
      '/otp/request',
      ({ body }) => deps.couriers.requestOtp(body.phone),
      {
        body: t.Object({ phone: t.String({ pattern: '^09[0-9]{9}$' }) }),
        beforeHandle: ipRateLimit({
          redis: deps.redis,
          scope: 'courier-otp-request',
          limit: 10,
          windowSeconds: 60,
        }),
        detail: {
          summary: 'Courier OTP (for QR-auth orders)',
          description:
            'Only registered courier phones. IP: 10/min. Per-phone: 60s cooldown, 5/hour. Code TTL 2min, max 5 verify attempts. Token TTL 3h (stage-84).',
        },
      },
    )

    .post(
      '/otp/verify',
      ({ body }) => deps.couriers.verifyOtp(body.phone, body.code),
      {
        body: t.Object({
          phone: t.String({ pattern: '^09[0-9]{9}$' }),
          // رارد H3 — otp-core.ts کد را با randomOtpCode(6) تولید می‌کند؛
          // قید ۴رقمی یعنی هر verify همیشه 422 → فلوی امنیتی مرده بود.
          code: t.String({ pattern: '^[0-9]{6}$' }),
        }),
        beforeHandle: ipRateLimit({
          redis: deps.redis,
          scope: 'courier-otp-verify',
          limit: 30,
          windowSeconds: 60,
        }),
        detail: { summary: 'Verify courier OTP → 3-hour courier token (stage-84)' },
      },
    )

    .post(
      '/session',
      async ({ body }) => ({ active: Boolean(await deps.couriers.courierIdFromToken(body.courierToken)) }),
      {
        body: t.Object({ courierToken: t.String({ minLength: 1, maxLength: 64 }) }),
        beforeHandle: ipRateLimit({
          redis: deps.redis, scope: 'courier-session', limit: 60, windowSeconds: 60,
        }),
        detail: { summary: 'Check the courier session without disclosing order information' },
      },
    )

    .post(
      '/scan/:displayId',
      ({ params, body }) =>
        deps.couriers.scanArrival(params.displayId, body?.courierToken ?? null),
      {
        params: t.Object({ displayId: t.String({ pattern: DISPLAY_PATTERN }) }),
        body: t.Optional(
          t.Object({ courierToken: t.Optional(t.Nullable(t.String({ maxLength: 64 }))) }),
        ),
        beforeHandle: ipRateLimit({
          redis: deps.redis,
          scope: 'courier-scan',
          limit: 60,
          windowSeconds: 60,
        }),
        detail: {
          summary: 'Scan QR — arrival → ON_THE_WAY',
          description:
            'Default: no auth (open scan). securityEnabled orders require a courierToken matching the assigned courier.',
        },
      },
    )

    .post(
      '/orders/:displayId/location',
      ({ headers, params, body }) =>
        deps.couriers.updateLocation(
          (headers['x-courier-token'] as string | undefined) ?? body.courierToken ?? '',
          params.displayId,
          body.lat,
          body.lng,
        ),
      {
        params: t.Object({ displayId: t.String({ pattern: DISPLAY_PATTERN }) }),
        body: t.Object({
          courierToken: t.Optional(t.String({ maxLength: 64 })),
          lat: t.Number({ minimum: -90, maximum: 90 }),
          lng: t.Number({ minimum: -180, maximum: 180 }),
        }),
        beforeHandle: ipRateLimit({
          redis: deps.redis,
          scope: 'courier-loc',
          limit: 60,
          windowSeconds: 60,
        }),
        detail: {
          summary: 'Stream courier location (server-throttled 3s)',
          description:
            'Requires courier token. Only ON_THE_WAY orders with trackingEnabled (snapshotted at checkout).',
        },
      },
    )

  // ══ سمت پنل — phase-1: مجوز واقعی به‌جای «فقط نقش» ══
  // (قبلاً هر admin2 می‌توانست پیک اضافه کند — couriersWrite چک نمی‌شد)
  // نکته: خواندن و نوشتن در دو نمونه‌ی جدا هستند چون .use وسط زنجیره به روت‌های
  // «بعدی» نشت می‌کند (همان درسی که تو ip-rate-limit نوشتی) — این‌طوری هر
  // گروه فقط مجوز خودش را می‌گیرد.
  const adminCourierRead = new Elysia({ prefix: '/admin/couriers', tags: ['Admin / Couriers'] })
    .use(requireAdmin2Permission({ sessions: deps.sessions, admin2: deps.admin2 }, 'couriersRead'))
    .get(
      '/',
      // round-11 (اسکن H-3): روت قبلی آرایهٔ خام برمی‌گرداند و فیلترها را
      // نادیده می‌گرفت — صفحهٔ پنل { couriers: [...با trips], total } با
      // صفحه‌بندی/جستجو/بازهٔ تحویل می‌خواهد.
      ({ query, user }) =>
        deps.couriers.listCouriersPage({
          page: query.page ?? 1,
          limit: query.limit ?? 10,
          search: query.search,
          dateFrom: query.dateFrom,
          dateTo: query.dateTo,
          admin2Id: user.role === 'admin2' ? user.id : undefined,
        }),
      {
        query: t.Object({
          page: t.Optional(t.Numeric({ minimum: 1, maximum: 100000 })),
          limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
          search: t.Optional(t.String({ maxLength: 60 })),
          dateFrom: t.Optional(t.String({ maxLength: 40 })),
          dateTo: t.Optional(t.String({ maxLength: 40 })),
        }),
        detail: { summary: 'List couriers with trips/deliveries + filters (couriersRead)' },
      },
    )
    .get(
      '/:id',
      ({ params, user }) =>
        deps.couriers.courierDetail(params.id, user.role === 'admin2' ? user.id : undefined),
      {
        params: t.Object({ id: t.String({ pattern: UUID_PATTERN }) }),
        detail: {
          summary: 'Courier detail — trips + deliveries (couriersRead)',
          description:
            'Main admin sees everything. Level-2 admin sees only deliveries of orders they confirmed.',
        },
      },
    )

  const adminCourierWrite = new Elysia({ prefix: '/admin/couriers', tags: ['Admin / Couriers'] })
    .use(requireAdmin2Permission({ sessions: deps.sessions, admin2: deps.admin2 }, 'couriersWrite'))
    .post(
      '/',
      ({ body }) => deps.couriers.addCourier(body),
      {
        body: t.Object({
          name: t.String({ minLength: 1, maxLength: 120 }),
          phone: t.String({ pattern: '^09[0-9]{9}$' }),
        }),
        detail: { summary: 'Add courier (couriersWrite) — phone becomes the OTP identity' },
      },
    )

  const adminCourierActivation = new Elysia({ prefix: '/admin/couriers', tags: ['Admin / Couriers'] })
    .use(requireAdmin(deps.sessions))
    .patch(
      '/:id/activation',
      async ({ params, body }) => {
        const result = await deps.couriers.setActive(params.id, body.isActive)
        deps.hub.publish('orders:new', { event: 'courier-availability-changed', data: {} })
        return result
      },
      {
        params: t.Object({ id: t.String({ pattern: UUID_PATTERN }) }),
        body: t.Object({ isActive: t.Boolean() }),
        detail: { summary: 'Set courier activation (main admin)' },
      },
    )

  return new Elysia().use(publicCourier).use(adminCourierRead).use(adminCourierWrite).use(adminCourierActivation)
}
