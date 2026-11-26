import { memo } from 'react'
import { Clock, Eye } from 'reicon-react'
import { tpl, useI18n } from '#/i18n'
import type { Product } from '#/server/products'

interface ProductInfoProps {
	product: Product
}

// فقط با تغییر محصول رندر می‌شه
// رارد ۳۲ — «آماده‌سازی در {n} دقیقه» با ارقام زبان فعال
export const ProductInfo = memo(function ProductInfo({
	product,
}: ProductInfoProps) {
	const { t, fmt } = useI18n()

	return (
		<div className="min-w-0 flex flex-col">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
				<span className="min-w-0 max-w-full [overflow-wrap:anywhere] px-3 py-1 rounded-full bg-primary/10 dark:bg-dark-primary/10 text-primary dark:text-dark-primary text-xs font-DanaDemiBold">
					{product.categoryName || t['pdetail.category']}
				</span>
				<span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 font-DanaMedium">
					<Clock size={14} className="shrink-0" aria-hidden="true" />
					{tpl(t['pdetail.prepTime'], { n: fmt.num(product.prepTime) })}
				</span>
				{/* hundred-eleven (فاز ۱) — بازدید واقعی (نه seed): فقط
				    وقتی دیده شده باشد نمایش داده می‌شود تا ردیفِ
				    «۰ بازدید» برای محصول تازه ناخوشایند باشد */}
				{(product.views ?? 0) > 0 && (
					<span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 font-DanaMedium">
						<Eye size={14} className="shrink-0" aria-hidden="true" />
						{tpl(t['pdetail.views'], { n: fmt.num(product.views) })}
					</span>
				)}
			</div>

			<h1 className="[overflow-wrap:anywhere] font-MorabbaBold text-3xl md:text-4xl text-gray-900 dark:text-white mb-6">
				{product.name}
			</h1>

			<p className="[overflow-wrap:anywhere] text-base text-gray-600 font-DanaMedium dark:text-gray-300 mb-6 leading-relaxed">
				{product.description}
			</p>
		</div>
	)
})
