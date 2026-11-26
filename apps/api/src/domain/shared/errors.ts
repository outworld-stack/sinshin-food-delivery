//src/domain/shared/errors.ts
export type AppErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'DEVICE_LIMIT_REACHED'
  | 'DEVICE_PHONE_LIMIT'
  | 'BANNED'
  | 'INTERNAL_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'TRANSLATOR_AUTH_ERROR'
  | 'TRANSLATOR_TIMEOUT'
  | 'TRANSLATOR_UPSTREAM_ERROR'
  | 'PREVIEW_STATUS_UNAVAILABLE'

export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }

  /** شکل استاندارد پاسخ خطا — همان چیزی که onError برمی‌گرداند */
  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    }
  }
}

/** Distinguishes an intentional payment stop from a failed PSP connection. */
export class OrderPaymentsDisabledError extends AppError {
  constructor() {
    super('CONFLICT', 'پرداخت سفارش‌ها به‌دلیل بسته بودن موقت رستوران غیرفعال است.', 409)
  }
}

export const Err = {
  validation: (msg = 'ورودی ارسالی معتبر نیست.', details?: unknown) =>
    new AppError('VALIDATION_ERROR', msg, 422, details),

  unauthorized: (msg = 'ابتدا وارد حساب کاربری خود شوید.') =>
    new AppError('UNAUTHORIZED', msg, 401),

  forbidden: (msg = 'دسترسی لازم برای این عملیات را ندارید.') =>
    new AppError('FORBIDDEN', msg, 403),

  notFound: (msg = 'موردی پیدا نشد.') => new AppError('NOT_FOUND', msg, 404),

  conflict: (msg = 'این مورد از قبل وجود دارد.') =>
    new AppError('CONFLICT', msg, 409),

  rateLimited: (
    msg = 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.',
    retryAfterSeconds?: number,
  ) =>
    new AppError(
      'RATE_LIMITED',
      msg,
      429,
      retryAfterSeconds !== undefined ? { retryAfterSeconds } : undefined,
    ),

  deviceLimit: (max: number) =>
    new AppError(
      'DEVICE_LIMIT_REACHED',
      `حداکثر ${max} دستگاه مجاز است. برای افزودن دستگاه جدید، یکی از دستگاه‌های قبلی را حذف کنید.`,
      409,
      { max },
    ),

  /** stage-60 — سقف شماره‌های متمایزِ هر دستگاه (ثبت‌نام شماره‌ی جدید فراتر از سقف)
   *  stage-62 — پیام با سیاست «هر دستگاه فقط یک ثبت‌نام» هم‌راستا شد؛
   *  ورود با شماره‌های موجود آزاد است، فقط ثبت‌نامِ جدید رد می‌شود. */
  devicePhoneLimit: (limit: number) =>
    new AppError(
      'DEVICE_PHONE_LIMIT',
      limit <= 1
        ? 'هر دستگاه تنها یک ثبت‌نام مجاز است؛ این دستگاه قبلاً از سهمیه‌ی ثبت‌نام خود استفاده کرده. برای ثبت‌نام شماره‌ی جدید از دستگاه دیگری استفاده کنید یا با پشتیبانی تماس بگیرید. ورود با شماره‌های ثبت‌نام‌شده همیشه ممکن است.'
        : 'این دستگاه به سقف شماره‌های ثبت‌نام‌شده رسیده است. برای افزودن شماره‌ی بیشتر با پشتیبانی تماس بگیرید. ورود با شماره‌های ثبت‌نام‌شده همیشه ممکن است.',
      409,
      { limit },
    ),

  banned: (msg = 'حساب کاربری شما مسدود شده است.') =>
    new AppError('BANNED', msg, 403),

  serviceUnavailable: (msg = 'سرویس موقتاً در دسترس نیست؛ کمی بعد تلاش کنید.') =>
    new AppError('SERVICE_UNAVAILABLE', msg, 503),

  internal: (msg = 'خطای داخلی سرور رخ داده است.', details?: unknown) =>
    new AppError('INTERNAL_ERROR', msg, 500, details),
}
