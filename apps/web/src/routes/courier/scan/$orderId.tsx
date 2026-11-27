// src/routes/courier/scan/$orderId.tsx
// صفحه‌ی اسکن پیک — QR را باز می‌کند، شروع تحویل می‌زند، صفحه باز می‌ماند
// و موقعیت گوشی را پیوسته برای مشتری می‌فرستد (طرح پرسش ۵)
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Bicycle, Check, Pin, Play, X } from 'reicon-react'
import { z } from 'zod'
import { ArticleLocationMap } from '#/components/site/articles/ArticleLocationMap'
import { ArticleRouteButton } from '#/components/site/articles/ArticleRouteButton'
import { useMapPoint } from '#/hooks/shared/useMapPoint'
import {
        checkCourierSession,
        type CourierScanRoute,
        courierScan,
} from '#/server/courier'
import { useToastStore } from '#/stores/toastStore'
import { clearCourierToken, consumePendingCourierScan, getCourierToken } from '#/utils/courierSession'
import { startCourierTracking } from '#/utils/courierTracking'
import { faNum } from '#/utils/format'

async function hasActiveCourierSession(token: string | null) {
        return !!token && token.length <= 64 && (await checkCourierSession(token)).active
}

function clearRejectedSession(token: string | null) {
        const current = getCourierToken()
        if (current && current !== token) return false
        if (current) clearCourierToken()
        return true
}

export const Route = createFileRoute('/courier/scan/$orderId')({
        ssr: ({ search }) => search.status === 'success' && search.value.courier === undefined,
        validateSearch: z.object({ courier: z.string().optional() }),
        beforeLoad: async ({ params, search }) => {
                // Printed secure QRs carry a login hint. Only the scan API checks assignment.
                if (search.courier === undefined) return
                const token = getCourierToken()
                if (await hasActiveCourierSession(token) || !clearRejectedSession(token)) return
                throw redirect({ to: '/courier/login', search: { orderId: params.orderId, courier: search.courier }, replace: true })
        },
        component: CourierScanPage,
})

type Phase = 'idle' | 'scanning' | 'tracking' | 'ready' | 'error'

function CourierScanPage() {
        const { orderId } = Route.useParams()
        const { courier } = Route.useSearch()
        const navigate = useNavigate()

        const showToast = useToastStore((s) => s.showToast)
        const [phase, setPhase] = useState<Phase>('idle')
        const [message, setMessage] = useState('')
        const [position, setPosition] = useState<{ lat: number; lng: number } | null>(
                null,
        )
        const [sentCount, setSentCount] = useState(0)
        // stage-84 — مسیر رستوران → مقصد (پاسخ اسکن موفق)
        const [route, setRoute] = useState<CourierScanRoute | null>(null)
        const destination = useMapPoint(route?.destination)

        const stopTrackingRef = useRef<(() => void) | null>(null)
        const runIdRef = useRef(0)

        // پاک‌سازی وقتی صفحه بسته می‌شود
        useEffect(() => {
                setPhase('idle')
                setMessage('')
                setPosition(null)
                setRoute(null)
                setSentCount(0)
                return () => {
                        runIdRef.current += 1
                        stopTrackingRef.current?.()
                        stopTrackingRef.current = null
                }
        }, [orderId])

        // شروع: ثبت رسیدن + روشن‌کردن استریم موقعیت
        const handleStart = useCallback(async () => {
                const runId = ++runIdRef.current
                setPhase('scanning')
                setMessage('')
                setPosition(null)
                // ترمیم اسکنِ استیج-۸۴ — قبل از استریمِ جدید، استریمِ قبلی پاک شود
                // (اسکنِ مجدد/تلاشِ دوباره watchPosition تازه نمی‌ساخت و کهنه می‌ماند)
                stopTrackingRef.current?.()
                stopTrackingRef.current = null
                try {
                        // phase-5: منبع واحد توکن پیک — نشست خودِ پیک (OTP).
                        // قبلاً اسکن از ?courier= می‌خواند و موقعیت از sessionStorage — دو منبع متفاوت!
                        const courierToken = getCourierToken()
                        const res = await courierScan({ orderId, courierToken })
                        if (runId !== runIdRef.current) return
                        if (!res.success) {
                                if (courier !== undefined) {
                                        // The session may have expired since this QR was opened.
                                        const active = await hasActiveCourierSession(courierToken)
                                        if (runId !== runIdRef.current) return
                                        if (!active && clearRejectedSession(courierToken)) {
                                                await navigate({ to: '/courier/login', search: { orderId, courier }, replace: true })
                                                return
                                        }
                                }
                                setPhase('error')
                                setMessage(res.message ?? 'اسکن ناموفق بود')
                                return
                        }
                        // ترمیم اسکنِ استیج-۸۴ — توستِ متفاوت برای اسکنِ مجدد (حادثه/رفرش):
                        // «تا ۳ ساعت» دوباره اسکن‌پذیر است و مسیر دوباره نمایش داده می‌شود
                        showToast(
                                res.alreadyScanned
                                        ? 'اسکن مجدد موفق — مسیر دوباره نمایش داده شد'
                                        : 'رسیدن شما ثبت شد — سفارش «در مسیر» است',
                        )
                        // stage-84 — مسیر رستوران → مقصد برای نقشه‌ی همین صفحه
                        setRoute(res.route ?? null)
                        setPhase('ready')
                        if (!res.trackingEnabled) {
                                setMessage('ردیابی موقعیت برای این سفارش فعال نیست')
                                return
                        }
                        if (!courierToken || getCourierToken() !== courierToken) {
                                setMessage('برای ارسال موقعیت، وارد حساب پیک تخصیص‌یافته شوید')
                                return
                        }
                        setPhase('tracking')
                        stopTrackingRef.current = startCourierTracking({
                                orderId, courierToken,
                                onPosition: setPosition,
                                onSent: () => setSentCount((count) => count + 1),
                                onMessage: setMessage,
                                onStopped: () => {
                                        setPosition(null)
                                        setPhase('ready')
                                },
                        })
                } catch (err: unknown) {
                        if (runId !== runIdRef.current) return
                        setPhase('error')
                        setMessage(err instanceof Error ? err.message : 'خطا')
                }
        }, [orderId, courier, navigate, showToast])

        useEffect(() => {
                const runId = runIdRef.current
                // Ignore a discarded mount before consuming the one-time OTP continuation.
                queueMicrotask(() => {
                        if (runId === runIdRef.current && consumePendingCourierScan(orderId)) void handleStart()
                })
        }, [orderId, handleStart])

        // توقف ارسال
        const handleStop = useCallback(() => {
                runIdRef.current += 1
                stopTrackingRef.current?.()
                stopTrackingRef.current = null
                setPosition(null)
                setPhase('ready')
                showToast('ارسال موقعیت متوقف شد')
        }, [showToast])

        return (
                <div className="min-h-screen bg-gray-50 dark:bg-[#1a0a0e] flex items-center justify-center p-4">
                        <div className="w-full max-w-md">
                                <div className="bg-white dark:bg-[#2a1015] p-8 rounded-2xl shadow-xl border border-gray-100 dark:border-[#3a151c] space-y-6">
                                        <div className="text-center">
                                                <span className="w-16 h-16 rounded-2xl bg-primary/10 dark:bg-dark-primary/10 text-primary dark:text-dark-primary flex items-center justify-center mx-auto mb-4">
                                                        <Bicycle size={32} />
                                                </span>
                                                <h1 className="font-MorabbaBold text-2xl text-gray-900 dark:text-white">
                                                        پیک سین‌شین
                                                </h1>
                                                <p className="text-sm text-gray-500 dark:text-gray-400 font-DanaMedium mt-1">
                                                        سفارش{' '}
                                                        <span className="font-DanaDemiBold" dir="ltr">
                                                                {orderId}
                                                        </span>
                                                </p>
                                        </div>

                                        {phase === 'idle' && (
                                                <div className="space-y-4">
                                                        <p className="text-sm text-gray-500 dark:text-gray-400 font-DanaMedium text-center leading-relaxed">
                                                                با زدن دکمه، رسیدن شما به رستوران ثبت می‌شود و سفارش «در مسیر»
                                                                می‌شود. در صورت فعال بودن ردیابی، پیک تخصیص‌یافته می‌تواند موقعیت
                                                                خود را برای مشتری ارسال کند.
                                                        </p>
                                                        <button
                                                                type="button"
                                                                onClick={handleStart}
                                                                className="w-full py-4 rounded-xl bg-primary dark:bg-dark-primary text-white font-DanaDemiBold text-lg hover:opacity-90 transition cursor-pointer flex items-center justify-center gap-2"
                                                        >
                                                                <Play size={20} />
                                                                شروع تحویل
                                                        </button>
                                                </div>
                                        )}

                                        {phase === 'scanning' && (
                                                <div className="text-center py-8">
                                                        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent mx-auto mb-4"></div>
                                                        <p className="text-sm text-gray-500 font-DanaMedium">
                                                                در حال ثبت رسیدن…
                                                        </p>
                                                </div>
                                        )}

                                        {(phase === 'tracking' || phase === 'ready') && (
                                                <div className="space-y-4">
                                                        <div className="flex items-center gap-2 p-4 rounded-xl bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/20">
                                                                <Check size={20} className="text-green-500 shrink-0" />
                                                                <p className="text-sm text-green-600 dark:text-green-400 font-DanaMedium">
                                                                        {phase === 'tracking' ? 'ردیابی فعال است؛ صفحه را باز نگه دارید' : 'اسکن سفارش ثبت شد؛ ارسال موقعیت فعال نیست'}
                                                                </p>
                                                        </div>

                                                        {/* stage-84 — نقشه‌ی مسیر رستوران → مقصد مشتری */}
                                                        {route && (
                                                                <div className="space-y-2">
                                                                        <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 font-DanaMedium">
                                                                                <Pin
                                                                                        size={14}
                                                                                        className="text-primary dark:text-dark-primary"
                                                                                />
                                                                                مسیر تا مقصد:
                                                                                {route.distanceMeters != null && (
                                                                                        <span className="text-gray-400">
                                                                                                ({faNum(Math.round(route.distanceMeters / 10) / 100)}{' '}
                                                                                                کیلومتر)
                                                                                        </span>
                                                                                )}
                                                                        </div>
                                                                        {route.address && (
                                                                                <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed break-words">
                                                                                        {route.address}
                                                                                </p>
                                                                        )}
                                                                        {destination ? (
                                                                                <>
                                                                                        <p className="text-xs text-gray-500 dark:text-gray-400 font-DanaMedium" dir="ltr">
                                                                                                مقصد: {destination.lat.toFixed(5)}, {destination.lng.toFixed(5)}
                                                                                        </p>
                                                                                        <ArticleLocationMap
                                                                                                lat={destination.lat}
                                                                                                lng={destination.lng}
                                                                                                label={route.address || 'مقصد مشتری'}
                                                                                        />
                                                                                        <div className="inline-flex flex-wrap items-center gap-2">
                                                                                                <ArticleRouteButton
                                                                                                        lat={destination.lat}
                                                                                                        lng={destination.lng}
                                                                                                        origin={position}
                                                                                                />
                                                                                        </div>
                                                                                </>
                                                                        ) : (
                                                                                <p className="text-xs text-gray-500 dark:text-gray-400 font-DanaMedium leading-relaxed">
                                                                                        موقعیت مشتری برای این سفارش ثبت نشده است.
                                                                                </p>
                                                                        )}
                                                                </div>
                                                        )}

                                                        <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#1a0a0e] border border-gray-200 dark:border-[#3a151c] space-y-2">
                                                                <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 font-DanaMedium">
                                                                        <Pin
                                                                                size={14}
                                                                                className="text-primary dark:text-dark-primary"
                                                                        />
                                                                        موقعیت فعلی:
                                                                </div>
                                                                <p
                                                                        className="text-sm font-DanaDemiBold text-gray-800 dark:text-white"
                                                                        dir="ltr"
                                                                >
                                                                        {position
                                                                                ? `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`
                                                                                : phase === 'tracking' ? 'در انتظار GPS…' : '—'}
                                                                </p>
                                                                <p className="text-xs text-gray-400 font-DanaMedium">
                                                                        ارسال‌های موفق: {faNum(sentCount)} · حداکثر هر ۵ ثانیه
                                                                </p>
                                                        </div>

                                                        {message && (
                                                                <p className="text-xs text-orange-500 font-DanaMedium text-center">
                                                                        {message}
                                                                </p>
                                                        )}

                                                        <button
                                                                type="button"
                                                                onClick={phase === 'tracking' ? handleStop : handleStart}
                                                                className="w-full py-3 rounded-xl bg-gray-100 dark:bg-[#1a0a0e] text-gray-600 dark:text-gray-300 font-DanaMedium hover:bg-gray-200 dark:hover:bg-[#3a151c] transition cursor-pointer flex items-center justify-center gap-2"
                                                        >
                                                                <X size={16} />
                                                                {phase === 'tracking' ? 'توقف ارسال موقعیت' : 'بررسی دوباره و ادامه تحویل'}
                                                        </button>
                                                        {phase === 'ready' && (
                                                                <Link to="/courier/login" search={{ orderId, courier }} className="block text-center text-sm text-primary dark:text-dark-primary hover:underline">
                                                                        ورود / احراز هویت پیک
                                                                </Link>
                                                        )}
                                                </div>
                                        )}

                                        {phase === 'error' && (
                                                <div className="space-y-4">
                                                        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20">
                                                                <p className="text-sm text-red-600 dark:text-red-400 font-DanaMedium text-center">
                                                                        {message}
                                                                </p>
                                                        </div>
                                                        <button
                                                                type="button"
                                                                onClick={() => setPhase('idle')}
                                                                className="w-full py-3 rounded-xl bg-primary dark:bg-dark-primary text-white font-DanaDemiBold hover:opacity-90 transition cursor-pointer"
                                                        >
                                                                تلاش مجدد
                                                        </button>
                                                        <Link
                                                                to="/courier/login"
                                                                search={{ orderId, courier }}
                                                                className="block text-center text-sm text-primary dark:text-dark-primary font-DanaMedium hover:underline"
                                                        >
                                                                ورود / احراز هویت پیک
                                                        </Link>
                                                </div>
                                        )}
                                </div>
                        </div>
                </div>
        )
}
