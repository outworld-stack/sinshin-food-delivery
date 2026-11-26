// ═══════════════════════════════════════════════════════════════
// round-35 — sinshin-food-delivery — فایل 14 از 31
// مسیر مقصد: apps/api/src/http/routes/admin-translate.routes.ts
// وضعیت: فایل جدید (قبلاً وجود نداشت)
// کامیت پیشنهادی: stage thirty one
// ═══════════════════════════════════════════════════════════════

// src/http/routes/admin-translate.routes.ts
import { Elysia, t } from 'elysia'
import type { TranslationEntityType } from '@sinshin/shared'

import type { SessionService } from '#/domain/auth/session.service'
import type { Admin2Service, Admin2Permissions } from '#/domain/admin2/admin2.service'
import type { TranslationService } from '#/domain/translation/translation.service'
import type { PreviewRequests } from '#/domain/translation/preview-requests'
import type { TranslationCall } from '#/domain/translation/translate-client'
import { Err } from '#/domain/shared/errors'
import { requireAdmin2 } from '#/http/hooks/require-admin2'
import { articleBlockFieldPathSchema, articleBlockTypeSchema, blocksArDocSchema, blocksDocSchema } from './articles.routes'
import { contentFieldPathSchema } from './content-translation.schemas'

/**
 * round-35 — صف و پیش‌نمایش ترجمه‌ی خودکار (مترجم آفلاین NLLB).
 *
 * Active staff may preview translations and read queue status. Enqueuing
 * jobs writes published content through the worker, so it requires the same
 * edit permission as the entity's normal administration routes.
 */

const ENTITY_WRITE_PERMISSION: Record<TranslationEntityType, keyof Admin2Permissions | null> = {
  product: 'productsWrite',
  productSize: 'productsWrite',
  mainCategory: 'mainCategoriesWrite',
  category: 'mainCategoriesWrite',
  article: 'articlesWrite',
  articleCategory: 'articlesWrite',
  articleSubCategory: 'articlesWrite',
  gallery: null,
  terms: null,
  about: null,
  packagingItem: null,
  temporaryClose: 'canToggleTemporaryClose',
}

function assertCanEnqueue(role: string, permissions: Admin2Permissions | null, entityType?: TranslationEntityType): void {
  if (role === 'admin') return
  const permission = entityType ? ENTITY_WRITE_PERMISSION[entityType] : null
  if (!permission || !permissions?.[permission]) {
    throw Err.forbidden('اجازه‌ی ویرایش ترجمه‌ی این محتوا را ندارید.')
  }
}

const EntityTypeSchema = t.Union([
  t.Literal('product'),
  t.Literal('productSize'),
  t.Literal('mainCategory'),
  t.Literal('category'),
  t.Literal('article'),
  t.Literal('articleCategory'),
  t.Literal('articleSubCategory'),
  t.Literal('gallery'),
  t.Literal('terms'),
  t.Literal('about'),
  t.Literal('packagingItem'),
  t.Literal('temporaryClose'),
])

export interface AdminTranslateRoutesDeps {
  sessions: SessionService
  admin2: Admin2Service
  translation: TranslationService
  previews: PreviewRequests
}

export const adminTranslateRoutes = (deps: AdminTranslateRoutesDeps) => {
  function preview<T>(request: Request, owner: string, entityType: TranslationEntityType | undefined, work: (call: TranslationCall) => Promise<T>) {
    if (!request.headers.get('prefer')?.split(',').some(value => value.trim().toLowerCase() === 'respond-async')) {
      return work({ caller: 'admin' })
    }
    return deps.previews.submit(owner, entityType, work).then(receipt => Response.json(receipt, {
      status: 202,
      headers: { 'cache-control': 'private, no-store', 'preference-applied': 'respond-async' },
    }))
  }

  return new Elysia({ prefix: '/admin/translate', tags: ['Admin / Translation'] })
    .use(requireAdmin2({ sessions: deps.sessions, admin2: deps.admin2 }))

    .get('/requests/:requestId', ({ params, user, admin2, set }) => {
      set.headers['cache-control'] = 'private, no-store'
      return deps.previews.status(user.id, params.requestId, type => assertCanEnqueue(user.role, admin2, type))
    }, {
      params: t.Object({ requestId: t.String({ format: 'uuid' }) }),
      detail: { summary: 'Read a translation preview submitted by the current administrator' },
    })

    .post('/field', ({ request, body, user, admin2 }) => {
      assertCanEnqueue(user.role, admin2, body.entityType)
      return preview(request, user.id, body.entityType, call => deps.translation.previewField(body, call))
    }, {
      body: t.Object({
        entityType: EntityTypeSchema,
        entityId: t.String({ minLength: 1, maxLength: 64 }),
        fieldId: t.String({ minLength: 1, maxLength: 200 }),
        fieldPath: contentFieldPathSchema,
        sourceText: t.String({ minLength: 1, maxLength: 1000000 }),
        revision: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
      }, { additionalProperties: false }),
      detail: { summary: 'Translate one validated current source field for administrator review' },
    })

    // ── پیشنهاد ترجمه — فرم را پر می‌کند؛ هیچ نوشتنی در DB نیست ──
    .post(
      '/preview',
      ({ request, body, user }) => preview(request, user.id, undefined, async call => ({
        translations: await deps.translation.preview(body.texts, call),
      })),
      {
        body: t.Object({
          // Individual fields and legacy Markdown drafts; service also caps the total text payload.
          texts: t.Array(t.String({ minLength: 1, maxLength: 1000000 }), {
            minItems: 1,
            maxItems: 8,
          }),
        }),
        detail: {
          summary: 'پیشنهاد ترجمه‌ی ماشینی (Markdown-aware؛ بدون نوشتن DB)',
        },
      },
    )

    .post(
      '/block-field',
      ({ request, body, user, admin2 }) => {
        if (body.entityType) assertCanEnqueue(user.role, admin2, body.entityType)
        return preview(request, user.id, body.entityType, call => deps.translation.previewBlockField(body, call))
      },
      {
        body: t.Object({
          blockId: t.String({ minLength: 1, maxLength: 64 }),
          blockType: articleBlockTypeSchema,
          fieldPath: articleBlockFieldPathSchema,
          text: t.String({ minLength: 1, maxLength: 30000 }),
          entityType: t.Optional(t.Union([t.Literal('article'), t.Literal('about')])),
          entityId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
          revision: t.Optional(t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
        }, { additionalProperties: false }),
        detail: { summary: 'Translate one Persian article block field for review without saving it' },
      },
    )

    .post(
      '/blocks',
      ({ request, body, user }) => preview(request, user.id, undefined, async call => ({
        blocksAr: await deps.translation.previewBlocks(body, call),
      })),
      {
        body: t.Object({
          blocks: blocksDocSchema,
          blocksAr: t.Optional(blocksArDocSchema),
          blockId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
        }),
        detail: { summary: 'پیشنهاد ترجمه‌ی بلوک‌های مقاله به عربی برای بازبینی، بدون نوشتن DB' },
      },
    )

    // ── صف‌کردن یک موجودیت (حذف تکرار با موارد در انتظار) ──
    .post('/', async ({ body, user, admin2 }) => {
      assertCanEnqueue(user.role, admin2, body.entityType)
      return deps.translation.enqueue(body.entityType, body.entityId)
    }, {
      body: t.Object({
        entityType: EntityTypeSchema,
        // 'terms' مقدار ویژه‌ی 'latest' را هم می‌پذیرد (در سرویس تفسیر می‌شود)
        entityId: t.String({ minLength: 1, maxLength: 64 }),
      }),
      detail: { summary: 'افزودن یک موجودیت به صف ترجمه' },
    })

    // ── صف‌کردن همه‌ی ناقص‌ها (یک نوع یا همه) ──
    .post(
      '/bulk',
      async ({ body, user, admin2 }) => {
        assertCanEnqueue(user.role, admin2, body.entityType)
        return deps.translation.enqueueBulkMissing(body.entityType)
      },
      {
        body: t.Object({ entityType: t.Optional(EntityTypeSchema) }),
        detail: {
          summary: 'صف‌کردن رکوردهای فاقد ترجمه (بدون entityType = همه‌ی انواع)',
        },
      },
    )

    // ── وضعیت صف + شمار ناقص‌ها + سلامت مترجم (کارت داشبورد) ──
    .get('/status', () => deps.translation.status(), {
      detail: { summary: 'وضعیت صف ترجمه و سلامت مترجم' },
    })

    // ── کارهای اخیر (جدول کارت) ──
    .get(
      '/jobs',
      async ({ query }) => ({ jobs: await deps.translation.jobs(query.limit ?? 15) }),
      {
        query: t.Object({
          limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50 })),
        }),
        detail: { summary: 'jobهای اخیر صف ترجمه' },
      },
    )
}
