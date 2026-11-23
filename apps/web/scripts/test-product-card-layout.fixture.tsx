import { Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { ProductCard } from '../src/components/ProductCard'
import { CountdownTimer } from '../src/components/shared/CountdownTimer'
import { ProductsGrid } from '../src/components/site/products/ProductsGrid'
import { CartComplements } from '../src/components/site/cart/CartComplements'
import { SimilarProducts } from '../src/components/site/product-detail/SimilarProducts'
import { ArticleLocationMap } from '../src/components/site/articles/ArticleLocationMap'
import { ArticleRouteButton } from '../src/components/site/articles/ArticleRouteButton'
import type { Product } from '@sinshin/shared'

declare global {
	interface Window {
		layoutProducts: Product[]
		layoutLang: 'fa' | 'ar'
		layoutAdded: unknown[][]
		layoutEnded: number
		renderLayout: (lang: 'fa' | 'ar', expires?: boolean) => void
		renderNavigation: (origin: { lat: number; lng: number } | null, lang?: 'fa' | 'ar') => void
		layoutGpsCalls: number
	}
}

const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="960"><rect width="640" height="960" fill="#f3a060"/></svg>')}`
const root = createRoot(document.getElementById('root')!)
window.layoutAdded = []
window.layoutEnded = 0
window.layoutGpsCalls = 0
const requestGps = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation)
navigator.geolocation.getCurrentPosition = (...args) => {
	window.layoutGpsCalls++
	requestGps(...args)
}

window.renderNavigation = (origin, lang = 'fa') => {
	window.layoutLang = lang
	document.documentElement.lang = lang
	root.render(<div key={`navigation-${lang}`} id="navigation">
		<ArticleLocationMap lat={35.7} lng={51.4} label="نشانی مقصد سفارش" />
		<div style={{ marginTop: 16 }}><ArticleRouteButton lat={35.7} lng={51.4} origin={origin} /></div>
	</div>)
}

window.renderLayout = (lang, expires = false) => {
	window.layoutLang = lang
	const endsAt = new Date(Date.now() + (expires ? 1400 : 3 * 86400_000 + 3723000)).toISOString()
	const name = lang === 'ar'
		? 'بيتزا خاصة مع الجبن والخضروات الطازجة والصلصة اللذيذة للغاية'
		: 'پیتزای مخصوص با پنیر و سبزیجات تازه و سس ویژه بسیار خوشمزه'
	const description = lang === 'ar'
		? 'وصف طويل للمنتج يحتوي على مكونات متنوعة وطازجة للاستمتاع بوجبة لذيذة في كل الأوقات'
		: 'توضیحات طولانی محصول با مواد اولیه متنوع و تازه برای لذت بردن از یک وعده غذای خوشمزه'
	const makeProduct = (index: number): Product => ({
		id: `layout-${index}` as Product['id'], name: index === 0 ? 'پیتزا' : name,
		description: index === 0 ? '' : description.repeat(3),
		originalPrice: 12345678, finalPrice: index < 2 ? 11111110 : 12345678,
		discountPercentage: index < 2 ? 10 : 0, discountActive: index < 2,
		discountEndsAt: index < 2 ? endsAt : null,
		profileImage: index % 2 === 0 ? image : null, galleryImages: [],
		prepTime: 15, packagingCost: 0, categoryId: 'category' as Product['categoryId'],
		categoryIds: [], ingredients: [], status: 'ACTIVE', sizesEnabled: index === 1,
		sizes: index === 1 ? [
			{ id: 'small' as Product['sizes'][number]['id'], name: 'کوچک', price: 12345678,
				finalPrice: 11111110, discountPercentage: 10, discountActive: true, discountEndsAt: endsAt },
			{ id: 'large' as Product['sizes'][number]['id'], name: 'بزرگ ویژه بسیار پرطرفدار', price: 23456789,
				finalPrice: 23456789, discountPercentage: 0, discountActive: false },
		] : [],
		views: 0, sales: 0, isAvailable: true, purchasable: true, isFeatured: index === 0,
		courierAllowed: true, takeawayAllowed: true, dineInAllowed: true,
	})
	window.layoutProducts = Array.from({ length: 4 }, (_, index) => makeProduct(index))
	document.documentElement.lang = lang
	root.render(<Fragment key={`${lang}-${expires}`}>
		<div id="grid"><ProductsGrid products={window.layoutProducts} hasMore={false} onLoadMore={() => {}} /></div>
		<div id="similar"><SimilarProducts product={{ ...window.layoutProducts[0]!, id: 'anchor' as Product['id'] }} /></div>
		<div id="complements"><CartComplements /></div>
		<div id="preview" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, padding: 8 }}>
			<ProductCard product={window.layoutProducts[0]!} interactive={false} />
			<ProductCard product={{ ...window.layoutProducts[0]!, profileImage: null }} interactive={false} />
		</div>
		<div id="timer-regression"><CountdownTimer endsAt={endsAt} variant="card" onEnd={() => { window.layoutEnded++ }} /></div>
		<div id="box-timer"><CountdownTimer endsAt={endsAt} variant="box" /></div>
	</Fragment>)
}
window.renderLayout('fa')
