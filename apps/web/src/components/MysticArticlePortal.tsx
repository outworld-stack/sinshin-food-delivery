import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import { useI18n } from '#/i18n'
import { MysticArticlePreview, usePortalArticles } from './MysticArticlePreview'
import { createPortalPainter } from './mysticPortalCanvas'

// Limit the work of the continuously visible decoration on high-refresh displays.
const FRAME_INTERVAL = 1000 / 30

function onMediaChange(query: MediaQueryList | undefined, change: () => void) {
	if (query?.addEventListener) {
		query.addEventListener('change', change)
		return () => query.removeEventListener('change', change)
	}
	// Older WebKit implements the original MediaQueryList interface.
	query?.addListener?.(change)
	return () => query?.removeListener?.(change)
}

function animatePortal(button: HTMLButtonElement, canvas: HTMLCanvasElement) {
	const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
	let reducedMotion = motion?.matches ?? false
	const hasFrames =
		typeof window.requestAnimationFrame === 'function' &&
		typeof window.cancelAnimationFrame === 'function'
	let painter: ReturnType<typeof createPortalPainter> = null
	let diameter = 0
	let dpr = 0
	let surface = 0
	let elapsed = 0
	let startedAt: number | null = null
	let nextPaint = 0
	let inView = true
	let pageHidden = false
	let disposed = false
	let frame: number | undefined
	let wake: number | undefined
	let unwatchResolution = () => {}

	function cancel() {
		if (frame !== undefined) window.cancelAnimationFrame(frame)
		window.clearTimeout(wake)
		frame = wake = undefined
	}

	function showFallback() {
		painter = null
		button.dataset.renderer = 'fallback'
	}

	function measure() {
		const width = button.getBoundingClientRect().width
		const surfaceWidth = canvas.getBoundingClientRect().width
		const ratio = window.devicePixelRatio || 1
		if (diameter === width && surface === surfaceWidth && ratio === dpr)
			return false
		diameter = width
		surface = surfaceWidth
		if (ratio !== dpr) {
			dpr = ratio
			// Re-arm for the new display, including changes discovered on resume.
			unwatchResolution()
			unwatchResolution = onMediaChange(
				window.matchMedia?.(`(resolution: ${dpr}dppx)`),
				resize,
			)
		}
		try {
			painter?.resize(surface, diameter, dpr)
		} catch {
			showFallback()
		}
		return true
	}

	function paint(time: number) {
		try {
			painter?.draw(time)
		} catch {
			showFallback()
		}
	}

	function tick() {
		frame = wake = undefined
		if (disposed || document.hidden || pageHidden || !inView || !diameter)
			return
		const now = performance.now()
		if (now >= nextPaint) {
			if ((window.devicePixelRatio || 1) !== dpr) measure()
			paint(startedAt === null ? elapsed : elapsed + now - startedAt)
			nextPaint = now + FRAME_INTERVAL - ((now - nextPaint) % FRAME_INTERVAL)
		}
		if (startedAt === null || !painter) return
		if (hasFrames) frame = window.requestAnimationFrame(tick)
		else wake = window.setTimeout(tick, FRAME_INTERVAL)
	}

	function reconcile() {
		cancel()
		const now = performance.now()
		if (startedAt !== null) elapsed += now - startedAt
		startedAt = null
		const visible = !disposed && !document.hidden && !pageHidden && inView
		button.dataset.motion = visible && !reducedMotion ? 'running' : 'paused'
		if (!visible) return
		measure()
		if (!reducedMotion && painter) startedAt = now
		nextPaint = now
		tick()
	}

	function resize() {
		if (!document.hidden && !pageHidden && measure()) reconcile()
	}

	function initCanvas() {
		try {
			painter = createPortalPainter(canvas)
			diameter = 0 // A restored context needs fresh dimensions and a full paint.
			button.dataset.renderer = painter ? 'canvas' : 'fallback'
		} catch {
			showFallback()
		}
		reconcile()
	}

	function contextLost() {
		showFallback()
		reconcile()
	}
	function hidePage() {
		pageHidden = true
		reconcile()
	}
	function showPage() {
		pageHidden = false
		reconcile()
	}

	const unwatchMotion = onMediaChange(motion, () => {
		reducedMotion = motion?.matches ?? false
		reconcile()
	})
	const observer =
		typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
	if (observer) {
		// The fractional CSS width can still change at the end of the theme
		// button's padding transition after its device-pixel box has rounded.
		observer.observe(canvas)
		try {
			observer.observe(button, { box: 'device-pixel-content-box' })
		} catch {
			observer.observe(button)
		}
	}
	const controls = button.parentElement
	if (!observer) controls?.addEventListener('transitionend', resize)
	// Observe the larger spark surface so embers keep moving at the viewport edge.
	const visibility =
		typeof IntersectionObserver === 'function'
			? new IntersectionObserver(([entry]) => {
					if (disposed || inView === entry.isIntersecting) return
					inView = entry.isIntersecting
					reconcile()
				})
			: null
	visibility?.observe(canvas)
	window.addEventListener('resize', resize)
	window.visualViewport?.addEventListener('resize', resize)
	window.addEventListener('orientationchange', resize)
	window.addEventListener('pagehide', hidePage)
	window.addEventListener('pageshow', showPage)
	document.addEventListener('visibilitychange', reconcile)
	canvas.addEventListener('contextlost', contextLost)
	canvas.addEventListener('contextrestored', initCanvas)
	initCanvas()

	return () => {
		disposed = true
		cancel()
		observer?.disconnect()
		visibility?.disconnect()
		if (!observer) controls?.removeEventListener('transitionend', resize)
		unwatchMotion()
		unwatchResolution()
		window.removeEventListener('resize', resize)
		window.visualViewport?.removeEventListener('resize', resize)
		window.removeEventListener('orientationchange', resize)
		window.removeEventListener('pagehide', hidePage)
		window.removeEventListener('pageshow', showPage)
		document.removeEventListener('visibilitychange', reconcile)
		canvas.removeEventListener('contextlost', contextLost)
		canvas.removeEventListener('contextrestored', initCanvas)
	}
}

// Coordinates are relative to the spine: both page edges stay stitched to x=0
// as the turning leaf lifts, foreshortens and settles onto the opposite stack.
const BOOK_PAGE =
	'M0 11.6C-4.4 8.1-9.5 6.5-15.4 7.3V24C-9.7 23.4-4.2 24.5 0 28.3Z'
const BOOK_LINES = 'M-12.4 12.5Q-8.3 12.1-4.1 14.3M-12.4 16Q-9.2 15.8-6 17.2'

function PortalBook() {
	return (
		<svg
			className="mystic-book"
			viewBox="0 0 40 36"
			focusable="false"
			aria-hidden="true"
		>
			<g strokeLinejoin="round" strokeLinecap="round">
				<path
					d="M2.5 10Q12 8.9 20 14Q28 8.9 37.5 10V26.8Q27 25.8 20 30.4Q13 25.8 2.5 26.8Z"
					fill="var(--book-cover)"
					stroke="var(--book-outline)"
					strokeWidth="1.6"
				/>
				<g transform="translate(20 0)" stroke="var(--book-ink)">
					<path d={BOOK_PAGE} fill="var(--book-shade)" strokeWidth="1.25" />
					<path d={BOOK_LINES} fill="none" strokeWidth="1.3" />
					<g transform="scale(-1 1)">
						<path d={BOOK_PAGE} fill="var(--book-paper)" strokeWidth="1.25" />
						<path d={BOOK_LINES} fill="none" strokeWidth="1.3" />
					</g>
					<path
						d="M8.8 7.7L11.4 7.3V12.1L10.1 11.3L8.8 12.8Z"
						fill="var(--book-cover)"
						stroke="none"
					/>
					<g className="mystic-book-leaf">
						<path d={BOOK_PAGE} fill="var(--book-leaf)" strokeWidth="1.25" />
						<path d={BOOK_LINES} fill="none" strokeWidth="1.3" />
					</g>
				</g>
			</g>
		</svg>
	)
}

export function MysticArticlePortal() {
	const { t } = useI18n()
	const [previewOpen, setPreviewOpen] = useState(false)
	const { article, status } = usePortalArticles(previewOpen)
	const button = useRef<HTMLButtonElement>(null)
	const canvas = useRef<HTMLCanvasElement>(null)
	const previewId = useId()
	const closePreview = useCallback(() => setPreviewOpen(false), [])

	useLayoutEffect(() => {
		if (!button.current || !canvas.current) return
		return animatePortal(button.current, canvas.current)
	}, [])

	return (
		<>
			<button
				ref={button}
				className="mystic-portal"
				type="button"
				aria-label={t['portal.label']}
				aria-haspopup="dialog"
				aria-expanded={previewOpen}
				aria-controls={previewOpen ? previewId : undefined}
				onClick={() => setPreviewOpen((open) => !open)}
			>
				<span
					className="pointer-events-none absolute inset-0"
					aria-hidden="true"
				>
					<span className="mystic-portal-aperture">
						<PortalBook />
					</span>
					<canvas ref={canvas} />
				</span>
			</button>
			{previewOpen && (
				<MysticArticlePreview
					id={previewId}
					article={article}
					status={status}
					triggerRef={button}
					onClose={closePreview}
				/>
			)}
		</>
	)
}
