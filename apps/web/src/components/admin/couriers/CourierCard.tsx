// src/components/admin/couriers/CourierCard.tsx
import { memo } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Bicycle , Route as RouteIcon, ChevronLeft } from 'reicon-react'
import { formatPrice, formatDate, formatTime } from '#/utils/format'
import type { CourierListRowDto } from '@sinshin/shared'
import { faNum } from '#/utils/format'
import { Toggle } from '#/components/shared/Toggle'
import { setCourierActivation } from '#/server/admin'
import { invalidateCourierQueries } from '#/utils/courierCache'

interface CourierCardProps {
  courier: CourierListRowDto
  canChangeActivation: boolean
}

// کارت پیک — کلیک → صفحه مخصوص پیک
export const CourierCard = memo(function CourierCard({ courier, canChangeActivation }: CourierCardProps) {
  const queryClient = useQueryClient()
  const activation = useMutation({
    mutationFn: (isActive: boolean) => setCourierActivation(courier.id, isActive),
    onSuccess: () => invalidateCourierQueries(queryClient),
  })
  const allDeliveries = courier.trips.flatMap(t => t.deliveries)
  const totalEarnings = courier.totalAmount ?? allDeliveries.reduce((sum, d) => sum + d.amount, 0)
  const totalDeliveries = courier.totalDeliveries ?? allDeliveries.length

  return (
    <div className="border border-gray-300 dark:border-white/10 rounded-xl bg-gray-50 dark:bg-[#1a0a0e] p-4">
      {/* هدر — لینک به صفحه جزئیات */}
      <Link
        to="/admin/couriers/$courierId"
        params={{ courierId: courier.id }}
        className="flex flex-col sm:flex-row items-center justify-between gap-3 pb-4 mb-4 border-b border-gray-200 dark:border-white/5 text-center sm:text-right hover:border-primary dark:hover:border-dark-primary transition cursor-pointer"
      >
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-xl bg-primary/10 dark:bg-dark-primary/10 text-primary dark:text-dark-primary flex items-center justify-center shrink-0">
            <Bicycle  size={24} />
          </span>
          <div>
            <p className="font-DanaDemiBold text-gray-800 dark:text-white flex items-center gap-1.5">
              {courier.name}
              <ChevronLeft size={14} className="text-gray-400" />
            </p>
            <p className="text-xs text-gray-400" dir="ltr">{courier.phone}</p>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <div className="text-center">
            <p className="text-[10px] text-gray-400 font-DanaMedium mb-0.5">سفرها</p>
            <p className="font-DanaDemiBold text-gray-800 dark:text-white">
              {faNum(courier.totalTrips ?? courier.trips.length)}
            </p>
          </div>
          <div className="text-center">
            <p className="text-[10px] text-gray-400 font-DanaMedium mb-0.5">تحویل‌ها</p>
            <p className="font-DanaDemiBold text-gray-800 dark:text-white">
              {faNum(totalDeliveries)}
            </p>
          </div>
          <div className="text-center">
            <p className="text-[10px] text-gray-400 font-DanaMedium mb-0.5">مجموع مبالغ</p>
            <p className="font-DanaDemiBold text-primary dark:text-dark-primary">
              {formatPrice(totalEarnings)} ت
            </p>
          </div>
        </div>
      </Link>

      <div className="mb-4 flex items-center justify-between gap-3 text-sm font-DanaMedium">
        <span className={courier.isActive ? 'text-green-700 dark:text-green-400' : 'text-gray-600 dark:text-gray-400'}>
          {courier.isActive ? 'پیک فعال' : 'پیک غیرفعال'}
        </span>
        {canChangeActivation && (
          <Toggle
            label={`فعال بودن پیک ${courier.name}`}
            isOn={courier.isActive}
            disabled={activation.isPending}
            onToggle={() => activation.mutate(!courier.isActive)}
          />
        )}
      </div>

      {/* خلاصه سفرها — ۲ سفارش آخر */}
      <div className="space-y-2">
        {allDeliveries.slice(0, 2).map((d) => (
          <div key={d.orderId} className="flex items-center justify-between p-3 rounded-lg bg-white dark:bg-[#2a1015] border border-gray-100 dark:border-white/5">
            <div className="flex items-center gap-2 min-w-0">
              <RouteIcon size={14} className="text-primary dark:text-dark-primary shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-DanaDemiBold text-gray-700 dark:text-gray-200">{d.orderId}</p>
                <p className="text-xs text-gray-400 dark:text-gray-500 truncate">{d.addressSnapshot}</p>
              </div>
            </div>
            <div className="text-left shrink-0">
              <p className="text-[10px] text-gray-400 font-DanaMedium">{formatDate(d.deliveredAt)} • {formatTime(d.deliveredAt)}</p>
              <p className="text-xs font-DanaDemiBold text-gray-700 dark:text-gray-300">{formatPrice(d.amount)} ت</p>
            </div>
          </div>
        ))}
        {totalDeliveries > 2 && (
          <Link
            to="/admin/couriers/$courierId"
            params={{ courierId: courier.id }}
            className="text-xs text-primary dark:text-dark-primary hover:underline block text-center py-2 cursor-pointer font-DanaDemiBold"
          >
            مشاهده جزئیات و نمودار عملکرد →
          </Link>
        )}
        {totalDeliveries === 0 && (
          <p className="text-xs text-gray-400 text-center py-3">در این بازه سفری ثبت نشده</p>
        )}
      </div>
    </div>
  )
})
