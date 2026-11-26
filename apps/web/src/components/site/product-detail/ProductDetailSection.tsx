import type { ReactNode } from 'react'

export function ProductDetailSection({ title, children, className = '' }: {
	title: string
	children: ReactNode
	className?: string
}) {
	return (
		<section className={`min-w-0 bg-white dark:bg-[#2a1015] p-6 rounded-2xl border border-gray-300 dark:border-[#3a151c] shadow-sm ${className}`}>
			<h2 className="font-DanaDemiBold text-xl text-gray-800 dark:text-white mb-4 pb-4 border-b border-gray-100 dark:border-white/5">
				{title}
			</h2>
			{children}
		</section>
	)
}
