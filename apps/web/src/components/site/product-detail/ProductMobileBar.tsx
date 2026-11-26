// ═══════════════════════════════════════════════════════════════
// stage-55 — sinshin-food-delivery
// مسیر مقصد: apps/web/src/components/site/product-detail/ProductMobileBar.tsx
// وضعیت: ویرایش فایل موجود (چهار تغییر نقطه‌ای)
// تغییر: pb-safe برای home indicator + bump دکمه‌ی سبد + فونت DanaBold
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// stage-48 — sinshin-food-delivery
// مسیر مقصد: apps/web/src/components/site/product-detail/ProductMobileBar.tsx
// وضعیت: جایگزینی کامل فایل موجود
// تغییر: ناموجود → دکمه‌ی سبد قفل + هشدار نارنجی در نوار
// ═══════════════════════════════════════════════════════════════

// src/components/site/product-detail/ProductMobileBar.tsx
import { memo, useState } from 'react'
import { BoxRemove, Cart } from 'reicon-react'
import { CountdownTimer } from '#/components/shared/CountdownTimer'
import { useI18n } from '#/i18n'

interface ProductMobileBarProps {
	totalPrice: number
	originalTotal: number
	hasDiscount: boolean
	quantity: number
	/** stage-47 — ISO پایان پنجره‌ی تخفیف فعال (null = بدون شمارنده) */
	discountEndsAt?: string | null
	/** stage-47 — انقضای شمارنده → والد قیمت را بازمحاسبه می‌کند */
	onCountdownEnd?: () => void
	/** stage-48 — موجودی فروش (false = قفل + هشدار) */
	isAvailable?: boolean
	/** stage-86 — امکان خرید زنجیره‌ی دسته (false = قفل + هشدارِ مخصوص) */
	purchasable?: boolean
	onIncrement: () => void
	onDecrement: () => void
	onAddToCart: () => void
}

// نوار قیمت فیکس موبایل
export const ProductMobileBar = memo(function ProductMobileBar({
	totalPrice,
	originalTotal,
	hasDiscount,
	quantity,
	discountEndsAt,
	onCountdownEnd,
	isAvailable = true,
	purchasable = true,
	onIncrement,
	onDecrement,
	onAddToCart,
}: ProductMobileBarProps) {
	const { t, fmt } = useI18n()
	// stage-55 — bump لمسی دکمه‌ی افزودن به سبد (CSS-only — animate-cart-bump)
	const [bump, setBump] = useState(false)
	// stage-86 — قفلِ نهایی: ناموجودی یا دسته‌ی خریدِغیرفعال
	const buyLocked = !isAvailable || purchasable === false

	// stage-55 — ارتفاع ناحیه‌ی امن آیفون (home indicator)
	return (
		<div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 pt-4 px-4 pb-safe bg-white dark:bg-[#1a0a0e] border-t border-gray-200 dark:border-[#3a151c] shadow-[0_-4px_15px_rgba(0,0,0,0.05)]">
			<div className="flex items-center justify-between gap-3">
				<div className="flex flex-col min-w-0">
					{hasDiscount && (
						<span className="text-xs text-gray-400 line-through font-DanaRegular leading-none mb-1">
							{fmt.price(originalTotal)}
						</span>
					)}
					<div className="flex items-baseline gap-1">
						<span className="font-MorabbaBold text-xl text-primary dark:text-dark-primary">
							{fmt.price(totalPrice)}
						</span>
						<span className="text-[10px] text-gray-500 dark:text-gray-400 font-DanaMedium">
							{t['common.toman']}
						</span>
					</div>
					{/* stage-47 — شمارنده‌ی معکوس (فشرده) در نوار موبایل */}
					{discountEndsAt && (
						<div className="mt-1.5">
							<CountdownTimer
								endsAt={discountEndsAt}
								onEnd={onCountdownEnd}
								variant="mobile"
							/>
						</div>
					)}
				</div>

				<div className="flex items-center gap-2 shrink-0">
					<div className="flex items-center gap-1 bg-gray-100 dark:bg-[#2a1015] rounded-xl p-1">
						<button
							type="button"
							onClick={onIncrement}
							className="w-8 h-8 flex items-center justify-center rounded-lg bg-white dark:bg-[#1a0a0e] text-gray-600 dark:text-gray-300 font-DanaDemiBold cursor-pointer"
						>
							+
						</button>
						<span className="font-DanaDemiBold text-base text-gray-800 dark:text-white w-6 text-center">
							{fmt.num(quantity)}
						</span>
						<button
							type="button"
							onClick={onDecrement}
							className="w-8 h-8 flex items-center justify-center rounded-lg bg-white dark:bg-[#1a0a0e] text-gray-600 dark:text-gray-300 font-DanaDemiBold cursor-pointer"
						>
							-
						</button>
					</div>
					<button
						type="button"
						onClick={() => {
							// stage-55 — bump لمسی: پایان انیمیشن استیت را صفر می‌کند (CSS-only)
							onAddToCart()
							setBump(true)
						}}
						disabled={buyLocked}
						onAnimationEnd={() => setBump(false)}
						aria-label={
							isAvailable
								? purchasable
									? t['pdetail.addToCart']
									: t['common.purchaseDisabledBadge']
								: t['common.temporarilyUnavailable']
						}
						className={`flex items-center justify-center p-3 rounded-xl transition ${
							buyLocked
								? 'bg-gray-200 dark:bg-[#3a151c] text-gray-400 dark:text-gray-500 cursor-not-allowed'
								: 'bg-primary dark:bg-dark-primary text-white shadow-sm cursor-pointer'
						}${bump ? ' animate-cart-bump' : ''}`}
					>
						<Cart size={24} />
					</button>
				</div>
			</div>

			{/* stage-48 — هشدار نارنجی ناموجودی در نوار موبایل
                            stage-86 — دسته‌ی خریدِغیرفعال: همان قالب با متنِ مخصوص */}
			{buyLocked && (
				<div className="flex items-center gap-2 mt-2 p-2 rounded-xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20">
					<BoxRemove size={16} className="text-orange-500 shrink-0" />
					<p className="text-[11px] text-orange-600 dark:text-orange-400 font-DanaMedium leading-relaxed">
						{isAvailable
							? t['pdetail.categoryDisabledNotice']
							: t['pdetail.unavailableNotice']}
					</p>
				</div>
			)}
		</div>
	)
})
