// ═══════════════════════════════════════════════════════════════
// stage-68 — sinshin-food-delivery
// مسیر مقصد: packages/shared/src/contracts.ts
// تغییر (F8 اسکن post-s67): NotificationInboxData.ttlDays — عمر صندوق
//        از سرور (NOTIFICATION_TTL_DAYS)؛ کلاینت بج «N روز مانده» را
//        با قرارداد همین پاسخ می‌سازد، نه هاردکدِ موازی.
//
// stage-60 — sinshin-food-delivery
// مسیر مقصد: packages/shared/src/contracts.ts
// تغییر: Category.mainCategoryIds (اشتراک دسته بین چند والد) +
//        Product.categoryIds (M2M محصول↔دسته) +
//        Product.isFeatured / ArticleDto.isFeatured (سنجاق ویژه)
// ═══════════════════════════════════════════════════════════════

// stage-56 — sinshin-food-delivery
// مسیر مقصد: packages/shared/src/contracts.ts
// تغییر: Product.slug + ProductSize.image + UserOrdersData/MyOrdersSort
//        (صفحه‌بندی سروریِ سفارشات من)
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// round-43 — sinshin-food-delivery — فایل 1 از 14
// مسیر مقصد: packages/shared/src/contracts.ts
// وضعیت: جایگزینی کامل فایل موجود
// کامیت پیشنهادی: stage thirty-eight
// ═══════════════════════════════════════════════════════════════

// packages/shared/src/contracts.ts
// قراردادهای API — منبع واحد حقیقت برای هر دو اپ
// ID های پاسخ برنددار — mirror دقیق schema بک‌اند؛ تایپ‌های درخواست
// (چک‌اوت/سبد) استثنا هستند: شکل خام سیم (رارد ۴۷)
// تغییر API → اینجا آپدیت → هر دو طرف type-error می‌گیرند
//
// ─── phase-0: حذف تعریف‌های تکراری ───
// نکته: اینترفیس‌های هم‌نام در TS «مرج» می‌شوند (نه ارور) و نوع
// فرانکن‌شتاین بی‌صدا می‌سازند. تکراری‌ها حذف و مترادف‌ها alias شدند.

// ─── قرارداد تاریخ (رارد ۴۷) ───
// فیلدهای Date در قراردادها «نوع منطقی»‌اند: تولیدکننده‌ی بک‌اند شیء Date
// می‌سازد و سریال‌ساز HTTP آن را روی سیم به رشته‌ی ISO تبدیل می‌کند؛
// مصرف‌کننده‌ی وب با fmt.date (هر دو شکل را می‌فهمد) یا new Date(...) در
// مرز می‌خواند. رشته‌ی ISO مستقیم فقط جایی است که خودِ تولیدکننده
// toISOString زده است (قوانین/درباره/مقالات/گزارشات).

import type {
  AddressId, CampaignId, CategoryId, ConditionId, CourierId, DeviceId,
  MainCategoryId, OrderId, ProductId, SizeId, UserId,
} from './brand'
import type { ContentCollectionIdentity, ContentTranslationState } from './content-translations'

// ═══════════ زبان ═══════════

/** رارد ۴۶ — زبان محتوا (fa پیش‌فرض؛ ar = لایه‌ی دوزبانه‌ی round-34).
 *  قبلاً در web/i18n و api/domain/shared/lang دو کپی مستقل بود؛ حالا منبع واحد. */
export type Lang = 'fa' | 'ar'

// ═══════════ احراز هویت ═══════════

/** رارد ۴۷ — نقش کاربر روی سیم — منبع واحد؛ قبلاً سیم رشته‌ی آزاد بود
 *  و انبار فرانت union محلی داشت. مقادیر مجاز = ستون role دیتابیس. */
export type Role = 'user' | 'admin' | 'admin2'

export interface AuthUser {
  id: UserId
  phone: string
  name: string | null
  role: Role
  referralCode: string | null
  createdAt: Date
  lastLoginAt: Date | null
}

/** round-28 — role حذف شد: چکِ قبل از احراز هویت نباید نقش کاربر را فاش کند؛
 *  نقش فقط در پاسخ تایید (VerifyOtpResponse.user.role) برمی‌گردد. */
export interface CheckPhoneResponse {
  isNewUser: boolean
  needsTerms: boolean
}

export interface RequestOtpResponse {
  sent: boolean
  cooldownSeconds: number
  devCode?: string
}

export interface VerifyOtpResponse {
  accessToken: string
  expiresIn: number
  isNewUser: boolean
  queueCount?: number
  user: AuthUser
  device: { id: DeviceId; name?: string | null }
}

// ═══════════ منو ═══════════

export interface MainCategory {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: MainCategoryId
  name: string
  /** round-34 — نام عربی (NULL = پشتیبان فارسی)؛ فقط ادمین پر می‌کند */
  nameAr?: string | null
  slug: string
  isActive: boolean
  isDefault: boolean
  sortOrder: number
  /**
   * stage-86 — امکان خریدِ محصولاتِ این والد (پیش‌فرض true). خاموش = تب و
   * محصولات می‌مانند ولی «افزودن به سبد خرید» قفل می‌شود (کارت + صفحه‌ی
   * محصول + گارد سبد/چک‌اوت). جداست از isActive (نمایش/پنهان‌شدن تب).
   */
  purchaseEnabled?: boolean
}

export interface Category {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: CategoryId
  mainCategoryId: MainCategoryId
  /**
   * stage-60 — همه‌ی والدهای این دسته (اولیه اول، بعد لینک‌های اضافه از
   * جدول category_mains). دسته‌ی مشترک در تب‌های چند والد دیده می‌شود.
   */
  mainCategoryIds?: MainCategoryId[]
  name: string
  /** round-34 — نام عربی (NULL = پشتیبان فارسی) */
  nameAr?: string | null
  slug: string
  hasSizes: boolean
  sizeNames?: string[] | null
  /** round-34 — قالب نام سایزها به عربی (موازی با sizeNames) */
  sizeNamesAr?: string[] | null
  /**
   * stage-48 — حالت‌های سفارش پایه‌ی محصولاتِ این دسته (مبنا ارث‌بری).
   * مؤثرِ هر محصول = پرچم دسته AND پرچم خود محصول.
   */
  courierEnabled: boolean
  takeawayEnabled: boolean
  dineInEnabled: boolean
  /**
   * stage-86 — امکان خریدِ محصولاتِ این دسته (پیش‌فرض true). مؤثر = این
   * پرچم AND purchaseEnabled والدِ اولیه — سرور در Product.purchasable
   * حساب‌شده می‌دهد. خاموش = دکمه‌ی سبد قفل (کارت + صفحه‌ی محصول).
   */
  purchaseEnabled?: boolean
}

export interface ProductSize {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: SizeId
  name: string
  price: number
  /**
   * stage-47 — تخفیف مستقل این سایز:
   *  • discountPercentage: درصد تنظیم‌شده ادمین (۰ = بدون تخفیف)
   *  • discountActive: آیا الان داخل پنجره‌ی زمانی است؟ (پاسخ سرور)
   *  • finalPrice: قیمت مؤثر همین لحظه = round(price × (۱ − درصد فعال))
   *  • discountStartsAt / discountEndsAt: پنجره (null = بدون محدودیت)
   */
  discountPercentage: number
  discountActive: boolean
  finalPrice: number
  discountStartsAt?: string | null
  discountEndsAt?: string | null
  /** round-34 — نام عربی سایز (فقط پاسخ ادمین؛ NULL = پشتیبان فارسی) */
  nameAr?: string | null
  /**
   * stage-56 — تصویر مستقل این variant/سایز (آدرس آپلودشده؛ null = بدون
   * تصویر → گالری همان تصاویر مشترک محصول). انتخاب سایز → این تصویر اسلاید
   * نخستِ گالری می‌شود و در چیپ سایز بندانگشتی می‌گیرد.
   */
  image?: string | null
}

export interface Product {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: ProductId
  name: string
  /**
   * stage-56 — slug انگلیسیِ سئوپسند برای URL (/products/pepperoni-pizza).
   * null = بدون slug → URL همان UUID قبلی است. لینک‌های sitemap/canonical/
   * کارت‌ها slug را ترجیح می‌دهند؛ GET /menu/products/:id هر دو را می‌پذیرد.
   */
  slug?: string | null
  description: string | null
  originalPrice: number
  finalPrice: number
  discountPercentage: number
  /**
   * stage-47 — تخفیف زمان‌دار محصول (بدون سایز):
   *  • discountActive: تخفیف درصدی همین لحظه فعال است؟ (فارسی/عربی UI بج)
   *  • discountStartsAt / discountEndsAt: پنجره‌ی زمانی (null = همیشه)
   *  • finalPrice: با «درصدِ فعال» محاسبه می‌شود — خارج از پنجره = قیمت پایه
   */
  discountActive?: boolean
  discountStartsAt?: string | null
  discountEndsAt?: string | null
  /** stage-10: هزینه بسته‌بندی هر واحد — فقط DELIVERY/PICKUP.
   *  stage-84 (ترمیم اسکن — دقت متن): این فیلد همان «ستونِ دستی/legacy» است؛
   *  «هزینه‌ی مؤثر» = اگر محصول اقلامِ فعال دارد → جمعِ قیمتِ اقلام (محاسبه‌ی
   *  زنده در checkout/preview از junction)، وگرنه همین ستون. مشتری فقط جمعِ
   *  کل را می‌بیند — این DTO عمومی مقدارِ دستی را می‌دهد (هیچ سطحِ عمومی
   *  هزینه‌ی بسته‌بندی را از این فیلد نمایش نمی‌دهد). */
  packagingCost: number
  /** stage-84 — اقلام بسته‌بندیِ انتخابیِ این محصول (فقط در پاسخِ ادمینِ
   *  جزئیات پر می‌شود؛ فرم ویرایش از همین لیست hydrate می‌شود) */
  packagingItemIds?: string[]
  categoryId: CategoryId
  /**
   * stage-60 — همه‌ی دسته‌های این محصول (دسته‌ی اولیه اول، بعد دسته‌های
   * اضافه از product_categories). فیلتر دسته‌ی فرانت با includes این
   * آرایه کار می‌کند؛ categoryId/حالت‌های سفارش مبنای اولیه می‌مانند.
   */
  categoryIds?: CategoryId[]
  categoryName?: string
  profileImage: string | null
  galleryImages: string[]
  sizesEnabled: boolean
  sizes: ProductSize[]
  ingredients: string[]
  prepTime: number
  views: number
  sales: number
  /**
   * hundred-fifteen (فاز ۳) — امتیاز هوشمند «منتخب»: نمونه‌ی تامپسون از
   * بتای پسینی (EMA ۴۵روزه‌ی بازدید/سبد/فروش + پیشینِ تجربی دو-سطحی)،
   * بازمحاسبه‌ی شبانه‌ی ۰۳:۴۷ در product_ranking. ۰..۱ — مبنای مرتب‌سازی
   * «منتخب» لیست محصول. null = جابِ شبانه هنوز اجرا نشده (نصبِ تازه)
   * یا این مسیر امتیاز نمی‌دهد (مثل مشابه‌ها) — فرانت در سورت به
   * «تهِ کلاسِ موجودی» می‌فرستدش (تخریبِ امن).
   */
  smartScore?: number | null
  /** رتبه‌ی سراسری ۱-مبنا (score نزولی، تای‌بریک id صعودی) — پنل ادمین؛ null مثل smartScore */
  smartRank?: number | null
  status: string
  /**
   * stage-48 — موجودیِ فروش (فعلاً ناموجود = false؛ جدا از status منو).
   * سرور روی هر پاسخ پرش می‌کند (منو/جزئیات/ادمین).
   */
  isAvailable: boolean
  /**
   * stage-86 — «امکان خرید» مؤثر از زنجیره‌ی دسته: purchaseEnabled دسته‌ی
   * اولیه AND والدِ اولیه (سرور روی هر پاسخ عمومی/ادمین پرش می‌کند؛
   * false = دکمه‌ی «افزودن به سبد خرید» قفل — کارت و صفحه‌ی محصول).
   * جداست از isAvailable (موجودی خودِ محصول).
   */
  purchasable?: boolean
  /**
   * stage-60 — پرچم «ویژه/سنجاق»: آیتم علامت‌دار فارغ از فیلتر/دسته/مرتب‌سازی
   * همیشه جزو ۴ آیتم اول لیست فرانت است + پس‌زمینه Aurora. گذر سروری صرف.
   */
  isFeatured?: boolean
  /**
   * stage-101 — انیمیشن پس‌زمینه‌ی «صفحه‌ی اختصاصی این محصول ویژه»:
   * 'shader' | 'sonar' | 'sparks'. NULL = ارث از تنظیم سراسری
   * (settings.featured_animation). فقط با isFeatured معنا دارد.
   */
  featuredAnimation?: string | null
  /** stage-48 — حالت‌های مؤثر سفارش = دسته AND محصول (سروری) */
  courierAllowed: boolean
  takeawayAllowed: boolean
  dineInAllowed: boolean
  /**
   * stage-48 — فقط پاسخ ادمین (adminProductDetails): حالت‌های پایه‌ی دسته
   * برای قفل سوئیچ‌های فرم (دسته خاموش ⇒ محصول نمی‌تواند روشن کند).
   */
  categoryCourierEnabled?: boolean
  categoryTakeawayEnabled?: boolean
  categoryDineInEnabled?: boolean
  /** ═══ round-34 — لایه محتوای دوزبانه (فقط پاسخ ادمین پر می‌کند) ═══ */
  nameAr?: string | null
  descriptionAr?: string | null
  ingredientsAr?: string[] | null
  /** پرچم «ترجمه خودکار» — رارد ۳۵ (مترجم آفلاین) true می‌گذارد؛ ذخیره‌ی دستی ادمین false */
  arAuto?: boolean
}

export interface MainData {
  products: Product[]
  categories: Category[]
}

// ═══════════ hundred-twelve (فاز ۲) — محصولات مشابه ═══════════

/**
 * پاسخ GET /menu/products/:id/similar — توصیه‌ی رفتاری (فاز ۲).
 * products: مشابه‌های محصول به‌ترتیب امتیاز (هم‌بازدید + هم‌خرید؛
 * شبانه از product_similarity). strict = «حالت سختگیرانه» (تصمیمِ
 * سرور): لنگر ناموجود یا خریدش قفل است ⇒ فقط مشابه‌های قابل خرید برگشته‌اند —
 * فرانت با همین پرچم عنوان بلوک را به «جایگزین‌های موجود» می‌برد.
 * null (نه خالی) = خودِ محصول وجود ندارد/غیرفعال است.
 * context=cart uses only co-purchase evidence and excludes the current basket
 * before limiting; strict is always true for this context.
 */
export interface SimilarProductsDto {
  products: Product[]
  strict: boolean
}

// ═══════════ stage-84 — اقلام بسته‌بندی (قیمت سراسری) ═══════════

/**
 * stage-84 — قلمِ بسته‌بندی با قیمتِ سراسری. ادمین‌ها لیست را مدیریت
 * می‌کنند (پنل محصولات)؛ فرمِ محصول اقلام را انتخاب می‌کند و هزینه‌ی
 * مؤثر = جمعِ قیمتِ اقلامِ فعال. مشتری فقط جمعِ کل را می‌بیند.
 */
export interface PackagingItemDto {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: string
  title: string
  /** round-34 — عنوان عربی (NULL = پشتیبان فارسی؛ فقط پنل ادمین) */
  titleAr: string | null
  price: number
  isActive: boolean
  sortOrder: number
}

// ═══════════ stage-86 — وضعیت خریدِ دسته‌بندی‌ها (پنل محصولات) ═══════════

/** والد (تب) — ردیفِ GET /admin/menu/purchase-state */
export interface MainPurchaseStateDto {
  sourceRevision?: string
  id: string
  name: string
  slug: string
  /** نمایش تب در سایت (isActive جدا از امکان خرید) */
  isActive: boolean
  /** امکان خرید محصولات این والد */
  purchaseEnabled: boolean
}

/**
 * زیردسته — گروه‌بندی با mainCategoryId (والدِ اولیه؛ زنجیره‌ی مؤثرِ خرید).
 * GET /admin/menu/purchase-state این‌ها را کنار mains برمی‌گرداند.
 */
export interface CategoryPurchaseStateDto {
  sourceRevision?: string
  id: string
  name: string
  /** والدِ اولیه (گروه‌بندی پنل) */
  mainCategoryId: string
  /** نام والدِ اولیه (نمایش بدون join سمت فرانت) */
  mainName: string
  /** امکان خرید محصولات این دسته (مؤثر = AND با والد) */
  purchaseEnabled: boolean
}

/** پاسخ GET /admin/menu/purchase-state — گارد productsRead */
export interface PurchaseStateDto {
  mains: MainPurchaseStateDto[]
  categories: CategoryPurchaseStateDto[]
}

// ═══════════ سبد ═══════════

/** رارد ۴۷ — شکل خام سیم (شناسه‌های رشته‌ای) — هم‌شکل اسکیمای روت و
 *  کپی سرویس بک‌اند؛ قبلاً برنددار بود و مرز سرور فرانت مجبور به تبدیل نوع بود. */
export interface CartItemInput {
  productId: string
  sizeId?: string | null
  quantity: number
}

export interface CartItemDto {
  id: ProductId
  sizeId: SizeId | null
  sizeName: string | null
  name: string
  profileImage: string | null
  originalPrice: number
  finalPrice: number
  quantity: number
  lineTotal: number
  /** stage-48 — ناموجود: false ⇒ هشدار نارنجی + خارج از جمع + قفل پرداخت */
  available: boolean
  /**
   * stage-86 — دلیل قفل بودن آیتم (فقط وقتی available=false پر می‌شود):
   * 'category' = دسته/والدِ غیرفعال (پیام مخصوص)؛ غایب/'unavailable' =
   * ناموجودی محصول. سبد بر اساس همین، متنِ هشدار را انتخاب می‌کند.
   */
  blockedReason?: 'unavailable' | 'category'
  /** stage-48 — حالت‌های مؤثر سفارش (دسته AND محصول) */
  courierAllowed: boolean
  takeawayAllowed: boolean
  dineInAllowed: boolean
}

export interface CartDetails {
  items: CartItemDto[]
  total: number
}

// ═══════════ آدرس ═══════════

export interface AddressDto {
  id: AddressId
  /** رارد ۴۷ — همیشه روی سیم است (ردیف خام دیتابیس)؛ مالک آدرس = خودِ کاربر */
  userId: UserId
  title: string
  address: string
  lat: number
  lng: number
  createdAt: string
  updatedAt: string
}

// ═══════════ چک‌اوت / سفارش ═══════════

export type DeliveryType = 'DELIVERY' | 'PICKUP' | 'DINE_IN'

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'CONFIRMED'
  | 'ON_THE_WAY'
  | 'DELIVERED'
  | 'CANCELED'

export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED'


export interface OrderBreakdown {
  foodTotal: number
  /** Effective selling-price subtotal eligible for the coupon; absent on historical orders. */
  couponEligibleSubtotal?: number
  discount: number
  walletDeduction: number
  deliveryFee: number
  packagingFee: number
  totalAmount: number
  amountPaidOnline: number
}

export interface CheckoutItemInput {
  productId: string
  sizeId?: string | null
  quantity: number
}

/** رارد ۴۷ — شکل خام سیم: هم‌شکل اسکیمای روت، سرویس بک‌اند و پیلود فرانت؛
 *  optional ها آینه‌ی روت‌اند (PICKUP/DINE_IN آدرس نمی‌فرستند). قبلاً
 *  برنددار بود و پیلود فرانت فیلدهایی را required کرده بود که سیم optional دارد. */
export interface CheckoutInput {
  items: CheckoutItemInput[]
  deliveryType: DeliveryType
  useWallet: boolean
  addressId?: string | null
  customerNote?: string | null
  couponCode?: string | null
  gatewayId?: string | null
}

/**
 * رارد ۴۳ — عمداً با «نوع» تعریف شده نه «اینترفیس»: پاسخ چک‌اوت در
 * جدول تکرارناپذیری مانند رکورد JSON ذخیره می‌شود؛ فقط نوعِ شیء‌محور
 * امضای ایندکس ضمنی دارد و مستقیم قابل انتساب است — اینترفیس نه.
 */
export type CheckoutResult = {
  orderCompleted: boolean
  orderId: string // displayId — قابل‌نمایش، برند ندارد
  requiresPayment: boolean
  paymentUrl?: string
  breakdown: OrderBreakdown
}

// ═══════════ پیش‌نمایش چک‌اوت (رارد ۴۳ — منبع واحد دو طرف) ═══════════

export interface CheckoutPreviewCoupon {
  code: string
  valid: boolean
  discount: number
  eligibleSubtotal?: number
  discountScope?: CouponDiscountScope
  message?: string
}

export interface CheckoutPreviewItem {
  name: string
  sizeName: string | null
  unitPrice: number
  quantity: number
  /** Coupon discount across the complete line. */
  couponDiscountAmount?: number
  /** stage-48 — ناموجود: هشدار نارنجی در چک‌اوت + قفل ثبت */
  available: boolean
  /**
   * stage-86 — دلیل قفل ('category' = دسته/والدِ غیرفعال — پیام مخصوص؛
   * غایب = ناموجودی محصول). چک‌اوت متنِ هشدار را با این انتخاب می‌کند.
   */
  blockedReason?: 'unavailable' | 'category'
  /** stage-48 — حالت‌های مؤثر سفارش (دسته AND محصول) */
  courierAllowed: boolean
  takeawayAllowed: boolean
  dineInAllowed: boolean
}

export type DeliveryQuote =
  | { status: 'ready'; distanceKm: number; radiusKm: number; fee: number }
  | { status: 'fallback'; fee: number }
  | { status: 'address_required' | 'unavailable' | 'no_route'; message: string }

export interface CheckoutPreviewData {
  /** An unresolved previous payment stays linked for review; omitted blocksPayment preserves legacy blocking. */
  paymentRecovery?: { orderId: string; message: string; retryAfterSeconds: number; blocksPayment?: boolean } | null
  breakdown: OrderBreakdown
  /** Server-priced road distance; null for pickup/dine-in. Optional for older servers. */
  deliveryQuote?: DeliveryQuote | null
  items: CheckoutPreviewItem[]
  coupon: CheckoutPreviewCoupon | null
  /**
   *  stage-84 — درگاه‌های پرداختِ فعال (تنظیمات ادمین اصلی). UI چک‌اوت فقط
   *  همین لیست را نشان می‌دهد؛ حالت mock → ['MOCK']. غایب = همه‌ی واقعی‌ها
   *  (پشتیبانِ کلاینت‌های قدیمی).
   */
  gateways?: string[]
  /** stage-84 — رستوران شلوغ است؟ (هشدار/الزامِ یادداشت در سرو در محل) */
  restaurantBusy?: boolean
}

// ═══════════ User Order View (mapOne) ═══════════

export interface UserOrderItem {
  productId: ProductId | null
  sizeId: SizeId | null
  sizeName: string | null
  name: string
  quantity: number
  price: number
  /** Coupon discount across the complete line; absent on older API responses. */
  couponDiscountAmount?: number
}

export interface UserOrder {
  id: string // displayId — ord-xxxxxxxx
  date: Date
  /** stage-102 (ب/پ) — لحظه‌ی تایید سفارش توسط ادمین؛ UI هر دو زمان را
   * کنارِ هم نشان می‌دهد (ثبت + تایید). null = هنوز تایید نشده. */
  confirmedAt: Date | null
  totalAmount: number
  itemCount: number
  address: string | null
  courierName: string | null
  courierPhone: string | null
  status: OrderStatus
  deliveryType: DeliveryType
  items: UserOrderItem[]
  courierLocation?: { lat: number; lng: number } | null
  customerLocation?: { lat: number; lng: number } | null
  referralProfit: number
  userFeedback?: string | null
  customerNote?: string | null
  paymentStatus: string
  /** stage-98 — ضرب‌الاجلِ پنجرهٔ پرداخت (createdAt + PENDING_ORDER_EXPIRY_MINUTES) —
   * فقط برای status='PENDING_PAYMENT'؛ مبنای شمارش‌معکوسِ باکسِ پرداخت مشتری. */
  pendingExpiresAt?: Date | null
  /** Server time when the payment window was read; keeps the countdown independent of the device clock. */
  pendingCheckedAt?: Date | null
  breakdown: OrderBreakdown
  queued: boolean
}

/**
 * stage-56 — مرتب‌سازی سروریِ «سفارشات من» — همان مقادیرِ sort صفحه‌ی
 * داشبورد (کلیدهای i18n موجود)؛ پیش‌فرض newest.
 */
export type MyOrdersSort = 'newest' | 'oldest' | 'expensive' | 'cheap'

/**
 * stage-56 — صفحه‌بندی سروریِ «سفارشات من» (GET /orders?page&limit&sort):
 *  • orders: ردیف‌های همان صفحه (newest اول به‌جز sortهای دیگر)
 *  • total: کل سفارش‌های کاربر (بدون سقف ۲۰۰) — مبنای شمار صفحات
 *  • totalSpent: جمع مبلغ سفارش‌هایِ «واقعاً پرداخت‌شده» (stage-74 —
 *    paymentStatus='SUCCESS' و status<>'CANCELED'؛ قبلاً همه‌ی سفارش‌ها
 *    جمع می‌شدند و پرداختِ لغوشده هم «پرداختی» حساب می‌شد)
 */
export interface UserOrdersData {
  orders: UserOrder[]
  total: number
  totalSpent: number
}

// ═══════════ کیف پول ═══════════

export type WalletTxType = 'DEPOSIT' | 'WITHDRAW'

export interface WalletTransactionDto {
  id: string
  type: WalletTxType
  amount: number
  date: Date
  description: string
  orderId?: string | null // displayId یا null
}

export interface ReferralRowDto {
  id: UserId
  phone: string
  registerDate: Date
  totalOrders: number
  totalSpent: number
  myProfit: number
}

// ═══════════ پروفایل ═══════════

export interface DeviceDto {
  id: DeviceId
  name: string
  platform: string | null
  riskScore: number
  lastActiveAt: Date
  createdAt: Date
  current: boolean
  /** stage-70 — نوع دستگاه: mobile | tablet | desktop | null (دستگاه‌های قدیمی) */
  deviceType?: 'mobile' | 'tablet' | 'desktop' | null
  /** برند قاعده‌مند: apple | samsung | xiaomi | huawei | google | other — دسکتاپ: windows | macos | linux */
  deviceBrand?: string | null
  /** مدل/جزئیات: «A55»، «Redmi Note 10»، «16 Pro»، «iOS 17.5» — null = نامشخص */
  deviceModel?: string | null
}

export interface UserProfileDto {
  id: UserId
  phone: string
  email: string | null
  name: string | null
  walletBalance: number
  referralCode: string | null
  referralLink: string
  referrerCode: string | null
  totalReferralProfit: number
  /** All referred accounts; myReferrals contains at most the 200 most recent. */
  totalReferrals: number
  joinedAt: Date
  devices: DeviceDto[]
  recentOrders: UserOrder[]
  allOrders: UserOrder[]
  addresses: AddressDto[]
  myReferrals: ReferralRowDto[]
  walletTransactions: WalletTransactionDto[]
}

// ═══════════ نظر ═══════════

export type ReviewStatus = 'pending' | 'approved' | 'rejected'

export interface ProductReviewDto {
  id: string
  /** شناسه‌ی UUID سفارش — این اندپوینت عمومی است و خام می‌فرستد؛
   *  نسخه‌ی ادمین (AdminReviewDto) displayId می‌فرستد */
  orderId: OrderId
  productId: ProductId
  /** عمومی همیشه null می‌فرستد (نام نمایشی از firstName/lastName ساخته می‌شود) */
  productName: string | null
  firstName: string | null
  lastName: string | null
  /** ماسک‌شده در اندپوینت عمومی؛ کامل فقط در AdminReviewDto */
  phone: string
  comment: string
  date: Date
  status: ReviewStatus
}

/** رارد ۴۷ — ردیف مودریشن ادمین (GET /admin/reviews) — جدا از نسخه‌ی عمومی:
 *  orderId این‌جا displayId است، productName همیشه پر است و شماره کامل است. */
export interface AdminReviewDto {
  id: string
  orderId: string
  productId: ProductId
  productName: string
  firstName: string | null
  lastName: string | null
  phone: string
  comment: string
  date: Date
  status: ReviewStatus
}

// ═══════════ کوپن‌ها ═══════════

export type CouponConditionMode = 'AND' | 'OR'
export type CouponDiscountScope = 'ALL_PRODUCTS' | 'CATEGORY' | 'PRODUCT'

export type CouponConditionType =
  | 'FIRST_PURCHASE'
  | 'MIN_ORDERS_COUNT'
  | 'MIN_TOTAL_SPEND'
  | 'MIN_PRODUCT_ORDERS'
  | 'MIN_CATEGORY_ORDERS'
  | 'REGISTERED_DAYS_AGO'
  | 'MIN_REFERRALS'
  | 'MIN_REFERRAL_ORDERS'
  | 'MIN_REFERRAL_SPEND'
  | 'ORDERS_IN_LAST_DAYS'

export interface CouponRule {
  type: CouponConditionType
  value: string | number
  quantity?: number
}

// ═══════════ Articles (ادغام دو بخش تکراری — نسخه‌ی کامل) ═══════════

import type { ArticleBlocksDoc } from './blocks'

export interface ArticleSubCategoryDto {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: string
  name: string
  /** round-34 — نام عربی (فقط برای فرم ادمین؛ NULL = پشتیبان فارسی) */
  nameAr?: string | null
  slug: string
}

export interface ArticleCategoryDto {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: string
  name: string
  /** round-34 — نام عربی (فقط برای فرم ادمین؛ NULL = پشتیبان فارسی) */
  nameAr?: string | null
  slug: string
  hasSubCategories: boolean
  /** رارد ۴۷ — همیشه آرایه است (شاید خالی)؛ قبلاً optional بود و با تولیدکننده دریفت داشت */
  subCategories: ArticleSubCategoryDto[]
}

export interface ArticleDto {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: string
  title: string
  excerpt: string
  content: string
  author: string
  profileImage?: string | null
  galleryImages: string[]
  categoryId: string
  subCategoryId?: string | null
  processes: { title: string; items: string[] }[]
  views: number
  status: string
  /** رارد ۴۷ — تولیدکننده همیشه می‌فرستد (toISOString)؛ قبلاً optional بود */
  publishedAt: string
  /** Content modification time; optional while older API responses expire. */
  updatedAt?: string
  /** رارد ۴۷ — دسته/زیردسته ممکن است نباشد: null نه undefined (آینه‌ی تولیدکننده) */
  categorySlug: string | null
  categoryName: string | null
  subCategorySlug: string | null
  subCategoryName: string | null
  /** ═══ round-34 — لایه محتوای دوزبانه (فقط پاسخ ادمین پر می‌کند) ═══ */
  titleAr?: string | null
  excerptAr?: string | null
  contentAr?: string | null
  processesAr?: { title: string; items: string[] }[] | null
  arAuto?: boolean
  /** stage-60 — پرچم «ویژه/سنجاق» مقاله (۴ آیتم اول لیست + Aurora) */
  isFeatured?: boolean
  /**
   * Detail document localized for the requested language with Persian fallback.
   */
  blocks?: ArticleBlocksDoc | null
  /** Raw Arabic document for admin review; separate from the Persian source. */
  blocksAr?: ArticleBlocksDoc | null
}

/**
 * round-17 — آیتم لیست مقالات: ArticleDto بدون content و processes و
 * galleryImages (بارِ سنگینِ متنی). اندپوینت‌های «لیست» این را برمی‌گردانند؛
 * «جزئیات» همان ArticleDto کامل. کامپایلر جابه‌جایی اشتباه را می‌گیرد.
 */
export type ArticleSummaryDto = Omit<
  ArticleDto,
  'content' | 'processes' | 'galleryImages' | 'blocks' | 'blocksAr'
>

// ═══════════ تنظیمات / رستوران ═══════════

/** Regular daily hours in restaurant-local, 24-hour HH:mm format. */
export interface RestaurantHoursDto {
  openingTime: string
  /** A time earlier than openingTime means closing on the following day. */
  closingTime: string
}

/** Minimum trimmed length of a temporary-closure message shown to customers. */
export const TEMPORARY_CLOSE_REASON_MIN_LENGTH = 20

export interface RestaurantStatusDto {
  isOpen: boolean
  temporarilyClosed: boolean
  /** Order payments are paused only while a temporary closure is active. */
  paymentsDisabled: boolean
  temporaryCloseReason: string | null
  /** Optional administrative estimate for reopening after a temporary closure. */
  temporaryReopenTime: string
  /** Saved daily opening time in restaurant-local HH:mm for regular closure notices. */
  nextOpenTime: string
  anyClosed: boolean
  /** stage-84 — وضعیت «شلوغ» (فقط اطلاع‌رسانی؛ سفارش‌دهی آزاد) */
  isBusy: boolean
}

/** Untranslated editing fields are exposed only to restaurant administrators. */
export interface AdminRestaurantStatusDto extends RestaurantStatusDto {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  temporaryCloseReasonAr: string | null
}

// ═══════════ مجوز ثبت‌نام ویژه (stage-79) ═══════════

/** stage-79 — وضعیتِ مؤثر مجوز؛ expired = pendingِ گذشته (محاسبه‌ی سمت سرور در list) */
export type RegistrationPermitStatus = 'pending' | 'used' | 'revoked' | 'expired'

/** stage-79 — ردیف مجوز ثبت‌نام ویژه (کارت تنظیمات — فقط ادمین اصلی) */
export interface RegistrationPermitDto {
  id: string
  phone: string
  status: RegistrationPermitStatus
  note: string | null
  createdBy: string
  createdAt: string
  expiresAt: string
  usedAt: string | null
  /** دستگاهِ مصرف‌کننده (وقتی used) — uuid خام برای نمایش */
  usedDeviceId: string | null
  revokedAt: string | null
}

/** Checkout status keeps temporary closures distinct so only their reason is shown. */
export interface RestaurantStatusDisplay {
  isOpen: boolean
  temporarilyClosed: boolean
  paymentsDisabled: boolean
  /** Regular daily opening time, used for the permanent-closure notices. */
  nextOpenTime: string
  closeReason: string | null
  /** stage-84 — شلوغی (برای هشدارِ زیر باکس توضیحات در سرو در محل) */
  isBusy: boolean
}

// ═══════════ Geo (رارد ۳۷ — قفل جغرافیایی) ═══════════
// رارد ۴۶ — قبلاً geo.service بک‌اند و admin/geoGate فرانت کپی‌های موازی
// داشتند؛ حالا قرارداد واحد (شکل‌ها بایت‌به‌بایت همان قبل — فقط جابه‌جایی تعریف).

/** round-37 — دامنه‌ی ورود کاربران خارج از ایران (وقتی قفلِ فقط ایران خاموش است) */
export type OutsideScope = 'iraq' | 'world'

/** round-37 — حالت نهایی دروازه؛ ترکیب کلید + دامنه برای نمایش/پیام‌ها */
export type GeoAccessMode = 'iran-only' | 'iran-iraq' | 'world'

/** round-37 — پاسخ /geo/gate برای لایه‌ی SSR فرانت (blocked + mode پیام درست) */
export interface GeoGateVerdict {
  blocked: boolean
  mode: GeoAccessMode
}

/** round-37 — وضعیت زنده‌ی دروازه برای کارت تنظیمات (رنج‌ها/منبع/به‌روزرسانی) */
export interface GeoStatusDto {
  enabled: boolean
  /** round-37 — حالت نهایی دروازه برای پنل/پیام‌ها */
  mode: GeoAccessMode
  /** round-37 — دامنه‌ی خارج از ایران ('iraq' | 'world') */
  outsideScope: OutsideScope
  rangesLoaded: boolean
  rangesLoadedAt: string | null
  /** آخرین منبعی که بازه‌ها را داده (برای پنل ادمین) */
  source: string | null
  /** round-37 — آمار به تفکیک کشور */
  iran: { ipv4Prefixes: number; ipv6Prefixes: number }
  iraq: { ipv4Prefixes: number; ipv6Prefixes: number }
  /** فیلدهای قدیمی (سازگاری با مصرف‌کننده‌های قبلی) = آمار ایران */
  ipv4Prefixes: number
  ipv6Prefixes: number
  bypassIps: number
}

// ═══════════ نواحی ارسال ═══════════

/** رارد ۴۶ — ناحیه‌ی ارسال (شعاع + نرخ) — قبلاً سه کپی: سرویس بک‌اند،
 *  لایه‌ی سرور فرانت و رابط کامپوننت مدیر؛ حالا منبع واحد */
export interface DeliveryZone {
  radiusKm: number
  fee: number
}

export interface DeliveryZonesData {
  zones: DeliveryZone[]
  /** Saved outage fee, or the outermost zone's fee until customized. */
  fallbackFee: number | null
  /** round-13 — مبدأ واقعی محاسبه‌ی فاصله (env > تنظیمات > پیش‌فرض) */
  origin?: { lat: number; lng: number }
}

// ═══════════ پرداخت / رابط چک‌اوت ═══════════

// phase-0: قبلاً کپیِ تکراری از CheckoutInput/Result بودند
export type CheckoutRequest = CheckoutInput
export type CheckoutResponse = CheckoutResult

// ═══════════ گالری ═══════════

/** رارد ۴۶ — پهنای تصویر در گرید گالری — قبلاً در تایپ‌های محلی فرانت
 *  و دو امضای درون‌خطی سرور تکرار می‌شد؛ حالا منبع واحد */
export type GallerySpan = 'wide' | 'normal'

export interface GalleryImageDto {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: string
  src: string
  alt: string
  /** round-34 — متن جایگزین عربی (NULL = پشتیبان فارسی) */
  altAr?: string | null
  /** پرچم «ترجمه خودکار» — رارد ۳۵ */
  arAuto?: boolean
  span: GallerySpan
  sortOrder: number
  isActive: boolean
}

// ═══════════ قوانین ═══════════

export interface TermsSection {
  title: string
  items: string[]
}

export interface TermsContentDto {
  id?: string
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  sections: TermsSection[]
  /** round-34 — بندهای عربی (NULL = پشتیبان فارسی)؛ ساختار موازی sections */
  sectionsAr?: TermsSection[] | null
  /** پرچم «ترجمه خودکار» — رارد ۳۵ */
  arAuto?: boolean
  version: number
  updatedAt: string
}

// ═══════════ درباره ═══════════

export interface AboutLocationDto {
  lat: number
  lng: number
  address: string
  addressAr?: string | null
}

export interface AboutContentDto {
  translationState?: ContentTranslationState | null
  sourceRevision?: string
  translationIdentities?: ContentCollectionIdentity[]
  id: number
  heroTitle: string
  heroText: string
  heroGradient: string
  teamTitle: string
  teamGradient: string
  teamAlt: string
  /** ═══ round-34 — لایه محتوای دوزبانه (گرادیانت‌ها ترجمه نمی‌شوند) ═══ */
  heroTitleAr?: string | null
  heroTextAr?: string | null
  teamTitleAr?: string | null
  teamAltAr?: string | null
  /** Additional page sections; Arabic falls back to the Persian document. */
  blocks?: ArticleBlocksDoc | null
  blocksAr?: ArticleBlocksDoc | null
  /** Resolved public destination; admin reads return the stored override. Null resets it to the restaurant setting. */
  location?: AboutLocationDto | null
  /** Admin only: current restaurant destination used when the override is null. */
  defaultLocation?: AboutLocationDto | null
  /** پرچم «ترجمه خودکار» — رارد ۳۵ */
  arAuto?: boolean
  updatedAt: string
}

// ═══════════ کوپن‌ها (ادمین) ═══════════

export interface CouponWithConditionsDto {
  coupon: {
    id: CampaignId
    code: string
    title: string | null
    discountPercentage: number
    conditionMode?: CouponConditionMode
    discountScope?: CouponDiscountScope
    discountCategoryId?: string | null
    discountProductId?: string | null
    maxUses: number
    usedCount: number
    /** stage-66 — سقف مصرف به‌ازای هر کاربر (کوپن عمومی)؛ ۰ = نامحدود */
    maxPerUser: number
    isPublic: boolean
    isActive: boolean
    /** stage-48 — عضویت در فرآیند کرون‌جاب کوپن‌ها (اسکن/یادآور) */
    cronEnabled: boolean
    /** stage-65 — ممنوعیت اعلان انتشار ساخت (true = کوپن بی‌صدا) */
    announceSuppressed: boolean
    startsAt: string
    endsAt: string | null
    /** رارد ۴۷ — همیشه روی سیم است (ردیف خام دیتابیس)؛ قبلاً در قرارداد جا افتاده بود */
    createdAt: string
  }
  conditions: Array<{ id: ConditionId; type: CouponConditionType; params: Record<string, unknown> }>
  /**
   * phase-9: تعداد گیرندگان فعلی — برای عمومی «-» است ولی برای خصوصی
   * شمارش coupon_grants است (خروجی موتور کمپین / اعطای لحظه‌ای).
   */
  recipientsCount: number
}

/** stage-65 — یک مصرف‌کننده‌ی واقعی کوپن (ردیف coupon_redemptions) */
export interface CouponConsumerRow {
  userId: UserId
  name: string | null
  phone: string
  /** شناسه‌ی نمایشی سفارشی که کوپن رویش مصرف شد (ردیف سفارش پاک شده باشد = null) */
  orderDisplayId: string | null
  usedAt: string
}

/** stage-65 — صفحه‌ی مصرف‌کنندگان کوپن — صفحه‌بندی سروری */
export interface CouponConsumersPageDto {
  total: number
  page: number
  limit: number
  rows: Array<CouponConsumerRow>
}

// ═══════════ ادمین: کاربران (ادغام — نسخه‌ی غنی با firstName/lastName) ═══════════

/** رارد ۴۷ — مرتب‌سازی لیست کاربران ادمین — منبع واحد؛ فقط اولین معیار
 *  اعمال می‌شود (رفتار موجود سرویس). قبلاً union محلی سرویس بود. */
export interface AdminUserSort {
  field: 'registeredAt' | 'walletBalance' | 'totalSpent'
  dir: 'asc' | 'desc'
}

export interface AdminUserRow {
  id: UserId
  firstName: string | null
  lastName: string | null
  phone: string
  /** stage-70 — نام نمایشی دستگاه (برند/OS فارسی؛ «—» = بی‌دستگاه) */
  device: string
  status: string
  walletBalance: number
  totalSpent: number
  registeredAt: Date
  /** رارد ۴۳ — همیشه ارسال می‌شود؛ 'admin' → آیکون مسدودسازی در فرانت disable */
  role: string
  /** stage-70 — ساختار خام برای فیلتر/رندر غنی‌تر در کارت «نام دستگاه» */
  deviceType?: 'mobile' | 'tablet' | 'desktop' | null
  deviceBrand?: string | null
  deviceModel?: string | null
}

export interface AdminUsersData {
  users: AdminUserRow[]
  total: number
}

// phase-0: تایپ‌های کمکی چارت — ساختار عوض نشده
// stage-15: معنای بازه‌ها عوض شد (سازندهٔ API):
//   daily  = امروز در ۶ ستونِ ۴ساعته | weekly = هفتهٔ جاری شنبه→جمعه
//   monthly = روزهای ماه شمسیِ جاری | yearly = ۱۲ ماه سال شمسیِ جاری
export interface ChartPoint {
  label: string
  value: number
}

export interface RangeCharts {
  daily: ChartPoint[]
  weekly: ChartPoint[]
  monthly: ChartPoint[]
  yearly: ChartPoint[]
}

export interface AdminUserDetailsDto {
  id: UserId
  phone: string
  referralCode: string | null
  firstName?: string | null
  lastName?: string | null
  name: string | null
  email: string | null
  status: string
  device: string
  registeredAt: Date
  walletBalance: number
  totalSpent: number
  referralsCount: number
  referrerId?: UserId | null
  devices: {
    id: DeviceId
    name: string
    platform: string | null
    lastActiveAt: Date
    isCurrent: boolean
    /** stage-70 — برند/مدل/نوع دستگاه برای ستون «نام دستگاه» */
    deviceType?: 'mobile' | 'tablet' | 'desktop' | null
    deviceBrand?: string | null
    deviceModel?: string | null
  }[]
  orders: { id: string; date: Date; amount: number; status: string; addressId: AddressId | null }[]
  referrals: { id: UserId; phone: string; registeredAt: Date; totalOrders: number; orderIds?: string[] }[]
  addresses: { id: AddressId; address: string; lat: number; lng: number; orderCount: number }[]
  logs: { id: string; type: string; action: string; timestamp: Date }[]
  chartData: RangeCharts
}

// ═══════════ ادمین: نشست‌ها / ادمین‌های۲ / پیک‌ها / زنده ═══════════

export interface AdminSessionDto {
  loginAt: Date
  logoutAt: Date | null
  wasActive: boolean
}

export interface SubAdminPermissionsDto {
  productsRead: boolean
  productsWrite: boolean
  usersRead: boolean
  usersWrite: boolean
  couriersRead: boolean
  couriersWrite: boolean
  mainCategoriesRead: boolean
  mainCategoriesWrite: boolean
  orderDetailsRead: boolean
  canToggleTemporaryClose: boolean
  canEditPackagingFee: boolean
  /** stage-15 — نام واقعی روی سیم (قبلاً scopeHall/scopeTakeaway بود که API هرگز نمی‌فرستاد) */
  hall: boolean
  takeaway: boolean
  /** stage-48 — مشاهده تاریخچه‌ی نوتیفیکیشن‌ها (پیش‌فرضِ افزودن: true) */
  notificationsRead: boolean
  /** stage-48 — ارسال نوتیفیکیشن عمومی (پیش‌فرضِ افزودن: false) */
  notificationsSend: boolean
  /** stage-48 — موجود/ناموجود کردن محصولات (پیش‌فرضِ افزودن: true) */
  productsAvailability: boolean
  /** stage-82 — مشاهده پنل مقالات (پیش‌فرضِ افزودن: true) */
  articlesRead: boolean
  /** stage-82 — ایجاد/ویرایش مقاله با صفحه‌ساز (پیش‌فرضِ افزودن: false — فقط با مجوز صریح ادمین اصلی) */
  articlesWrite: boolean
  /** stage-84 — اعلام وضعیت «شلوغ» رستوران (پیش‌فرضِ افزودن: false) */
  canAnnounceBusy: boolean
  /** جستجو/ثبت/انتخاب چاپگر شبکه و چاپ مستقیم فاکتور (پیش‌فرضِ
   *  افزودن: false — مجوزِ اختصاصی؛ ادمین۲ بدونِ آن فقط لیست/وضعیت می‌بیند و
   *  چاپ با دیالوگِ مرورگر می‌رود) */
  printingManage: boolean
}

/** رارد ۴۷ — بدنه‌ی PATCH دسترسی‌ها — به‌روزرسانی جزئی: همه‌ی کلیدها اختیاری.
 *  پاسخ GET همیشه همه‌ی کلیدها را پر می‌فرستد (نسخه‌ی Dto کامل)؛ قبلاً
 *  یک تایپ هم شکلِ درخواست و هم پاسخ بود و مصرف‌کننده مجبور به دفاع ?? false بود. */
export type SubAdminPermissionsPatch = Partial<SubAdminPermissionsDto>

// ═══════════ stage-88 — پل چاپِ سرور (چاپگرهای شبکهٔ ESC/POS روی 9100) ═══════════

/** یک چاپگرِ ثبت‌شدهٔ شبکه — وضعیت = آخرین probeِ سرور (زنده در پاسخِ لیست) */
export interface PrinterDto {
  id: string
  name: string
  host: string
  port: number
  /** عرضِ سرِ چاپ در dot — ۵۷۶ (کاغذ ۸۰mm) یا ۳۸۴ (۵۸mm) */
  widthDots: number
  autoCut: boolean
  status: 'online' | 'offline' | 'unknown'
  statusDetail: string | null
  lastStatusAt: string | null
}

/** تخصیصِ هر نوع فاکتور به چاپگر — null یعنی دیالوگِ مرورگر (پشتیبان) */
export interface InvoicePrinterAssignmentDto {
  sales: string | null
  kitchen: string | null
}

/** نتیجهٔ اسکنِ زیرشبکه — میزبان‌هایی که پورتِ چاپ دارند */
export interface PrinterDiscoveryDto {
  host: string
  port: number
}

/**
 * stage-89 (P1) — گزارشِ «مسیرِ واقعیِ شبکهٔ چاپگر»: زیرشبکه‌های واقعیِ سرور
 * (با ماسکِ خودِ کارت)، جایِ IP هر چاپگر نسبت به آن‌ها، حالتِ استقرار و
 * راهنمایِ فارسی — تا VPS-بیرون-از-رستوران دیگر شبیهِ «چاپگرِ خراب» نشود.
 */
export interface PrinterNetworkReportDto {
  serverSubnets: Array<{ name: string; ip: string; cidr: string }>
  envScanCidrs: string[]
  /** empty = چاپگری ثبت نشده · lan = همه داخلِ زیرشبکه‌های سرور · remote = مسیرِ شبکه باید بررسی/حل شود */
  deploymentMode: 'lan' | 'remote' | 'empty'
  guidance: string[]
  printers: Array<{
    id: string
    name: string
    host: string
    ip: string | null
    ipKind:
      | 'privatelan'
      | 'loopback'
      | 'linklocal'
      | 'cgnat'
      | 'multicast'
      | 'broadcast'
      | 'public'
      | 'unknown'
    inServerSubnet: boolean
    status: 'online' | 'offline' | 'unknown'
  }>
}

export interface SubAdminRecordDto {
  userId: UserId
  phone: string
  firstName: string | null
  lastName: string | null
  isActive: boolean
  ordersConfirmed: number
  permissions: SubAdminPermissionsDto
  /** فقط در detail پر می‌شود — لیست برای سبکی [] برمی‌گرداند */
  sessions: AdminSessionDto[]
  /** stage-15: ادمینی که هنوز لاگین نکرده → null (کلاینت «—» نشان دهد) */
  lastActivity: Date | null
}

// ═══════════ stage-48 — تاریخچه‌ی ارسال نوتیفیکیشن (پنل ادمین/ادمین۲) ═══════════

export interface NotificationLogDto {
  id: string
  type: string
  title: string
  body: string
  url: string | null
  audience: number
  /** admin | admin2 | system */
  senderRole: string
  senderName: string | null
  createdAt: Date
}

export interface NotificationHistoryData {
  items: NotificationLogDto[]
  total: number
}

// ═══════════ stage-67 — صندوق اعلان‌های کاربر (پروفایل) ═══════════

/**
 * یک اعلانِ صندوق درون‌بری کاربر — GET /notifications.
 * stage-67: TTL هفت‌روزه — هر اعلان ۷ روز از لحظه‌ی ایجاد (createdAt)
 * در «صندوق اعلان‌ها» باقی می‌ماند و بعدش خودکار حذف می‌شود
 * (تصمیم کارفرما «الف»)؛ سرور فقط ردیف‌های همان بازه را برمی‌گرداند.
 */
export interface NotificationInboxItemDto {
  id: string
  /** coupon | coupon_nudge | broadcast | system | product_discount */
  type: string
  title: string
  body: string
  /** مقصد کلیک — مسیر داخلی سایت (مثلاً /products) */
  url: string | null
  data: Record<string, unknown>
  createdAt: Date
  readAt: Date | null
}

/**
 * پاسخ GET /notifications — ۳۰ اعلانِ آخرِ ۷ روز اخیر + بج خوانده‌نشده.
 * stage-68 (F8): ttlDays هم از سرور می‌آید (همان NOTIFICATION_TTL_DAYS
 * سرویس) تا کلاینت بج «N روز مانده» را بدون هاردکدِ موازی رندر کند.
 */
export interface NotificationInboxData {
  items: NotificationInboxItemDto[]
  unread: number
  /** عمر صندوق به روز — قرارداد TTL با سرویس (stage-68) */
  ttlDays: number
}

export interface CourierOptionDto {
  id: CourierId
  name: string
  phone: string
}

export interface CourierDeliveryDto {
  id: string
  /** Public order display ID used by order-detail routes. */
  orderId: string
  addressSnapshot: string
  deliveredAt: Date
  amount: number
}

export interface CourierTripDto {
  id: string
  startedAt: Date
  completedAt: Date | null
  deliveries: CourierDeliveryDto[]
}

export interface CourierDetailDto {
  courier: { id: string; name: string; phone: string }
  trips: CourierTripDto[]
  totalDeliveries: number
  totalAmount: number
  chartData: RangeCharts
}

/** رارد ۴۷ — ردیف لیست پیک‌ها (GET /admin/couriers) — createdAt همیشه روی
 *  سیم است؛ کپی محلی فرانت آن را جا انداخته بود. trips زیرمجموعه‌ی سیم است. */
export interface CourierListRowDto {
  id: string
  name: string
  phone: string
  isActive: boolean
  createdAt: Date
  trips: CourierTripDto[]
  /** Complete totals for the selected range; trips contains recent previews. */
  totalTrips?: number
  totalDeliveries?: number
  totalAmount?: number
}

export interface Admin2SessionDto {
  isAdmin2LoggedIn: boolean
  admin: {
    userId: UserId
    firstName: string | null
    lastName: string | null
    permissions: SubAdminPermissionsDto
  } | null
  queueCount?: number
}

export interface LiveOrderDto {
  id: string
  userPhone: string
  userName: string
  amount: number
  date: Date
  status: string
  deliveryType: string
  customerNote: string | null
  noteSeen: boolean
  confirmedBy: UserId | null
  /** stage-102 (پ) — لحظه‌ی تایید سفارش توسط ادمین (null = تاییدنشده/ردیف قدیمی) */
  confirmedAt: Date | null
  confirmedByName: string | null
  courierId: string | null
  courierName: string | null
  courierPhone: string | null
  courierArrivedAt: Date | null
  courierSecurityEnabled: boolean
  internalNote: string | null
}

/**
 * round-29 — جزئیات کامل سفارش برای صفحه‌ی /admin/orders/$orderId
 * (GET /live/orders/:id). breakdown از LiveOrderDto حذف شد (round-28 آن را از
 * لیست زنده برداشت؛ لیست داغ نیازی به آن ندارد) و به همین DTO جزئیات آمد.
 * items/breakdown همان قرارداد invoiceForStaff است.
 */
export interface LiveOrderDetailDto extends LiveOrderDto {
  address: string | null
  items: { name: string; sizeName: string | null; quantity: number; price: number; couponDiscountAmount?: number }[]
  breakdown: OrderBreakdown
}

export interface LiveOrdersDataDto {
  orders: LiveOrderDto[]
  total: number
}

export interface Admin2StatsDto {
  totalOrders: number
  totalAmount: number
  chartData: RangeCharts
  recentOrders: Admin2RecentOrderRowDto[]
}

/** رارد ۴۷ — ردیف سفارش اخیر داشبورد ادمین۲ — فقط پنج فیلد؛ قبلاً به‌اشتباه
 *  LiveOrderDto کامل اعلام می‌شد (تولیدکننده فقط ۴ فیلد می‌فرستاد) و userName
 *  در رابط کاربری خالی رندر می‌شد — تولیدکننده حالا userName هم می‌فرستد. */
export interface Admin2RecentOrderRowDto {
  id: string
  userName: string
  amount: number
  date: Date
  status: string
}

// ═══════════ ادمین: سفارشات (ادغام) ═══════════

/** رارد ۴۷ — از «OrderRow» تغییر نام کرد: ردیف خام دیتابیس هم‌نام بود و
 *  معنای id فرق می‌کرد (اینجا id = displayId قابل‌نمایش، آنجا UUID) — هم‌نامیِ
 *  دو نوع ناهم‌معنا خطر ادغامِ بی‌صدا داشت. */
export interface AdminOrderRowDto {
  id: string
  userPhone: string
  userName: string
  amount: number
  date: Date
  status: string
  customerNote?: string | null
  confirmedByName?: string | null
  courierName?: string | null
}

export interface AdminOrdersData {
  orders: AdminOrderRowDto[]
  total: number
}

// ═══════════ ادمین: فاکتور پرسنلی (فاکتور چاپی — round-12) ═══════════

/** رارد ۴۶ — قرارداد GET /live/orders/:id/invoice — قبلاً فقط در server/admin
 *  فرانت تعریف شده بود و خروجی invoiceForStaff بک‌اند بی‌نام بود؛ حالا منبع واحد */
export interface StaffInvoiceItem {
  name: string
  sizeName: string | null
  quantity: number
  price: number
  couponDiscountAmount?: number
}

export interface StaffInvoice {
  orderId: string
  date: Date
  status: string
  userName: string | null
  userPhone: string | null
  deliveryType: DeliveryType
  address: string | null
  customerNote: string | null
  courierId: string | null
  courierName: string | null
  courierPhone: string | null
  courierSecurityEnabled: boolean
  /** round-14 — یادداشت ادمین تاییدکننده + پرچم چاپ آن در فاکتور فروش (بیرون‌بر) */
  internalNote: string | null
  internalNotePrint: boolean
  items: StaffInvoiceItem[]
  breakdown: OrderBreakdown
}

// ═══════════ ادمین: آمار داشبورد ═══════════

export interface AdminStatsDto {
  totalUsers: number
  activeUsers: number
  totalRevenue: number
  totalOrders: number
  /** stage-15: چارت‌ها سمت API با buildRangeCharts ساخته می‌شوند */
  chartData: RangeCharts
  recentOrders: { id: string; user: string; amount: number; status: string; date: Date }[]
  latestUsers: { id: UserId; phone: string; name: string; device: string; registeredAt: Date }[]
}

// ═══════════ ادمین: گزارشات (stage-10 — باکس گزارشات داشبورد) ═══════════

/** رارد ۴۶ — قرارداد موتور گزارشات — قبلاً report-query.service بک‌اند و
 *  server/reports فرانت دو نام‌گذاری موازی داشتند؛ حالا منبع واحد.
 *  یک اندپوینت، هفت نوع گزارش — orders/admin2/couriers/coupons/users/user/audit */
export type AdminReportType =
  | 'orders'
  | 'admin2'
  | 'couriers'
  | 'coupons'
  | 'users'
  | 'user'
  | 'audit'

export interface AdminReportQuery {
  type: AdminReportType
  /** ISO میلادی (فرانت شمسی را تبدیل می‌کند) */
  from?: string | null
  to?: string | null
  status?: string | null
  deliveryType?: string | null
  adminUserId?: string | null
  courierId?: string | null
  phone?: string | null
}

/** قرارداد مشترک همه‌ی گزارش‌ها — رشته‌ای و آماده‌ی رندر/چاپ */
export interface AdminReportResult {
  title: string
  subtitle: string
  generatedAt: string
  stats: { label: string; value: string }[]
  tables: { title: string; head: string[]; rows: string[][] }[]
}

// ═══════════ round-18: مانیتورینگ — GET /api/health/metrics (ادمین اصلی) ═══════════
// منبع واحد قرارداد: API سریال می‌کند، وب رندر می‌کند (هم‌الگوی بقیه‌ی Dtoها).

/** فرآیند — لحظه‌ای، از memoryUsage + نمونه‌گیر تاخیر حلقهٔ رویداد */
export interface ProcessMetricsDto {
  rssMB: number
  heapUsedMB: number
  heapTotalMB: number
  externalMB: number
  /** میلین‌ثانیه — تاخیر صف‌شدن setImmediate؛ بالا = حلقهٔ رویداد بلاک است */
  eventLoopLagMs: number
}

/** HTTP — شمارندهٔ سلسله‌مرحله‌ای + صدک‌های تاخیر پاسخ */
export interface HttpMetricsDto {
  totalRequests: number
  /** فقط 5xx */
  totalErrors: number
  requestsLast1m: number
  requestsLast5m: number
  errorsLast1m: number
  errorsLast5m: number
  /** null = هنوز نمونه‌ای ثبت نشده */
  latencyMs: { p50: number; p95: number; max: number } | null
}

/** وابستگی‌ها — همان سه چکِ /health به‌علاوهٔ اندازه‌گیری تاخیر */
export interface DepsMetricsDto {
  database: { ok: boolean; latencyMs: number }
  redis: { ok: boolean; latencyMs: number }
  uploads: {
    ok: boolean
    /** null = پوشه در دسترس نیست */
    files: number | null
    totalMB: number | null
    /** به سقف شمارش رسید — مجموع واقعی کمی بیشتر است */
    capped: boolean
  }
}

export interface SseMetricsDto {
  channels: number
  subscribers: number
}

/** آخرین اجرای یک کار زمان‌بندی‌شده — از JobRunRegistry */
export interface JobRunDto {
  name: string
  kind: 'daily' | 'interval'
  /** روزانه «HH:MM» (تهران) | بازه‌ای «every Ns» */
  schedule: string
  lastStartedAt: string | null
  lastDurationMs: number | null
  lastOk: boolean | null
  lastError: string | null
  runningNow: boolean
  runCount: number
  failureCount: number
}

export interface SystemMetricsDto {
  status: 'ok' | 'degraded'
  env: string
  uptimeSeconds: number
  /** ISO — لحظهٔ تولید اسنپ‌شات */
  generatedAt: string
  process: ProcessMetricsDto
  http: HttpMetricsDto
  deps: DepsMetricsDto
  sse: SseMetricsDto
  /** مرتب بر اساس نام */
  jobs: JobRunDto[]
}

// ═══════════ round-35 — Auto-Translation (مترجم آفلاین NLLB) ═══════════

/** نوع موجودیت قابل‌ترجمه — کلید صف translation_jobs */
export type TranslationEntityType =
  | 'productSize'
  | 'packagingItem'
  | 'temporaryClose'
  | 'product'
  | 'mainCategory'
  | 'category'
  | 'article'
  | 'articleCategory'
  | 'articleSubCategory'
  | 'gallery'
  | 'terms'
  | 'about'

/** وضعیت کار صف ترجمه */
export type TranslationJobStatus = 'pending' | 'running' | 'done' | 'failed'

/** یک کار صف ترجمه — GET /admin/translate/jobs */
export interface TranslationJobDto {
  id: string
  entityType: TranslationEntityType
  entityId: string
  status: TranslationJobStatus
  attempts: number
  maxAttempts: number
  lastError: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

/** وضعیت صف + شمار رکوردهای فاقد ترجمه — GET /admin/translate/status */
export interface TranslationStatusDto {
  queue: { pending: number; running: number; done: number; failed: number }
  /** تعداد رکورد هر نوع که «حداقل یک» فیلد عربی‌شان خالی است (کاندیدای bulk) */
  missing: Partial<Record<TranslationEntityType, number>>
  /** مترجم آفلاین در دسترس است؟ (کش سلامت ~۳۰ ثانیه) */
  translatorUp: boolean
  /** نام مدل مترجم — از /health کانتینر */
  translatorModel: string
  /** ISO — آخرین کار تمام‌شده */
  lastFinishedAt: string | null
}

/** پاسخ POST /admin/translate/preview — پیشنهاد ماشینی برای پر کردن فرم (بدون نوشتن DB) */
export interface TranslationPreviewResult {
  translations: string[]
}
