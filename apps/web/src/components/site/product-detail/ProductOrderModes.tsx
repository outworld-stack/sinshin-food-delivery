import { memo } from 'react'
import { Bag, Bicycle, Chair } from 'reicon-react'
import { useI18n } from '#/i18n'
import type { Product } from '#/server/products'
import { ProductDetailSection } from './ProductDetailSection'

export const ProductOrderModes = memo(function ProductOrderModes({ product }: { product: Product }) {
	const { t } = useI18n()
	// stage-48 — حالت‌های مؤثر (سروری = دسته AND محصول؛ نیامد = مجاز)
	const modes = [
		{
			ok: product.courierAllowed !== false,
			icon: Bicycle,
			title: t['common.courierBadge'],
			desc: t['pdetail.courierDesc'],
		},
		{
			ok: product.takeawayAllowed !== false,
			icon: Bag,
			title: t['common.takeawayBadge'],
			desc: t['pdetail.takeawayDesc'],
		},
		{
			ok: product.dineInAllowed !== false,
			icon: Chair,
			title: t['common.dineInBadge'],
			desc: t['pdetail.dineInDesc'],
		},
	]

	return (
		<ProductDetailSection title={t['pdetail.orderModesTitle']} className="lg:col-start-1 lg:row-start-2 lg:mb-8">
			<ul className="grid grid-cols-1 sm:grid-cols-3 gap-4">
				{modes.map(({ ok, icon: Icon, title, desc }) => (
					<li
						key={title}
						className="flex flex-col gap-1.5"
					>
						<span
							className={`flex items-center gap-1.5 ${
								ok
									? 'text-green-600 dark:text-green-400'
									: 'text-red-500 dark:text-red-400'
							}`}
						>
							<Icon size={18} aria-hidden="true" className="shrink-0" />
							<span className="text-sm font-DanaDemiBold">
								{title}
								{ok && <span className="sr-only"> — {t['pdetail.modeAvailable']}</span>}
							</span>
						</span>
						<p className="text-xs leading-relaxed text-gray-600 dark:text-gray-300">
							{ok ? desc : t['pdetail.modeRestricted']}
						</p>
					</li>
				))}
			</ul>
		</ProductDetailSection>
	)
})
