// ═══════════════════════════════════════════════════════════════
// stage-55 — sinshin-food-delivery
// مسیر مقصد: apps/api/src/domain/live/live.service.ts
// وضعیت: جایگزینی کامل فایل موجود
// تغییر: ماسک شماره‌ی مشتری (userPhone/userName) در نمای زنده و آمار
//        داشبورد ادمین۲ — PII خام دیگر به پنل سطح ۲ نمی‌رسد
// ═══════════════════════════════════════════════════════════════
//src/domain/live/live.service.ts
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { buildRangeCharts, currentPeriodStart } from "#/domain/shared/charts";
import { maskPhone } from "#/domain/shared/pg";
import type { Db } from "#/infra/db/client";
import {
	admin2Profiles,
	couriers,
	orderItems,
	orders,
	users,
	type OrderRow,
} from "#/infra/db/schema";
import type { AppConfig } from "#/infra/config/env";
import { Err } from "#/domain/shared/errors";
import type { Admin2Service } from "#/domain/admin2/admin2.service";
import type { SseHub } from "#/infra/realtime/sse-hub";
import { asCourierId, asUserId, type CourierId } from "#/domain/shared/brand";
import { requireOrder } from '#/domain/order/order-lookup'
import { activeCourierExists } from '#/domain/courier/courier-availability'


export interface LiveOrderView {
	id: string;
	userPhone: string;
	userName: string;
	amount: number;
	date: Date;
	/** stage-102 (پ) — لحظه‌ی تایید سفارش توسط ادمین (null = تاییدنشده/قدیمی) */
	confirmedAt: Date | null;
	status: string;
	/** رنگ پنل: DELIVERY=آبی | PICKUP=بنفش | DINE_IN=سبز — فرانت بر اساس deliveryType */
	deliveryType: string;
	customerNote: string | null;
	noteSeen: boolean;
	confirmedBy: string | null;
	confirmedByName: string | null;
	courierId: string | null;
	courierName: string | null;
	courierPhone: string | null;
	courierArrivedAt: Date | null;
	courierSecurityEnabled: boolean;
	internalNote: string | null;
}

// رارد ۴۷ — createdAt از نمای زنده حذف شد: هیچ مصرف‌کننده‌ای در فرانت
// نمی‌خواندش (نمای زنده تاریخش را از date می‌گیرد) و قرارداد LiveOrderDto
// آن را اعلام نکرده بود — سیم حالا آینه‌ی قرارداد است.

/**
 * پنل سفارشات زنده — چند ادمین۲ هم‌زمان.
 * «صف» = PAID بدون confirmedBy — هر ادمین داخل حوزه خودش می‌بیند.
 * مالکیت با تایید — confirmedBy.
 */
export class LiveService {
	// رارد M7 — کش ۱.۵ ثانیه‌ای per-viewer: پنل با پولِ ۲.۵s همه‌چیز را
	// رفرش می‌کند و چند ادمین هم‌زمان یعنی همان کوئری‌ها در ثانیه‌ی تکراری.
	// confirm/reassign کش را فوراً بی‌اعتبار می‌کنند.
	private readonly liveOrdersCache = new Map<
		string,
		{ at: number; value: { orders: LiveOrderView[]; total: number } }
	>();

	private liveOrdersCacheInvalidate(): void {
		this.liveOrdersCache.clear();
	}

	constructor(
		private readonly deps: {
			db: Db;
			config: AppConfig;
			admin2: Admin2Service;
			hub: SseHub;
		},
	) {}

	/**
	 * round-13 — لیست زنده، نقش‌آگاه:
	 *  • ادمین۲: صفِ حوزه خودش + CONFIRMED/ON_THE_WAY های خودش
	 *  • ادمین اصلی: کل صف (هر دو حوزه) + همهٔ سفارشات CONFIRMED/ON_THE_WAY
	 *    (نظارت کامل — می‌تواند پیک سفارشِ تاییدشده‌ی ادمین۲ را هم عوض کند)
	 */
	async liveOrders(
		adminUserId: string,
		viewerRole: string,
	): Promise<{ orders: LiveOrderView[]; total: number }> {

		const isMainAdmin = viewerRole === "admin";
		const scope = isMainAdmin
			? { hall: true, takeaway: true }
			: await this.deps.admin2.scopeOf(adminUserId);
		if (!scope) {
			return { orders: [], total: 0 };
		}
		// Scope changes must take effect even while the order cache is warm.
		// Removing queue access still leaves this administrator's confirmed orders visible.
		const cacheKey = `${adminUserId}:${viewerRole}:${scope.hall}:${scope.takeaway}`;
		const hit = this.liveOrdersCache.get(cacheKey);
		if (hit && Date.now() - hit.at < 1_500) return hit.value;

		// PAID (صفِ حوزه) ∪ CONFIRMED/ON_THE_WAY — ادمین اصلی: مالِ همه، ادمین۲: مالِ خودش
		const scopeSql =
			scope.hall && scope.takeaway
				? sql`true`
				: scope.hall
					? eq(orders.deliveryType, "DINE_IN")
					: scope.takeaway
						? sql`${orders.deliveryType} in ('DELIVERY', 'PICKUP')`
						: sql`false`;
		const ownershipSql = isMainAdmin
			? sql`true`
			: eq(orders.confirmedBy, adminUserId);

		const rows = await this.deps.db
			.select({ o: orders, buyer: users })
			.from(orders)
			.innerJoin(users, eq(users.id, orders.userId))
			.where(
				sql`(${orders.status} = 'PAID' and ${orders.confirmedBy} is null and ${scopeSql})
	    or (${ownershipSql} and ${orders.status} in ('CONFIRMED', 'ON_THE_WAY'))`,
			)
			.orderBy(desc(orders.createdAt))
			.limit(200);

		const result = {
			orders: await this.toViews(rows),
			total: rows.length,
			};
		if (this.liveOrdersCache.size > 200) this.liveOrdersCache.clear()
		this.liveOrdersCache.set(cacheKey, { at: Date.now(), value: result })
		return result
		}

	/** آمار داشبورد ادمین۲ — فقط سفارشات خودش */
	async admin2Stats(adminUserId: string) {
		const mine = and(
			eq(orders.confirmedBy, adminUserId),
			sql`${orders.status} in ('CONFIRMED', 'ON_THE_WAY', 'DELIVERED')`,
		);

		// round-16 — تجمیع در SQL: قبلاً «کل» تاریخچهٔ تأییدهای ادمین
		// بارگذاری و در JS جمع می‌شد (ردیف‌ها هر روز برای همیشه رشد می‌کردند).
		// نمودار هم فقط بازهٔ جاری (کران سال/هفتهٔ شمسی) را می‌خواند.
		const [agg, recentOrders, chartRows] = await Promise.all([
			this.deps.db
				.select({
					count: sql<number>`count(*)::int`,
					sum: sql<number>`coalesce(sum(${orders.totalAmount}), 0)::bigint`,
				})
				.from(orders)
				.where(mine)
				.then((r) => r[0]),
			// رارد ۴۷ — userName اضافه شد: قرارداد قبلاً LiveOrderDto کامل قائل
			// بود ولی سیم فقط ۴ فیلد می‌فرستاد و نام در داشبورد خالی می‌افتاد؛
			// حالا ردیف نازک قرارداد با همان منطق نامِ toViews پر می‌شود.
			this.deps.db
				.select({
					id: orders.displayId,
					userName: sql<string>`coalesce(nullif(trim(${users.name}), ''), ${users.phone})`,
					amount: orders.totalAmount,
					date: orders.createdAt,
					status: orders.status,
				})
				.from(orders)
				.innerJoin(users, eq(users.id, orders.userId))
				.where(mine)
				.orderBy(desc(orders.createdAt))
				.limit(5),
			this.deps.db
				.select({ date: orders.createdAt, value: orders.totalAmount })
				.from(orders)
				.where(and(mine, gte(orders.createdAt, currentPeriodStart()))),
		]);

		return {
			totalOrders: agg?.count ?? 0,
			totalAmount: Number(agg?.sum ?? 0),
			recentOrders: recentOrders.map(maskRecentUserName),
			// ⬅ phase-3: نمودار از دادهٔ واقعی — مبلغ سفارشات تأییدشدهٔ خودم
			chartData: buildRangeCharts(chartRows),
		};
	}

	/** دیدن نکته‌ی مشتری — قبل از اجازه‌ی تایید (قرارداد فرانت) */
	async viewNote(
		adminUserId: string,
		viewerRole: string,
		displayId: string,
	): Promise<{ note: string | null }> {
		const row = await this.mustGet(displayId);

		// امن-۳: مالک یا سفارشِ صف داخل scope — همان چشمی‌ که liveOrders می‌بیند.
		// قبلاً هر ادمین۲ نکته‌ی هر سفارشی را باز کرده و noteSeen ست می‌کرد.
		// round-13: ادمین اصلی از بالاتر رد می‌شود (نظارت کامل).
		if (viewerRole !== "admin") {
			await this.assertViewable(adminUserId, row);
		}

		const note = row.customerNote;
		await this.deps.db
			.update(orders)
			.set({ noteSeen: true, updatedAt: new Date() })
			.where(eq(orders.id, row.id));
		await this.deps.admin2.log(adminUserId, "NOTE_SEEN", displayId, {});
		await this.deps.admin2.touchActivity(adminUserId);
		this.liveOrdersCacheInvalidate();
		// پنل‌های دیگر هم ببینند noteSeen شد — refresh
		this.deps.hub.publish("orders:new", {
			event: "order-updated",
			data: { id: displayId },
		});
		return { note };
	}

	/**
	 * تایید سفارش — قلب پنل:
	 *  - نکته‌ی دیده‌نشده → رد
	 *  - PAID + داخل scope → CONFIRMED + مالکیت + پیک (فقط DELIVERY) + صف چاپ
	 *  - round-13: ادمین اصلی = حوزه‌ی کامل (سالن + بیرون‌بر)
	 */
	async confirmOrder(
		adminUserId: string,
		viewerRole: string,
		displayId: string,
		input: {
			courierId?: string | null;
			courierNote?: string | null;
			notePrintOnInvoice?: boolean;
			securityEnabled?: boolean;
		},
	): Promise<{ success: boolean; message?: string }> {
		const row = await this.mustGet(displayId);

		// حوزه قبل از status — پیام درست برای ادمینِ خارج از حوزه
		if (viewerRole !== "admin") {
			const scope = await this.deps.admin2.scopeOf(adminUserId);
			if (!scope) return { success: false, message: "دسترسی scope ندارید" };
			const inScope =
				(scope.hall && row.deliveryType === "DINE_IN") ||
				(scope.takeaway &&
					(row.deliveryType === "DELIVERY" || row.deliveryType === "PICKUP"));
			if (!inScope)
				return { success: false, message: "این سفارش خارج از حوزه‌ی شماست" };
		}

		if (row.status !== "PAID" || row.confirmedBy !== null) {
			return { success: false, message: "این سفارش قابل تایید نیست" };
		}
		if (row.customerNote && !row.noteSeen) {
			return { success: false, message: "ابتدا نکته مشتری را ببینید و تیک بزنید" };
		}

		let courierId: CourierId | null = null;
		if (row.deliveryType === "DELIVERY" && input.courierId) {
			const courier = await this.deps.db.query.couriers.findFirst({
				where: and(eq(couriers.id, asCourierId(input.courierId)), eq(couriers.isActive, true)),
			});
			if (!courier) return { success: false, message: "پیک یافت نشد" };
			courierId = courier.id;
		}
		if (row.deliveryType === "DELIVERY" && input.securityEnabled && !courierId) {
			return { success: false, message: "برای اسکن امن، ابتدا پیک را انتخاب کنید" };
		}

		const [updated] = await this.deps.db
			.update(orders)
			.set({
				status: "CONFIRMED",
				confirmedBy: adminUserId,
				// stage-102 (پ) — لحظه‌ی تایید، همان تراکنش: مبنای نمایش
				// «ساعت تایید» در صفحه‌ی سفارش‌ی مشتری و پنل ادمین.
				confirmedAt: new Date(),
				// round-26 — پیک فقط برای «ارسال پیک»: متغیرِ اعتبارسنجی‌شده‌ی
				// بالا نوشته می‌شود (غیر DELIVERY همیشه null است)، نه input خام.
				// قبلاً courierId خام ذخیره می‌شد → پیک روی سرو در محل /
				// تحویل حضوری هم می‌نشست.
				courierId,
				// امنیت QR هم فقط برای سفارش پیک معنا دارد
				courierSecurityEnabled:
					row.deliveryType === "DELIVERY"
						? (input.securityEnabled ?? false)
						: false,
				internalNote: input.courierNote?.slice(0, 300) ?? null,
				// round-14 — انتخاب چاپ‌کننده: یادداشت روی فاکتور فروش (بیرون‌بر) چاپ شود؟
				internalNotePrint:
					(input.courierNote ?? "").trim().length > 0 &&
					input.notePrintOnInvoice === true,
				updatedAt: new Date(),
			})
			.where(and(
				eq(orders.id, row.id),
				eq(orders.status, "PAID"),
				isNull(orders.confirmedBy),
				courierId ? activeCourierExists(courierId) : undefined,
			))
			.returning();
		if (!updated)
			return {
				success: false,
				message: courierId
					? "وضعیت سفارش یا پیک تغییر کرده است؛ انتخاب پیک را دوباره بررسی کنید"
					: "سفارش هم‌زمان توسط ادمین دیگری تایید شد",
			};

		// آمار + رویداد
		await this.deps.db.execute(sql`
      update admin2_profiles set orders_confirmed = orders_confirmed + 1
      where user_id = ${adminUserId}
    `);
		await this.deps.admin2.log(adminUserId, "ORDER_CONFIRM", displayId, {
			courierId,
			securityEnabled: input.securityEnabled ?? false,
		});
		await this.deps.admin2.touchActivity(adminUserId);

		this.liveOrdersCacheInvalidate(); // رارد M7
		// پنل‌های همه‌ی ادمین‌های دیگر — سفارش از صف رفت
		this.deps.hub.publish("orders:new", {
			event: "order-confirmed",
			data: { id: displayId, by: adminUserId },
		});
		return { success: true };
	}

	/**
	 * تغییر/تخصیص پیک — فقط CONFIRMED و فقط تا قبل از رسیدن پیک.
	 * round-13: ادمین اصلی مالکیت را رد نمی‌کند — می‌تواند پیک سفارشِ
	 * تاییدشده‌ی هر ادمین۲ را هم عوض کند (نظارت کامل).
	 */
	async reassignCourier(
		adminUserId: string,
		viewerRole: string,
		displayId: string,
		newCourierId: string | null,
	): Promise<{ success: boolean; message?: string }> {
		const row = await this.mustGet(displayId);
		// امن-۳: فقط سفارش خودِ ادمین — قبلاً هر ادمین۲ می‌توانست پیکِ
		// سفارش CONFIRMED شده‌ی ادمین دیگر را عوض کند
		if (viewerRole !== "admin" && row.confirmedBy !== adminUserId) {
			return { success: false, message: "این سفارش به شما تعلق ندارد" };
		}
		if (row.status !== "CONFIRMED") {
			return { success: false, message: "وضعیت سفارش اجازه تغییر پیک نمی‌دهد" };
		}
		if (row.courierArrivedAt) {
			return {
				success: false,
				message: "پیک به مغازه رسیده — امکان تغییر نیست",
			};
		}
		if (row.deliveryType !== "DELIVERY") {
			return { success: false, message: "این سفارش ارسال با پیک ندارد" };
		}
		if (!newCourierId && row.courierSecurityEnabled) {
			return { success: false, message: "سفارش دارای اسکن امن باید پیک مشخص داشته باشد" };
		}

		if (newCourierId) {
			const courier = await this.deps.db.query.couriers.findFirst({
				where: and(eq(couriers.id, asCourierId(newCourierId)), eq(couriers.isActive, true)),
			});
			if (!courier) return { success: false, message: "پیک یافت نشد" };
		}

		const [updated] = await this.deps.db
			.update(orders)
			.set({
				courierId: newCourierId ? asCourierId(newCourierId) : null,
				courierLocation: null,
				updatedAt: new Date(),
			})
			.where(and(
				eq(orders.id, row.id),
				eq(orders.status, "CONFIRMED"),
				eq(orders.deliveryType, "DELIVERY"),
				isNull(orders.courierArrivedAt),
				row.courierId ? eq(orders.courierId, row.courierId) : isNull(orders.courierId),
				eq(orders.courierSecurityEnabled, row.courierSecurityEnabled),
				viewerRole === "admin" ? undefined : eq(orders.confirmedBy, adminUserId),
				newCourierId ? activeCourierExists(asCourierId(newCourierId)) : undefined,
			))
			.returning({ id: orders.id });
		if (!updated) return { success: false, message: "وضعیت سفارش یا پیک تغییر کرده است؛ انتخاب پیک را دوباره بررسی کنید" };
		await this.deps.admin2.log(adminUserId, "COURIER_REASSIGN", displayId, {
			newCourierId,
		});
		await this.deps.admin2.touchActivity(adminUserId);
		this.liveOrdersCacheInvalidate(); // رارد M7
		this.deps.hub.publish("orders:new", {
			event: "order-updated",
			data: { id: displayId },
		});
		return { success: true };
	}

	/** گزینه‌های پیک برای مودال تخصیص */
	async courierOptions(): Promise<
		Array<{ id: string; name: string; phone: string }>
	> {
		return this.deps.db
			.select({ id: couriers.id, name: couriers.name, phone: couriers.phone })
			.from(couriers)
			.where(eq(couriers.isActive, true));
	}

	/**
	 * جزئیات سفارش — نقش‌محور: ادمین۲ فقط سفارش خودش/صف.
	 * round-29 — اقلام + ریز فاکتور + آدرس برگشت؛ قبلاً فقط LiveOrderView بود و
	 * بعد از حذف breakdown از لیست زنده (round-28) صفحه‌ی جزئیات ریز فاکتور نداشت؛
	 * لیست اقلام را هم هرگز نداشت. شکل اقلام/breakdown همان قرارداد invoiceForStaff است.
	 */
	async orderDetail(
		viewerUserId: string,
		viewerRole: string,
		displayId: string,
	) {
		const row = await this.assertOrderViewable(viewerUserId, viewerRole, displayId);
		const buyer = (
			await this.deps.db.select().from(users).where(eq(users.id, row.userId))
		)[0]!;

		const items = await this.deps.db
			.select()
			.from(orderItems)
			.where(eq(orderItems.orderId, row.id));

		const base = (await this.toViews([{ o: row, buyer }], {
			// stage-102 (ج) — صفحه‌ی مخصوص سفارش = نمای عملیاتی (هم‌ردیف‌ فاکتور‌
			// stage-91): شماره‌ی کامل مشتری + نام‌ کامل‌ ثبت‌شده. لیست‌ زنده ماسک می‌ماند.
			maskPhones: false,
		}))[0]!;
		return {
			...base,
			address: row.addressSnapshot,
			items: items.map((i) => ({
				name: i.name,
				sizeName: i.sizeName,
				quantity: i.quantity,
				price: i.unitPrice,
				couponDiscountAmount: i.couponDiscountAmount,
			})),
			breakdown: row.breakdown,
		};
	}

	/** Apply the same staff ownership/scope rule to detail and invoice endpoints. */
	async assertOrderViewable(viewerUserId: string, viewerRole: string, displayId: string): Promise<OrderRow> {
		if (viewerRole !== "admin" && viewerRole !== "admin2") throw Err.forbidden();
		const row = await this.mustGet(displayId);
		if (viewerRole === "admin2") await this.assertViewable(viewerUserId, row);
		return row;
	}

	// ── داخلی ──

	/**
	 * امن-۳ — اجازه‌ی دیدن/باز کردن یک سفارش برای ادمین۲:
	 *  مالک (confirmedBy = خودش، هر وضعیتی) یا سفارشِ صفِ PAID داخل scope.
	 * همان قاعده‌ی liveOrders؛ ادمین اصلی (role=admin) از مسیر بالاتر رد می‌شود.
	 */
	private async assertViewable(
		adminUserId: string,
		row: OrderRow,
	): Promise<void> {
		if (row.confirmedBy === adminUserId) return;
		if (row.status === "PAID" && row.confirmedBy === null) {
			const scope = await this.deps.admin2.scopeOf(adminUserId);
			const inScope =
				!!scope &&
				((scope.hall && row.deliveryType === "DINE_IN") ||
					(scope.takeaway &&
						(row.deliveryType === "DELIVERY" ||
							row.deliveryType === "PICKUP")));
			if (inScope) return;
			throw Err.forbidden("این سفارش خارج از حوزه‌ی شماست");
		}
		throw Err.forbidden("این سفارش به شما تعلق ندارد");
	}

	private async mustGet(displayId: string): Promise<OrderRow> {
		// رارد ۴۸ — همان order-lookup مشترک (قبلاً کپی محلی همین منطق بود)
		return requireOrder(this.deps.db, displayId);
	}

	/**
	 * phase-5 — batch view: قبلاً هر سفارش ۲ کوئری مجزا می‌زد (پیک + پروفایل)
	 * → با ۲۰۰ سفارش = تا ۴۰۰ کوئری در هر pollِ ۲.۵ ثانیه‌ای، روی pool با max=10!
	 * حالا: ۲ کوئری inArray + دو Map.
	 */
	private async toViews(
		rows: Array<{ o: OrderRow; buyer: typeof users.$inferSelect }>,
		// stage-102 (ج) — ماسک‌ شماره‌ی مشتری حالا نقش‌آگاه است: نمای‌ زنده
		// (لیست داغ پنل) ماسک می‌ماند (طرح‌ stage-55)، ولی «صفحه‌ی مخصوص‌
		// سفارش» مثل فاکتور‌ چاپی‌ stage-91 سند‌ عملیاتی است — ادمین باید
		// بتواند به مشتری زنگ بزند ⇒ شماره‌ی کامل + نام‌ کامل‌ ثبت‌شده.
		opts: { maskPhones?: boolean } = {},
	): Promise<LiveOrderView[]> {
		const courierIds = [
			...new Set(
				rows
					.map(({ o }) => o.courierId)
					.filter((x): x is CourierId => x !== null),
			),
		];
		const confirmerIds = [
			...new Set(
				rows
					.map(({ o }) => o.confirmedBy)
					.filter((x): x is string => x !== null),
			),
		];

		const [courierRows, profileRows, confirmerUserRows] = await Promise.all([
			courierIds.length
				? this.deps.db
						.select({
							id: couriers.id,
							name: couriers.name,
							phone: couriers.phone,
						})
						.from(couriers)
						.where(inArray(couriers.id, courierIds))
				: [],
			confirmerIds.length
				? this.deps.db
						.select({
							userId: admin2Profiles.userId,
							firstName: admin2Profiles.firstName,
							lastName: admin2Profiles.lastName,
						})
						.from(admin2Profiles)
						.where(inArray(admin2Profiles.userId, confirmerIds.map(asUserId)))
				: [],
			// round-13 — نامِ پشتیبانِ تاییدکننده: ادمین اصلی admin2_profiles ندارد؛
			// به‌علاوه پروفایل حذف‌شده‌ها را هم users پوشش می‌دهد. اولویت: پروفایل ادمین۲.
			confirmerIds.length
				? this.deps.db
						.select({ id: users.id, name: users.name })
						.from(users)
						.where(inArray(users.id, confirmerIds))
				: [],
		]);

		const courierMap = new Map(courierRows.map((c) => [c.id, c]));
		const profileMap = new Map(profileRows.map((p) => [p.userId as string, p]));
		const confirmerNameMap = new Map(
			confirmerUserRows.map((u) => [u.id as string, (u.name ?? "").trim()]),
		);

		return rows.map(({ o, buyer }) => {
			const c = o.courierId ? courierMap.get(o.courierId) : undefined;
			const p = o.confirmedBy ? profileMap.get(o.confirmedBy) : undefined;
			const confirmedByName =
				(p ? `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() : "") ||
				(o.confirmedBy ? (confirmerNameMap.get(o.confirmedBy) ?? "") : "");
			const shownPhone = opts.maskPhones === false ? buyer.phone : maskPhone(buyer.phone);
			return {
				id: o.displayId,
				// stage-102 (ج) — نمای جزئیات (عملیاتی) شماره‌ی کامل می‌دهد؛ لیست زنده
				// همان ماسک stage-55 را نگه می‌دارد. fallback نام هم همان مسیر را می‌رود.
				userPhone: shownPhone,
				userName: `${buyer.name ?? ""}`.trim() || shownPhone,
				amount: o.totalAmount,
				date: o.createdAt,
				// stage-102 (پ) — لحظه‌ی تایید سفارش (null = هنوز تایید نشده یا
				// ردیف‌ قدیمی قبل از این استیج؛ UI صادقانه مخفی می‌کند)
				confirmedAt: o.confirmedAt,
				status: o.status,
				deliveryType: o.deliveryType,
				customerNote: o.customerNote,
				noteSeen: o.noteSeen,
				confirmedBy: o.confirmedBy,
				confirmedByName: confirmedByName || null,
				courierId: o.courierId,
				courierName: c?.name ?? null,
				courierPhone: c?.phone ?? null,
				courierArrivedAt: o.courierArrivedAt,
				courierSecurityEnabled: o.courierSecurityEnabled,
				internalNote: o.internalNote,
			};
		});
	}
}

/**
 * stage-55 — ماسک شماره‌ی مشتری در آمار داشبورد ادمین۲: fallback نام
 * در SQL (coalesce(nullif(trim(name), ''), phone)) وقتی نام خالی است
 * «شماره‌ی خام» برمی‌گرداند — اگر مقدار الگوی شماره‌ی موبایل باشد، ماسک
 * می‌شود تا PII خام به پنل سطح ۲ نرسد.
 */
function maskRecentUserName<T extends { userName: string }>(row: T): T {
	if (/^09\d{9}$/.test(row.userName)) row.userName = maskPhone(row.userName);
	return row;
}
