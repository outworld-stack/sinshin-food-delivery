import type { ArticleSummaryDto } from '@sinshin/shared'
import { type QueryStatus, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
	type RefObject,
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react'
import { ChevronLeft, X } from 'reicon-react'
import { useI18n } from '#/i18n'
import { isRealImageUrl } from '#/utils/image'
import { articlesOptions } from '#/utils/queryOptions'

// Only the last ID survives a page reload. In-memory history covers client navigation
// even in WebViews that deny session storage. Selection runs only after mount.
const seenOnVisits = new Set<string>()
const lastVisitKey = 'sinshin-featured-portal-last'
let lastVisitId: string | null = null

function chooseFeatured(featured: readonly ArticleSummaryDto[]) {
	if (lastVisitId === null) {
		try {
			lastVisitId = window.sessionStorage.getItem(lastVisitKey)
		} catch {
			/* Storage can be unavailable in embedded browsers. */
		}
	}

	const eligibleIds = new Set(featured.map((article) => article.id))
	for (const id of seenOnVisits)
		if (!eligibleIds.has(id)) seenOnVisits.delete(id)
	let bag = featured.filter((article) => !seenOnVisits.has(article.id))
	if (!bag.length) {
		seenOnVisits.clear()
		bag = [...featured]
	}
	const candidates =
		bag.length > 1 ? bag.filter((article) => article.id !== lastVisitId) : bag
	const selected = candidates[Math.floor(Math.random() * candidates.length)]
	seenOnVisits.add(selected.id)
	lastVisitId = selected.id
	try {
		window.sessionStorage.setItem(lastVisitKey, selected.id)
	} catch {
		/* The in-memory bag still tracks this tab's route visits. */
	}
	return selected
}

export function usePortalArticles(previewOpen: boolean) {
	const { lang } = useI18n()
	const { data, status, isFetching, isStale } = useQuery(
		articlesOptions('all', 'all'),
	)
	const eligible = useMemo(() => {
		const articles = data ?? []
		const featuredArticles = articles.filter(
			(article) => article.isFeatured === true,
		)
		return featuredArticles.filter((article) => article.status === 'ACTIVE')
	}, [data])
	const selectedId = useRef<string | null>(null)
	const lastLanguage = useRef(lang)
	const [selection, setSelection] = useState<{
		article: ArticleSummaryDto | null
		status: PreviewStatus
	}>({ article: null, status: 'pending' })

	useLayoutEffect(() => {
		// The shared list is invalidated by I18nProvider. Never expose its previous
		// language while the replacement request is pending or has failed.
		const languageChanged = lastLanguage.current !== lang
		const waitingForLanguage =
			languageChanged && (isFetching || isStale || status !== 'success')
		let next: ArticleSummaryDto | null = null
		let nextStatus: PreviewStatus = status
		if (waitingForLanguage) {
			nextStatus = status === 'error' && !isFetching ? 'error' : 'pending'
		} else {
			lastLanguage.current = lang
			next = eligible.find((item) => item.id === selectedId.current) ?? null
			if (!next && eligible.length && (!selectedId.current || !previewOpen)) {
				next = chooseFeatured(eligible)
				selectedId.current = next.id
			}
			if (!next && isFetching) nextStatus = 'pending'
			else if (
				!next &&
				selectedId.current &&
				eligible.length &&
				status === 'success'
			)
				nextStatus = 'unavailable'
		}
		setSelection((previous) => {
			const article =
				next &&
				previewOpen &&
				!languageChanged &&
				previous.article?.id === next.id
					? previous.article
					: next
			return previous.article === article && previous.status === nextStatus
				? previous
				: { article, status: nextStatus }
		})
	}, [eligible, isFetching, isStale, lang, previewOpen, status])

	return selection
}

const aperture = {
	backgroundColor: '#18131e',
	backgroundImage: [
		'radial-gradient(circle at 28% 62%, #ffe0a0 0 .7px, transparent 1.4px)',
		'radial-gradient(circle at 71% 33%, #ffc572 0 .8px, transparent 1.7px)',
		'radial-gradient(circle at 57% 71%, #cb946b 0 .6px, transparent 1.4px)',
		'radial-gradient(ellipse at 19% 128%, #c76d26 0%, #58291e 23%, transparent 58%)',
		'radial-gradient(ellipse at 87% -36%, #9d5a32 0%, #312228 38%, #18131e 69%)',
	].join(','),
}

function PreviewImage({ article }: { article: ArticleSummaryDto }) {
	const { t } = useI18n()
	const src = article.profileImage?.trim()
	const [failed, setFailed] = useState<string>()
	const showImage = src && src !== failed && isRealImageUrl(src)
	return (
		<span className="block h-full w-full overflow-hidden" style={aperture}>
			{showImage ? (
				<img
					key={src}
					src={src}
					alt={article.title}
					className="block h-full w-full object-cover object-center"
					decoding="async"
					onError={() => setFailed(src)}
				/>
			) : (
				<span className="sr-only">{t['portal.fallbackImage']}</span>
			)}
		</span>
	)
}

function positionPreview(panel: HTMLDialogElement, trigger: HTMLButtonElement) {
	const margin = 12
	const gap = 10
	const viewport = window.visualViewport
	const x = viewport?.offsetLeft ?? 0
	const y = viewport?.offsetTop ?? 0
	const width = viewport?.width ?? document.documentElement.clientWidth
	const height = viewport?.height ?? window.innerHeight
	const anchor = trigger.getBoundingClientRect()
	const panelWidth = Math.min(304, Math.max(0, width - 2 * margin))
	panel.style.width = `${panelWidth}px`
	panel.style.left = `${Math.max(x + margin, Math.min(anchor.right - panelWidth, x + width - margin - panelWidth))}px`

	const topLimit = y + margin
	const bottomLimit = y + height - margin
	const below = Math.max(topLimit, anchor.bottom + gap)
	const above = Math.min(bottomLimit, anchor.top - gap)
	const roomBelow = bottomLimit - below
	const roomAbove = above - topLimit
	const placeAbove = roomBelow < panel.scrollHeight + 2 && roomAbove > roomBelow
	panel.style.maxHeight = `${Math.max(0, placeAbove ? roomAbove : roomBelow)}px`
	panel.style.top = `${placeAbove ? above : below}px`
	panel.style.transform = placeAbove ? 'translateY(-100%)' : ''
}

type PreviewStatus = QueryStatus | 'unavailable'

const statusLabel = {
	pending: 'portal.loading',
	error: 'portal.error',
	success: 'portal.empty',
	unavailable: 'portal.unavailable',
} as const

type PreviewProps = {
	id: string
	article: ArticleSummaryDto | null
	status: PreviewStatus
	triggerRef: RefObject<HTMLButtonElement | null>
	onClose: () => void
}

export function MysticArticlePreview({
	id,
	article,
	status,
	triggerRef,
	onClose,
}: PreviewProps) {
	const { t, lang } = useI18n()
	const panelRef = useRef<HTMLDialogElement>(null)
	const closeRef = useRef<HTMLButtonElement>(null)
	const closeAndFocus = useCallback(() => {
		onClose()
		triggerRef.current?.focus({ preventScroll: true })
	}, [onClose, triggerRef])

	useLayoutEffect(() => {
		const panel = panelRef.current
		const trigger = triggerRef.current
		if (!panel || !trigger) return
		const position = () => positionPreview(panel, trigger)
		position()
		const resize =
			typeof ResizeObserver !== 'undefined'
				? new ResizeObserver(position)
				: null
		resize?.observe(panel)
		resize?.observe(trigger)
		window.addEventListener('resize', position)
		window.addEventListener('orientationchange', position)
		window.addEventListener('scroll', position, true)
		const viewport = window.visualViewport
		viewport?.addEventListener('resize', position)
		viewport?.addEventListener('scroll', position)
		return () => {
			resize?.disconnect()
			window.removeEventListener('resize', position)
			window.removeEventListener('orientationchange', position)
			window.removeEventListener('scroll', position, true)
			viewport?.removeEventListener('resize', position)
			viewport?.removeEventListener('scroll', position)
		}
	}, [triggerRef])

	useLayoutEffect(() => {
		closeRef.current?.focus({ preventScroll: true })
		function outside(event: Event) {
			const target = event.target
			if (
				target instanceof Node &&
				!panelRef.current?.contains(target) &&
				!triggerRef.current?.contains(target)
			)
				onClose()
		}
		function keydown(event: KeyboardEvent) {
			if (event.key === 'Escape') {
				event.preventDefault()
				closeAndFocus()
			}
		}
		document.addEventListener('click', outside, true)
		document.addEventListener('focusin', outside)
		document.addEventListener('keydown', keydown)
		return () => {
			document.removeEventListener('click', outside, true)
			document.removeEventListener('focusin', outside)
			document.removeEventListener('keydown', keydown)
		}
	}, [closeAndFocus, onClose, triggerRef])

	const search = { lang: lang === 'ar' ? ('ar' as const) : undefined }
	const action =
		'flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#c50637] px-3 py-2 font-DanaDemiBold text-sm text-white hover:underline dark:bg-dark-primary dark:text-[#1a0a0e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:focus-visible:outline-dark-primary'

	return (
		<dialog
			open
			id={id}
			ref={panelRef}
			aria-labelledby={`${id}-title`}
			dir="rtl"
			className="fixed inset-auto z-50 m-0 overflow-y-auto overscroll-contain rounded-2xl border border-gray-200 bg-white p-3 text-start text-gray-900 shadow-xl dark:border-[#532831] dark:bg-[#241014] dark:text-[#f5e0e6]"
		>
			<div className="mb-2 flex items-center justify-between gap-3">
				<h2 id={`${id}-title`} className="font-DanaDemiBold text-sm">
					{t['portal.preview']}
				</h2>
				<button
					ref={closeRef}
					type="button"
					onClick={closeAndFocus}
					aria-label={t['portal.close']}
					className="flex size-9 items-center justify-center rounded-full bg-gray-100 text-gray-700 hover:bg-gray-200 focus-visible:outline-2 focus-visible:outline-primary dark:bg-white/10 dark:text-white"
				>
					<X size={16} aria-hidden="true" />
				</button>
			</div>
			{article && (
				<>
					<div className="mb-3 h-28 overflow-hidden rounded-xl">
						<PreviewImage article={article} />
					</div>
					<h3 className="line-clamp-2 break-words font-MorabbaBold text-lg leading-snug">
						{article.title}
					</h3>
					<p className="mt-1 mb-3 line-clamp-3 break-words font-DanaRegular text-sm leading-relaxed text-gray-600 dark:text-[#dbc5ca]">
						{article.excerpt}
					</p>
				</>
			)}
			{!article && (
				<output className="mt-2 mb-4 block font-DanaRegular text-sm">
					{t[statusLabel[status]]}
				</output>
			)}
			{article ? (
				<Link
					to="/articles/$articleId"
					params={{ articleId: article.id }}
					search={search}
					preload={false}
					onClick={onClose}
					className={action}
				>
					{t['portal.read']} <ChevronLeft size={16} aria-hidden="true" />
				</Link>
			) : (
				<Link
					to="/articles"
					search={search}
					preload={false}
					onClick={onClose}
					className={action}
				>
					{t['portal.archive']} <ChevronLeft size={16} aria-hidden="true" />
				</Link>
			)}
		</dialog>
	)
}
