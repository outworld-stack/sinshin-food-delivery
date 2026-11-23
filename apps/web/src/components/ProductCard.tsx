// ═══════════════════════════════════════════════════════════════
// stage-56 — sinshin-food-delivery — فایل 4 از 5
// مسیر مقصد: apps/web/src/components/ProductCard.tsx
// تغییر: هر دو لینک محصول با slug سئوپسند (وگرنه UUID) — سرور هر دو
//        پارامتر را در GET /menu/products/:id می‌پذیرد
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// stage-55 — sinshin-food-delivery
// مسیر مقصد: apps/web/src/components/ProductCard.tsx
// وضعیت: ویرایش فایل موجود (انیمیشن‌های CSS-only)
// تغییر: bump دکمه‌ی سبد + ورود بج تخفیف/ناموجودی با badge-in
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// stage-53 — sinshin-food-delivery
// مسیر مقصد: apps/web/src/components/ProductCard.tsx
// وضعیت: جایگزینی کامل فایل موجود
// تغییر:
//   • بگ ۱ — سه بج حالت سفارش (پیک/بیرون‌بر/سرو در محل) همیشه در
//     کارت دیده می‌شوند — چه کالا موجود باشد چه ناموجود، چه حالتی
//     محدود باشد چه آزاد؛ سبز = مجاز، قرمز = غیرمجاز (مؤثر = دسته AND محصول)
//   • بگ ۲ — پیش‌نمایش زنده‌ی فرم محصول ادمین (interactive=false):
//     دکمه‌ی سبد فقط نمایشی — ایونت کلیک کاملاً برداشته شد
//   • میراث stage-47/48 محفوظ: تخفیف/شمارنده/سایز/لایه‌ی ناموجودی
// ═══════════════════════════════════════════════════════════════

// src/components/ProductCard.tsx

import { Link } from '@tanstack/react-router'
import { memo, useCallback, useReducer, useState } from 'react'
import { Bag, Bicycle, Cart, Chair, Star } from 'reicon-react'
import { CountdownTimer } from '#/components/shared/CountdownTimer'
import { tpl, useI18nSafe } from '#/i18n'
import { useCartStore } from '#/stores/cartStore'
import { useToastStore } from '#/stores/toastStore'
import type { ProductCardProps } from '#/types/shared/ui'

/**
 * stage-47 — پنجره‌ی تخفیف همین لحظه فعال است؟ (سمت کلاینت)
 * قرارداد سرور: [startsAt, endsAt]؛ هر طرف null = باز؛ رشته‌ی خراب = نادیده
 * (عمداً fail-open مثل بک‌اند — نمایش، قیمت واقعی همیشه سروری است).
 */
function windowActiveNow(
	startsAt: string | null | undefined,
	endsAt: string | null | undefined,
): boolean {
	const now = Date.now()
	if (startsAt) {
		const t = new Date(startsAt).getTime()
		if (Number.isFinite(t) && now < t) return false
	}
	if (endsAt) {
		const t = new Date(endsAt).getTime()
		if (Number.isFinite(t) && now >= t) return false
	}
	return true
}

/** stage-47 — قیمت مؤثر سایز: اول فلگ/قیمت سرور، بعد محاسبه‌ی محلی (پیش‌نمایش) */
function sizeEffective(
	size: NonNullable<ProductCardProps['product']['sizes'][number]>,
): { active: boolean; pct: number; price: number; endsAt: string | null } {
	const pct = size.discountPercentage ?? 0
	const active =
		pct > 0 &&
		size.discountActive !== false &&
		windowActiveNow(size.discountStartsAt, size.discountEndsAt)
	return {
		active,
		pct,
		price: active
			? (size.finalPrice ?? Math.round(size.price * (1 - pct / 100)))
			: size.price,
		endsAt: active ? (size.discountEndsAt ?? null) : null,
	}
}

// رارد ۳۲ — دوزبانه با useI18nSafe: این کارت در گرید سایت (داخل Provider =
// دوزبانه) و در فرم محصول ادمین به‌عنوان پیش‌نمایش (خارج Provider = فارسی
// خالص، همان رفتار قبل) استفاده می‌شود.
export const ProductCard = memo(function ProductCard({
	product,
	interactive = true,
}: ProductCardProps) {
	const addItem = useCartStore((state) => state.addItem)
	const showToast = useToastStore((state) => state.showToast)
	const { t, fmt } = useI18nSafe()

	// stage-47 — انقضای شمارنده → بازمحاسبه‌ی بج/قیمت همان لحظه (بدون رفرش)
	const [, bump] = useReducer((x: number) => x + 1, 0)
	const onCountdownEnd = useCallback(() => bump(), [])

	const hasSizes =
		product.sizesEnabled && product.sizes && product.sizes.length > 0
	const [selectedSizeId, setSelectedSizeId] = useState<string | null>(null)
	// stage-55 — bump لمسی دکمه‌ی افزودن به سبد (CSS-only — animate-cart-bump)
	const [cartBump, setCartBump] = useState(false)
	const selectedSize = hasSizes
		? (product.sizes.find((s) => s.id === selectedSizeId) ?? product.sizes[0])
		: null
	const effectiveSizeId = selectedSize?.id ?? null

	// stage-47 — سطح فعال تخفیف: سایزِ انتخاب‌شده یا خود محصول
	const sizeEff = selectedSize ? sizeEffective(selectedSize) : null
	const productPct = product.discountPercentage
	const productActive =
		productPct > 0 &&
		product.discountActive !== false &&
		windowActiveNow(product.discountStartsAt, product.discountEndsAt)

	const showDiscount = sizeEff ? sizeEff.active : productActive
	const activePct = sizeEff ? (sizeEff.active ? sizeEff.pct : 0) : productPct
	const activeEndsAt = sizeEff
		? sizeEff.endsAt
		: productActive
			? (product.discountEndsAt ?? null)
			: null

	const displayPrice = sizeEff
		? sizeEff.price
		: productActive ? product.finalPrice : product.originalPrice
	// stage-47 — قیمت خامِ سطح فعال (سایز یا محصول) برای خط‌خوردگی
	const crossedPrice = selectedSize ? selectedSize.price : product.originalPrice

	// ── stage-48 — موجودی + حالت‌های مؤثر سفارش ──
	const unavailable = product.isAvailable === false
	// ── stage-86 — خریدِ زنجیره‌ی دسته (دسته/والد) غیرفعال است: دکمه‌ی
	// سبد قفل می‌شود ولی کارت و تصویر سالم می‌مانند (محصول موجود است) ──
	const categoryLocked = product.purchasable === false
	const cartBlocked = unavailable || categoryLocked
	// stage-60 — کارت ویژه: پس‌زمینه‌ی Aurora + متن‌های روشن (خوانایی)
	// stage-78 — در لایت، Aurora پاستلی است → متن‌ها تیره؛ در دارک همان سفید
	const aurora = product.isFeatured === true
	const courierOk = product.courierAllowed !== false
	const takeawayOk = product.takeawayAllowed !== false
	const dineInOk = product.dineInAllowed !== false

	const handleAddToCart = useCallback(() => {
		if (cartBlocked) return
		addItem(product.id, 1, effectiveSizeId)
		showToast(
			tpl(t['pdetail.addedToast'], {
				n: `${product.name}${selectedSize ? ` (${selectedSize.name})` : ''}`,
			}),
		)
	}, [
		addItem,
		showToast,
		product.id,
		product.name,
		effectiveSizeId,
		selectedSize,
		cartBlocked,
		t,
	])

	// stage-53 — کلاس‌های دکمه‌ی سبد (رفع بگ ۲): ناموجود = قفلِ خاکستری؛
	// کارتِ واقعی = کلیک‌پذیر با هاور؛ پیش‌نمایش فرم ادمین
	// (interactive=false) = فقط نمایش — بدون cursor-pointer و افکت‌های
	// هاورِ فریبنده؛ دکمه‌ی واقعی سایت هیچ تغییری نمی‌کند
	// stage-86 — دسته‌ی خریدِغیرفعال هم همان قفلِ خاکستری را می‌گیرد
	const cartBaseClass =
		'flex items-center justify-center p-2 sm:p-3 rounded-xl transition-colors duration-300 shrink-0'
	const cartLookClass = cartBlocked
		? 'bg-gray-200 dark:bg-[#3a151c] text-gray-400 dark:text-gray-500 cursor-not-allowed'
		: interactive
			? 'bg-primary dark:bg-dark-primary text-white hover:opacity-90 shadow-sm hover:shadow-lg hover:shadow-primary/30 dark:hover:shadow-dark-primary/30 cursor-pointer'
			: 'bg-primary dark:bg-dark-primary text-white shadow-sm cursor-default'

	// stage-47 — بج + شمارنده (روی تصویر؛ پنل زنده‌ی پیش‌نمایش هم همین را می‌بیند)
	// stage-100 — بج «ویژه» از تصویر جدا شد: حالا به‌صورت نیم‌خارجی روی
	// «لبه‌ی چپ‌بالا» کل کارت نشسته است (نصف بیرون، نصف درون — خواسته‌ی
	// کارفرما). داخل تصویر فقط بج تخفیف می‌ماند.
	const showDiscountBadge = showDiscount && activePct > 0
	const cornerBadges = showDiscountBadge ? (
		<div
			className="absolute top-2 right-2 sm:top-3 sm:right-3"
		>
			<span data-discount-badge dir="ltr" className="inline-block bg-white/90 dark:bg-[#1a0a0e]/90 backdrop-blur-sm text-primary dark:text-dark-primary text-[11px] sm:text-xs font-DanaDemiBold px-2 py-0.5 sm:py-1 rounded-full shadow-md animate-badge-in whitespace-nowrap">
				{fmt.num(activePct)}%
			</span>
		</div>
	) : null

	const countdown = showDiscount ? (
		<div data-discount-countdown className="absolute bottom-2 right-2 left-2 sm:bottom-3 sm:right-3 sm:left-3 flex min-w-0 justify-center">
			<CountdownTimer
				endsAt={activeEndsAt}
				onEnd={onCountdownEnd}
				variant="card"
			/>
		</div>
	) : null

	// stage-48 — لایه‌ی ناموجودی روی عکس: تاری + نوشته‌ی نارنجی
	// stage-86 — دسته‌ی خریدِغیرفعال: همان برچسبِ نارنجی، بدون تاری (محصول
	// موجود است؛ فقط خریدش قفل شده — تصویر سالم بماند)
	const unavailableOverlay = unavailable ? (
		<div
			className="absolute inset-0 flex items-center justify-center bg-black/45 backdrop-blur-[3px]"
			aria-hidden="true"
		>
			<span className="px-3 py-1.5 rounded-xl bg-orange-500/90 text-white text-xs font-DanaDemiBold shadow-lg text-center leading-relaxed animate-badge-in">
				{t['common.temporarilyUnavailable']}
			</span>
		</div>
	) : categoryLocked ? (
		<div
			className="absolute inset-0 flex items-center justify-center bg-black/30"
			aria-hidden="true"
		>
			<span className="px-3 py-1.5 rounded-xl bg-orange-500/90 text-white text-xs font-DanaDemiBold shadow-lg text-center leading-relaxed animate-badge-in">
				{t['common.purchaseDisabledBadge']}
			</span>
		</div>
	) : null

	// stage-48 — سه بج حالت سفارش (کوتاه و مجمل) زیر عنوان
	const modeBadges = (
		<div className="flex flex-wrap items-center gap-1.5">
			{(
				[
					{
						ok: courierOk,
						icon: Bicycle,
						label: t['common.courierBadge'],
						full: t['checkout.courier'],
					},
					{
						ok: takeawayOk,
						icon: Bag,
						label: t['common.takeawayBadge'],
						full: t['checkout.pickup'],
					},
					{
						ok: dineInOk,
						icon: Chair,
						label: t['common.dineInBadge'],
						full: t['checkout.dineIn'],
					},
				] as const
			).map(({ ok, icon: Icon, label, full }) => (
				<span
					key={label}
					title={`${full} — ${ok ? t['common.modeAvailable'] : t['common.modeUnavailable']}`}
					className={`inline-flex min-w-0 max-w-full items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-DanaDemiBold ${
						ok
							? 'bg-green-100 text-green-600 dark:bg-green-500/10 dark:text-green-400'
							: 'bg-red-100 text-red-500 dark:bg-red-500/10 dark:text-red-400'
					}`}
				>
					<Icon size={11} className="shrink-0" />
					<span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
				</span>
			))}
		</div>
	)

	return (
		// A fixed 6px overhang fits inside the grid gaps, regardless of label width.
		// Keep the badge outside the clipped image, within this card's stacking context.
		<div data-product-card className="max-sm:@container/product-card group relative isolate flex h-full w-full min-w-0 flex-col transition-all duration-300 hover:-translate-y-1">
			{aurora && (
				<span className="absolute -top-1.5 -left-1.5 z-10 inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs whitespace-nowrap font-DanaDemiBold text-white bg-linear-to-l from-[#E54CFF] to-[#00C2FF] shadow-md animate-badge-in pointer-events-none">
					<Star size={11} />
					{t['common.featuredBadge']}
				</span>
			)}
			<div
				className={`flex min-w-0 flex-1 flex-col bg-white dark:bg-[#2a1015] rounded-2xl overflow-hidden border border-gray-300 dark:border-[#3a151c] shadow-sm hover:shadow-xl transition-all duration-300${aurora ? ' aurora-card' : ''}`}
			>
				{/* سئو-۸: <img> واقعی به‌جای تصویر پس‌زمینه — alt + lazy + دیده‌شدن در Google Images
      round-12 — interactive=false (پیش‌نمایش فرم محصول): بدون Link — لینک با
      id سنتینل «preview»، preload روی هاور/فوکوس می‌ساخت و 422 پترن UUID
      می‌گرفت (نویز کنسول + RouteError روی کلیک) */}
				{interactive ? (
					<Link
						to="/products/$productId"
						// stage-56 — سئو: slug اگر باشد وگرنه UUID (همان ترجیح canonical/sitemap)
						params={{ productId: product.slug || product.id }}
						data-product-image
						className="relative block w-full shrink-0 aspect-4/3 bg-gray-100 dark:bg-[#1a0a0e]"
					>
						{product.profileImage ? (
							<img
								src={product.profileImage}
								alt={product.name}
								loading="lazy"
								decoding="async"
								className={`absolute inset-0 h-full w-full object-cover ${unavailable ? 'blur-[2px] saturate-75' : ''}`}
							/>
						) : (
							<div className="absolute inset-0 bg-linear-to-br from-[#f6339a20] to-[#2fd4d120]"></div>
						)}
						{cornerBadges}
						{countdown}
						{unavailableOverlay}
					</Link>
				) : (
					<div data-product-image className="relative block w-full shrink-0 aspect-4/3 bg-gray-100 dark:bg-[#1a0a0e]">
						{product.profileImage ? (
							<img
								src={product.profileImage}
								alt={product.name}
								decoding="async"
								className={`absolute inset-0 h-full w-full object-cover ${unavailable ? 'blur-[2px] saturate-75' : ''}`}
							/>
						) : (
							<div className="absolute inset-0 bg-linear-to-br from-[#f6339a20] to-[#2fd4d120]"></div>
						)}
						{cornerBadges}
						{countdown}
						{unavailableOverlay}
					</div>
				)}

				{/* round-14 — موبایل: پدینگ جمع‌تر، قیمت/«تومان» و آیکون سبد کوچک‌تر تا کارت در عرض کم نشکند */}
					<div data-product-body className="p-2.5 sm:p-4 flex min-w-0 flex-col flex-1">
					{interactive ? (
						<Link
							to="/products/$productId"
							params={{ productId: product.slug || product.id }}
						>
							<h3
								className={`font-DanaDemiBold text-base leading-6 h-12 sm:text-lg sm:leading-7 sm:h-14 line-clamp-2 [overflow-wrap:anywhere] ${aurora ? 'text-gray-900 dark:text-white' : 'text-gray-800 dark:text-white'} mb-1 hover:text-primary dark:hover:text-dark-primary transition-colors`}
							>
								{product.name}
							</h3>
						</Link>
					) : (
						<h3
							className={`font-DanaDemiBold text-base leading-6 h-12 sm:text-lg sm:leading-7 sm:h-14 line-clamp-2 [overflow-wrap:anywhere] ${aurora ? 'text-gray-900 dark:text-white' : 'text-gray-800 dark:text-white'} mb-1`}
						>
							{product.name}
						</h3>
					)}

					<p
						className={`text-sm leading-5 ${aurora ? 'text-gray-600 dark:text-white/75' : 'text-gray-500 dark:text-gray-400'} line-clamp-2 [overflow-wrap:anywhere] font-DanaRegular mb-2 h-10 overflow-hidden`}
					>
						{product.description ?? ''}
					</p>

					{/* stage-53 — بج‌های حالت سفارش: همیشه نمایش (رفع بگ ۱) — چه
                                کالا موجود باشد چه ناموجود، چه حالتی محدود باشد چه آزاد؛
                                همان سه بجِ صفحه‌ی اختصاصی محصول، اینجا در نسخه‌ی فشرده‌ی کارت */}
					<div className="mb-2">{modeBadges}</div>

					{hasSizes && (
						<div className="flex min-w-0 flex-wrap gap-1.5 mb-2">
							{product.sizes.map((size) => {
								const eff = sizeEffective(size)
								return (
									<button
										key={size.id}
										type="button"
										onClick={() => setSelectedSizeId(size.id)}
										className={`max-w-full [overflow-wrap:anywhere] px-2.5 py-1 rounded-lg text-[11px] font-DanaMedium transition cursor-pointer ${
											size.id === effectiveSizeId
												? 'bg-primary dark:bg-dark-primary text-white shadow-sm'
												: 'bg-gray-100 dark:bg-[#1a0a0e] text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-[#3a151c]'
										}`}
									>
										{size.name}
										{eff.active && eff.pct > 0 && (
											<span className="mr-1 opacity-80">
												٪{fmt.num(eff.pct)}
											</span>
										)}
									</button>
								)
							})}
						</div>
					)}

					<div data-product-footer className="mt-auto flex min-w-0 items-center justify-between gap-1.5 sm:gap-2 pt-3 border-t border-gray-100 dark:border-white/5">
						<div data-product-price className="flex min-w-0 flex-1 flex-col">
							{showDiscount && crossedPrice > displayPrice && (
								<span
									className={`text-[11px] sm:text-xs [overflow-wrap:anywhere] ${aurora ? 'text-gray-500 dark:text-white/60' : 'text-gray-400'} line-through font-DanaRegular`}
								>
									{fmt.price(crossedPrice)}
								</span>
							)}
							<div className="flex min-w-0 flex-col items-start sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-1">
								<span className="min-w-0 max-w-full [overflow-wrap:anywhere] font-DanaDemiBold text-sm @max-[160px]/product-card:text-xs sm:text-lg text-gray-900 dark:text-white">
									{fmt.price(displayPrice)}
								</span>
								<span
									className={`text-[10px] sm:text-xs ${aurora ? 'text-gray-600 dark:text-white/70' : 'text-gray-500 dark:text-gray-400'} font-DanaMedium sm:mr-1`}
								>
									{t['common.toman']}
								</span>
							</div>
						</div>

						{/* stage-53 — پیش‌نمایش (interactive=false): دکمه‌ی سبد فقط نمایشی
                                        است — ایونت کلیک کاملاً برداشته شد (رفع بگ ۲)؛ در سایت عادی،
                                        همان رفتار همیشگیِ add-to-cart باقی است */}
						<button
							type="button"
							onClick={
								// stage-55 — bump لمسی دکمه‌ی افزودن به سبد: پایان انیمیشن
								// استیت را برمی‌گرداند تا دفعه‌ی بعد دوباره اجرا شود (CSS-only)
								interactive
									? () => {
											handleAddToCart()
											setCartBump(true)
										}
									: undefined
							}
							disabled={cartBlocked}
							onAnimationEnd={() => setCartBump(false)}
							tabIndex={interactive ? 0 : -1}
							aria-label={
								unavailable
									? t['common.temporarilyUnavailable']
									: categoryLocked
										? t['common.purchaseDisabledBadge']
										: t['pdetail.addToCart']
							}
							title={
								unavailable
									? t['common.temporarilyUnavailable']
									: categoryLocked
										? t['common.purchaseDisabledBadge']
										: undefined
							}
							className={`${cartBaseClass} ${cartLookClass}${cartBump ? ' animate-cart-bump' : ''}`}
						>
							<Cart size={24} className="h-4.5 w-4.5 sm:h-6 sm:w-6" />
						</button>
					</div>
				</div>
			</div>
		</div>
	)
})
