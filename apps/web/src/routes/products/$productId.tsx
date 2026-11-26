// ═══════════════════════════════════════════════════════════════
// stage-56 — sinshin-food-delivery — فایل 1 از 5
// مسیر مقصد: apps/web/src/routes/products/$productId.tsx
// تغییر: URL سئو با slug (لودر: نظرات با UUID حل‌شده + canonical/hreflang
//        با slug) و تصویر مستقل هر سایز = اسلاید نخست گالری
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// round-39 — sinshin-food-delivery — فایل 4 از 5
// مسیر مقصد: apps/web/src/routes/products/$productId.tsx
// وضعیت: جایگزینی کامل فایل موجود
// کامیت پیشنهادی: stage thirty-five
// ═══════════════════════════════════════════════════════════════

// src/routes/products/$productId.tsx

import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { ChevronRight } from 'reicon-react'
import { Gallery } from '#/components/Gallery'
import { ProductDetailSkeleton } from '#/components/LoadingSkeletons'
import { RouteError, RouteNotFound } from '#/components/shared/RouteFallbacks'
// stage-100 — دیسپچر انیمیشن: ادمین اصلی یکی از سه انیمیشن (shader پیش‌فرض /
// sonar / sparks) را انتخاب می‌کند — ShaderBackground جای مستقیمش را داد
import { FeaturedPageBackground } from '#/components/site/product-detail/FeaturedPageBackground'
import { ProductInfo } from '#/components/site/product-detail/ProductInfo'
import { ProductIngredients } from '#/components/site/product-detail/ProductIngredients'
import { ProductMobileBar } from '#/components/site/product-detail/ProductMobileBar'
import { ProductOrderModes } from '#/components/site/product-detail/ProductOrderModes'
import { ProductPriceBox } from '#/components/site/product-detail/ProductPriceBox'
import { ProductReviews } from '#/components/site/product-detail/ProductReviews'
import { ProductSizeSelector } from '#/components/site/product-detail/ProductSizeSelector'
import { useProductPage } from '#/hooks/site/useProductPage'
import { useBack } from '#/hooks/useBack'
import { useI18n } from '#/i18n'
import { SEO } from '#/i18n/seo'
// hundred-eleven — بیکن بازدید (فقط مرورگر؛ دداپ/شمارش سمت سرور)
import { trackProductView } from '#/lib/product-stats-beacon'
// hundred-twelve (فاز ۲) — بلوک «محصولات مشابه» پایین صفحه
import { SimilarProducts } from '#/components/site/product-detail/SimilarProducts'
import {
        alternateLinks,
        headLang,
        langUrl,
        localizedFor,
        productJsonLd,
        withBrand,
} from '#/lib/seo'
import { absoluteUrl, DEFAULT_OG_IMAGE } from '#/lib/site'
import type { Product } from '#/server/products'
import { productByIdOptions, productReviewsOptions } from '#/utils/queryOptions'

export const Route = createFileRoute('/products/$productId')({
        component: ProductDetailPage,

        loader: async ({ context, params }) => {
                // stage-56 — پارامتر مسیر UUID یا slug سئویی است که سرور هر دو را
                // می‌پذیرد؛ اما نظرات باید با UUID حل‌شدهٔ محصول بیایند چون
                // endpoint نظرات slug نمی‌فهمد → اول محصول، بعد نظرات (دیگر موازی نیست).
                const product = await context.queryClient.query(
                        productByIdOptions(params.productId),
                )
                if (!product) {
                        throw notFound()
                }
                // stage-56 — prefetch نظرات با UUID حل‌شده (کامپوننت همین کش را
                // می‌خواند). خطا = بدون نظر — صفحه نمی‌شکند (fail-soft قبلی).
                await context.queryClient
                        .query(productReviewsOptions(product.id))
                        .catch(() => undefined)
                return product
        },

        pendingComponent: ProductDetailSkeleton,
        errorComponent: RouteError,
        notFoundComponent: RouteNotFound,

        // رارد ۳۸ — سئوی داینامیک دوزبانه: نام/توضیح عربی با پشتیبان فارسی
        // (قرارداد COALESCE رارد ۳۴)، canonical واریانت زبان، هر سه hreflang،
        // و JSON-LD (Product + BreadcrumbList) با کلید بومی 'script:ld+json'
        // مستقیماً در head — اسکیپ \u003c توسط خود روتر انجام می‌شود.
        head: ({ matches, loaderData }) => {
                const lang = headLang(matches)
                if (!loaderData) {
                        return { meta: [{ title: SEO[lang].notFoundProduct.title }, { name: 'robots', content: 'noindex, follow' }] }
                }
                const ogImage = absoluteUrl(loaderData.profileImage) ?? DEFAULT_OG_IMAGE
                const name = localizedFor(lang, loaderData.nameAr, loaderData.name)
                const description = localizedFor(
                        lang,
                        loaderData.descriptionAr,
                        loaderData.description,
                )
                // stage-56 — URL سئو: slug اگر باشد وگرنه UUID (null = بدون slug)
                const productPath = loaderData.slug || loaderData.id
                const canonical = langUrl(`/products/${productPath}`, lang)
                const title = withBrand(name, lang)
                return {
                        meta: [
                                { title },
                                { name: 'description', content: description },
                                { property: 'og:title', content: title },
                                { property: 'og:description', content: description },
                                { property: 'og:type', content: 'product' },
                                { property: 'og:url', content: canonical },
                                { property: 'og:image', content: ogImage },
                                { property: 'og:image:alt', content: name },
                                { name: 'twitter:card', content: 'summary_large_image' },
                                { name: 'twitter:image', content: ogImage },
                                { name: 'twitter:image:alt', content: name },
                                { name: 'twitter:title', content: title },
                                { name: 'twitter:description', content: description },
                                { 'script:ld+json': productJsonLd(loaderData, lang) },
                        ],
                        links: [
                                { rel: 'canonical', href: canonical },
                                ...alternateLinks(`/products/${productPath}`),
                        ],
                }
        },
})

function ProductDetailPage() {
        const loadedProduct = Route.useLoaderData()
        const { productId } = Route.useParams()
        const { data: product = loadedProduct } = useQuery(
                productByIdOptions(productId),
        )
        if (!product) return <RouteNotFound />
        return <ProductDetailContent key={product.id} product={product} />
}

function ProductDetailContent({ product }: { product: Product }) {
        const back = useBack('/products')
        const page = useProductPage(product)
        const { t } = useI18n()

        // hundred-eleven (فاز ۱) — بازدید صفحه‌ی محصول: یک‌بار به‌ازای مانتِ
        // هر محصول (نه هر رندر)؛ فقط در مرورگر. رفرش‌ها سمت سرور دداپ
        // می‌شوند (کوکی vid + ردیس ۲۴h) — این‌جا فقط رویداد می‌رود.
        useEffect(() => {
                trackProductView(product.id)
        }, [product.id])

        const galleryImages = product.galleryImages?.length
                ? product.galleryImages
                : [
                                'from-blue-400 to-purple-500',
                                'from-green-400 to-teal-500',
                                'from-orange-400 to-red-500',
                        ]

        // stage-56 — تصویر مستقل سایزِ انتخاب‌شده (variant): اسلاید نخست گالری؛
        // null = سایز تصویر خود را ندارد → گالری همان تصاویر مشترک محصول
        const leadImage = page.selectedSize?.image ?? null

        const { data: reviews } = useQuery(productReviewsOptions(product.id))

        // رارد ۳۸ — JSON-LD (Product + BreadcrumbList) به head منتقل شد:
        // دوزبانه (بومی‌سازی‌شده) و با اسکیپ بومی روتر — این کامپوننت فقط UI است.

        // stage-78 — محصول ویژه (ویژه‌سازی ادمین اصلی): پس‌زمینه‌ی متحرک
        // در پسِ محتوا (fixed z-0). محتوا «relative» می‌شود تا در ترتیبِ نقاشی
        // بالای بوم بیفتد — بدون z-index (بدون ساخت stacking-context؛ z ایندکس‌های
        // فرزندانِ ثابت مثل نوار موبایل z-50 در کانتکست ریشه می‌مانند و تغییری نمی‌کنند)
        const isFeatured = product.isFeatured === true
        // stage-101 — انیمیشن «اختصاصی همین محصول» (انتخاب ادمین در فرم محصول،
        // همان‌جا که ویژه کرده). NULL = ارث از تنظیم سراسری؛ ناشناخته = همان NULL
        const productAnimation = product.featuredAnimation
        const perProductAnimation =
                productAnimation === 'sonar' ||
                productAnimation === 'sparks' ||
                productAnimation === 'shader'
                        ? productAnimation
                        : undefined

        return (
                <>
                        {/* stage-100 — دیسپچر: انیمیشن انتخابی ادمین اصلی (پیش‌فرض = shader)
                            stage-101 — مقدار اختصاصی محصول مقدم است؛ غایب = تنظیم سراسری */}
                        {isFeatured ? (
                                <FeaturedPageBackground animation={perProductAnimation} />
                        ) : null}

                        <div className="relative py-10 px-4 max-w-6xl mx-auto pb-32 lg:pb-10">
                                <button
                                        type="button"
                                        onClick={back}
                                        className="flex items-center cursor-pointer gap-2 text-gray-600 dark:text-gray-300 hover:text-primary dark:hover:text-dark-primary transition mb-8 font-DanaMedium w-fit"
                                >
                                        <ChevronRight size={20} />
                                        {t['common.back']}
                                </button>

                                <div className="grid grid-cols-1 lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr] lg:gap-x-12">
                                        <ProductInfo product={product} />
                                        <div className="min-w-0 flex flex-col lg:col-start-1 lg:row-start-3">
                                                {page.hasSizes && (
                                                        <ProductSizeSelector
                                                                sizes={product.sizes}
                                                                selectedSizeId={page.selectedSizeId}
                                                                onSelect={page.handleSelectSize}
                                                        />
                                                )}
                                                <ProductPriceBox
                                                        totalPrice={page.totalPrice}
                                                        originalTotal={page.originalTotal}
                                                        hasDiscount={page.hasDiscount}
                                                        quantity={page.quantity}
                                                        discountEndsAt={page.discountEndsAt}
                                                        onCountdownEnd={page.handleCountdownEnd}
                                                        isAvailable={page.isAvailable}
                                                        purchasable={page.purchasable}
                                                        onIncrement={page.handleIncrement}
                                                        onDecrement={page.handleDecrement}
                                                        onAddToCart={page.handleAddToCart}
                                                />
                                        </div>

                                        <div className="min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-3 lg:pt-14">
                                                <Gallery images={galleryImages} leadImage={leadImage} zoomable />
                                        </div>
                                        <ProductOrderModes product={product} />
                                </div>

                                <ProductIngredients ingredients={product.ingredients || []} />

                                {/* hundred-twelve (فاز ۲) — مشابه‌های رفتاری؛ بعد از
                                    محتویات (پایانِ «این» محصول) و قبل از نظرات */}
                                <SimilarProducts product={product} />

                                <ProductReviews
                                        reviews={(reviews ?? []).map((r) => ({
                                                ...r,
                                                productName: r.productName ?? '',
                                        }))}
                                />

                                <ProductMobileBar
                                        totalPrice={page.totalPrice}
                                        originalTotal={page.originalTotal}
                                        hasDiscount={page.hasDiscount}
                                        quantity={page.quantity}
                                        discountEndsAt={page.discountEndsAt}
                                        onCountdownEnd={page.handleCountdownEnd}
                                        isAvailable={page.isAvailable}
                                        purchasable={page.purchasable}
                                        onIncrement={page.handleIncrement}
                                        onDecrement={page.handleDecrement}
                                        onAddToCart={page.handleAddToCart}
                                />
                        </div>
                </>
        )
}
