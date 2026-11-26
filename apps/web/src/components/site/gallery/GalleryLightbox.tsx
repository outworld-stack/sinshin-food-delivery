// src/components/site/gallery/GalleryLightbox.tsx
import { memo, useEffect, useRef } from 'react'
import { X } from 'reicon-react'
import { isRealImageUrl } from '#/utils/image'
import { useI18n } from '#/i18n'

interface GalleryLightboxProps {
	src: string | null
	alt: string
	onClose: () => void
}

// Lightbox — کنترل‌شده از کاهنده والد، Escape + کلیک-بیرون می‌بنده
export const GalleryLightbox = memo(function GalleryLightbox({
	src,
	alt,
	onClose,
}: GalleryLightboxProps) {
	const { t } = useI18n()
	const dialogRef = useRef<HTMLDialogElement>(null)
	useEffect(() => {
		const dialog = dialogRef.current
		if (!src || !dialog) return
		const trigger = document.activeElement
		const previousOverflow = document.body.style.overflow
		dialog.showModal()
		document.body.style.overflow = 'hidden'
		return () => {
			dialog.close()
			document.body.style.overflow = previousOverflow
			if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
		}
	}, [src])

	if (!src) return null

	return (
		<dialog
			ref={dialogRef}
			aria-label={alt || t['gallery.zoom']}
			className="fixed inset-0 m-0 w-full h-dvh max-w-none max-h-none bg-transparent p-2 sm:p-4 open:flex items-center justify-center backdrop:bg-black/90 backdrop:backdrop-blur-sm"
			onCancel={(event) => {
				event.preventDefault()
				onClose()
			}}
			// Keep the gallery's document-level arrow-key shortcuts on the original slide.
			onKeyDown={(event) => event.stopPropagation()}
			onClick={(event) => {
				if (event.target === event.currentTarget) onClose()
			}}
		>
			<button
				type="button"
				onClick={onClose}
				className="absolute top-4 left-4 z-10 p-2 rounded-full bg-black/70 text-white hover:bg-black transition cursor-pointer"
				aria-label={t['common.close']}
			>
				<X size={28} />
			</button>
			<button type="button" onClick={onClose} aria-label={t['common.close']} className="cursor-zoom-out">
				{isRealImageUrl(src) ? (
					<img src={src} alt={alt} className="w-[calc(100vw_-_1rem)] max-w-full max-h-[calc(100dvh_-_2rem)] object-contain rounded-xl" />
				) : (
					<div
						className={`w-[min(95vw,70rem)] h-[85dvh] rounded-xl bg-linear-to-br ${src}`}
						role="img"
						aria-label={alt}
					/>
				)}
			</button>
		</dialog>
	)
})
