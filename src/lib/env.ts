import 'server-only'

export const env = {
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL,
  siteUrl: (
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '') ||
    'http://localhost:3000'
  ).replace(/\/$/, ''),
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  adminEmails: (process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
  // Local testing only: never honoured on Vercel.
  adminDevBypass: process.env.ADMIN_DEV_BYPASS === '1' && !process.env.VERCEL,
  cronSecret: process.env.CRON_SECRET,
  hitpay: {
    apiKey: process.env.HITPAY_API_KEY,
    salt: process.env.HITPAY_SALT,
    base: process.env.HITPAY_ENV === 'live' ? 'https://api.hit-pay.com' : 'https://api.sandbox.hit-pay.com',
    // Without a key (local / preview), payments run through a built-in test checkout.
    // Never on the live site, whatever the env says.
    mock:
      process.env.VERCEL_ENV !== 'production' &&
      ((!process.env.HITPAY_API_KEY && process.env.NODE_ENV !== 'production') || process.env.HITPAY_MOCK === '1'),
  },
  whatsapp: {
    token: process.env.WHATSAPP_TOKEN,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    appSecret: process.env.WHATSAPP_APP_SECRET,
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN,
    lang: process.env.WHATSAPP_TEMPLATE_LANG || 'en',
  },
  resend: { apiKey: process.env.RESEND_API_KEY, from: process.env.EMAIL_FROM || 'Brewllo <bookings@brewllo.app>' },
  telegram: { token: process.env.TELEGRAM_BOT_TOKEN, chatId: process.env.TELEGRAM_CHAT_ID },
}

export const whatsappEnabled = () => Boolean(env.whatsapp.token && env.whatsapp.phoneNumberId)
