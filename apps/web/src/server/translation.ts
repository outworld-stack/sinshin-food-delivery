// ═══════════════════════════════════════════════════════════════
// round-35 — sinshin-food-delivery — فایل 24 از 31
// مسیر مقصد: apps/web/src/server/translation.ts
// وضعیت: فایل جدید (قبلاً وجود نداشت)
// کامیت پیشنهادی: stage thirty one
// ═══════════════════════════════════════════════════════════════

// src/server/translation.ts — تماماً API
// round-35 — صف ترجمه‌ی خودکار (مترجم آفلاین NLLB)؛
// همه‌ی اندپوینت‌ها گارد requireAdmin2 پایه دارند (ترجمه فقط ستون ar را می‌نویسد).
import type {
	ArticleBlocksDoc,
	ArticleBlockType,
	ArticleBlockTextPath,
	TranslationEntityType,
	TranslationJobDto,
	TranslationPreviewResult,
	TranslationStatusDto,
} from '@sinshin/shared'
import { authJson } from '#/lib/api-fetch'

type PreviewStatus<T> = { status: 'pending' } | { status: 'completed'; result: T }

function canRetryStatusRead(error: unknown): boolean {
	if (!(error instanceof Error)) return false
	const status = 'status' in error ? error.status : undefined
	if (typeof status !== 'number') return error instanceof TypeError || error.name === 'TimeoutError'
	const code = 'code' in error ? error.code : undefined
	if (code !== undefined) return code === 'OFFLINE' || code === 'PREVIEW_STATUS_UNAVAILABLE'
	// A proxy can return an empty or HTML gateway error before the API answers.
	return status === 502 || status === 503 || status === 504
}

/** The proxy's 15-second response-header budget applies separately to admission and each status read. */
async function requestPreview<T extends object>(
	path: string,
	body: unknown,
	stillEditing: () => boolean = () => true,
): Promise<T> {
	const checkEditor = () => {
		if (!stillEditing()) throw new DOMException('ویرایش این پیش‌نویس پایان یافته است.', 'AbortError')
	}
	checkEditor()
	const accepted = await authJson<T | { requestId: string }>(path, 'POST', body, {
		headers: { Prefer: 'respond-async' },
	})
	// An older API can ignore Prefer and return the original response inline.
	if (!('requestId' in accepted)) return accepted

	const statusPath = `/admin/translate/requests/${encodeURIComponent(accepted.requestId)}`
	let failedReads = 0
	while (true) {
		checkEditor()
		try {
			const state = await authJson<PreviewStatus<T>>(statusPath, 'GET')
			if (state.status === 'completed') return state.result
			if (state.status !== 'pending') throw new Error('پاسخ وضعیت ترجمه نامعتبر است.')
			failedReads = 0
		} catch (error) {
			if (!canRetryStatusRead(error) || ++failedReads > 2) throw error
		}
		await new Promise(resolve => setTimeout(resolve, 3_000))
	}
}

/**
 * پیشنهاد ماشینی برای پر کردن فرم — بدون نوشتن DB.
 * markdown-safe است؛ خروجی را ادمین بازبینی و خودش ذخیره می‌کند (→ دستی).
 */
export async function translatePreview(texts: string[], stillEditing?: () => boolean): Promise<string[]> {
	const res = await requestPreview<TranslationPreviewResult>(
		'/admin/translate/preview',
		{ texts },
		stillEditing,
	)
	return res.translations
}

export interface ContentFieldTranslationRequest {
	entityType: TranslationEntityType
	entityId: string
	fieldId: string
	fieldPath: (string | number)[]
	sourceText: string
	revision: number
}

/** The server validates this one saved field before contacting the translator. */
export async function translateContentField(input: ContentFieldTranslationRequest, stillEditing?: () => boolean): Promise<ContentFieldTranslationRequest & { value: string }> {
	return requestPreview('/admin/translate/field', {
		entityType: input.entityType,
		entityId: input.entityId,
		fieldId: input.fieldId,
		fieldPath: [...input.fieldPath],
		sourceText: input.sourceText,
		revision: input.revision,
	}, stillEditing)
}

/** Separate Arabic block document for admin review; does not save the article. */
export async function translateArticleBlocksPreview(input: {
	blocks: ArticleBlocksDoc
	blocksAr?: ArticleBlocksDoc | null
	blockId?: string
}, stillEditing?: () => boolean): Promise<ArticleBlocksDoc> {
	const result = await requestPreview<{ blocksAr: ArticleBlocksDoc }>(
		'/admin/translate/blocks',
		input,
		stillEditing,
	)
	return result.blocksAr
}

export interface ArticleBlockFieldPreview {
	entityType?: 'article' | 'about'
	entityId?: string
	revision?: number
	blockId: string
	blockType: ArticleBlockType
	fieldPath: ArticleBlockTextPath
	sourceText: string
	translation: string
}

/** One source field only; no Arabic document or unrelated article text is transmitted. */
export async function translateArticleBlockField(input: {
	entityType?: 'article' | 'about'
	entityId?: string
	revision?: number
	blockId: string
	blockType: ArticleBlockType
	fieldPath: ArticleBlockTextPath
	text: string
}, stillEditing?: () => boolean): Promise<ArticleBlockFieldPreview> {
	return requestPreview<ArticleBlockFieldPreview>(
		'/admin/translate/block-field',
		{
			...(input.entityType && input.entityId ? { entityType: input.entityType, entityId: input.entityId, revision: input.revision ?? 0 } : {}),
			blockId: input.blockId,
			blockType: input.blockType,
			fieldPath: [...input.fieldPath],
			text: input.text,
		},
		stillEditing,
	)
}

/** وضعیت صف + شمار رکوردهای فاقد ترجمه + سلامت مترجم */
export async function getTranslationStatus(): Promise<TranslationStatusDto> {
	return authJson<TranslationStatusDto>('/admin/translate/status', 'GET')
}

/** آخرین کارهای صف — جدیدترین اول */
export async function getTranslationJobs(
	limit = 15,
): Promise<{ jobs: TranslationJobDto[] }> {
	return authJson<{ jobs: TranslationJobDto[] }>(
		`/admin/translate/jobs?limit=${limit}`,
		'GET',
	)
}

/**
 * صف‌کردن همه‌ی رکوردهای ناقص (همه‌ی انواع یا یک نوع خاص).
 * بدون entityType → بدنه‌ی {} = همه‌ی انواع؛ سرور تکراری‌ها را حذف می‌کند.
 */
export async function enqueueBulkTranslation(
	entityType?: TranslationEntityType,
): Promise<{ queued: number }> {
	return authJson<{ queued: number }>(
		'/admin/translate/bulk',
		'POST',
		entityType === undefined ? {} : { entityType },
	)
}
