import 'server-only'
import { sql } from './db'
import { env, whatsappEnabled } from './env'
import type { Booking, Guest } from './data'
import { formatDay, formatTime, formatWhen } from './time'

// Guests get WhatsApp first (official Cloud API templates) and email as backup.
// Owners get a Telegram bot. Every send is logged; scheduled sends carry a dedupe key.

export type Message = {
  template: string // WhatsApp template name (see docs/whatsapp-templates.md)
  params: string[] // body variables {{1}}..{{n}}
  button?: string // dynamic suffix for the template's URL button, e.g. "b/<token>"
  subject: string
  text: string // plain text for email and logs
  cta?: { label: string; url: string }
}

type Recipient = { name?: string | null; phone?: string | null; email?: string | null }

const site = () => env.siteUrl
export const manageUrl = (token: string) => `${site()}/b/${token}`
export const inviteUrl = (code: string) => `${site()}/j/${code}`

function first(name: string) {
  return name.trim().split(/\s+/)[0] || name
}

export function describe(b: Pick<Booking, 'type' | 'expectedHeadcount' | 'wholeSpace'>) {
  if (b.type === 'catering') return `catering for ${b.expectedHeadcount}`
  if (b.wholeSpace) return `the whole space for ${b.expectedHeadcount}`
  return `${b.type === 'group' ? 'a group of' : 'a table for'} ${b.expectedHeadcount}`
}

export const messages = {
  bookingConfirmed: (b: Booking, host: Guest): Message => ({
    template: 'booking_confirmed',
    params: [first(host.name), describe(b), formatWhen(b.startsAt), b.code, b.type === 'catering' ? '' : inviteUrl(b.code)],
    button: `b/${host.token}`,
    subject: `Booked: ${describe(b)}, ${formatWhen(b.startsAt)}`,
    text:
      `Hi ${first(host.name)}, you're booked at Brewllo: ${describe(b)} on ${formatWhen(b.startsAt)}. Booking code ${b.code}.` +
      (b.type === 'catering' ? '' : `\n\nInvite friends so they can join and pick their own food and drinks: ${inviteUrl(b.code)}`) +
      `\n\nView, change or cancel: ${manageUrl(host.token)}`,
    cta: { label: 'View my booking', url: manageUrl(host.token) },
  }),
  guestJoined: (b: Booking, g: Guest): Message => ({
    template: 'guest_joined',
    params: [first(g.name), first(b.hostName), formatWhen(b.startsAt), b.code],
    button: `b/${g.token}`,
    subject: `You're in: ${first(b.hostName)}'s booking, ${formatWhen(b.startsAt)}`,
    text: `Hi ${first(g.name)}, you've joined ${first(b.hostName)}'s booking at Brewllo on ${formatWhen(b.startsAt)}. Pick or change your order, or leave the booking: ${manageUrl(g.token)}`,
    cta: { label: 'My order', url: manageUrl(g.token) },
  }),
  groupHeadcountReminder: (b: Booking, host: Guest, joined: number, ordered: number, cutoff: Date): Message => ({
    template: 'group_headcount_reminder',
    params: [first(host.name), String(ordered), String(b.expectedHeadcount), `${formatDay(cutoff)} ${formatTime(cutoff)}`],
    button: `b/${host.token}`,
    subject: `${ordered} of ${b.expectedHeadcount} have ordered`,
    text: `Hi ${first(host.name)}, ${joined} of ${b.expectedHeadcount} have joined and ${ordered} have ordered. Orders close ${formatDay(cutoff)} ${formatTime(cutoff)}. Share your invite link: ${inviteUrl(b.code)}`,
    cta: { label: 'See who has ordered', url: manageUrl(host.token) },
  }),
  groupFinalOrder: (b: Booking, host: Guest, joined: number, ordered: number): Message => ({
    template: 'group_final_order',
    params: [first(host.name), String(joined), String(ordered), formatWhen(b.startsAt)],
    button: `b/${host.token}?confirm=1`,
    subject: `Please confirm your group: ${joined} people, ${formatWhen(b.startsAt)}`,
    text: `Hi ${first(host.name)}, orders are closed. ${joined} joined and ${ordered} ordered for ${formatWhen(b.startsAt)}. Please confirm so we can prep: ${manageUrl(host.token)}?confirm=1`,
    cta: { label: 'Confirm', url: `${manageUrl(host.token)}?confirm=1` },
  }),
  groupConverted: (b: Booking, host: Guest, joined: number): Message => ({
    template: 'group_converted',
    params: [first(host.name), String(joined), formatWhen(b.startsAt)],
    button: `b/${host.token}`,
    subject: `Your booking is now a table for ${joined}`,
    text: `Hi ${first(host.name)}, fewer than the group minimum joined, so your booking is now a table for ${joined} on ${formatWhen(b.startsAt)}. Your slot and every order are kept.`,
    cta: { label: 'View booking', url: manageUrl(host.token) },
  }),
  tableConfirmDay: (b: Booking, host: Guest): Message => ({
    template: 'table_confirm_today',
    params: [first(host.name), formatTime(b.startsAt), describe(b)],
    button: `b/${host.token}?confirm=1`,
    subject: `Still coming tonight at ${formatTime(b.startsAt)}?`,
    text: `Hi ${first(host.name)}, are you still coming to Brewllo tonight at ${formatTime(b.startsAt)} (${describe(b)})? Confirm or cancel: ${manageUrl(host.token)}?confirm=1`,
    cta: { label: 'Confirm or cancel', url: `${manageUrl(host.token)}?confirm=1` },
  }),
  reminder: (b: Booking, g: Guest, address: string): Message => ({
    template: 'booking_reminder',
    params: [first(g.name), formatWhen(b.startsAt), address],
    button: `b/${g.token}`,
    subject: `Reminder: Brewllo, ${formatWhen(b.startsAt)}`,
    text: `Hi ${first(g.name)}, see you at Brewllo on ${formatWhen(b.startsAt)}. ${address}`,
    cta: { label: 'View booking', url: manageUrl(g.token) },
  }),
  changed: (b: Booking, g: Guest): Message => ({
    template: 'booking_changed',
    params: [first(g.name), describe(b), formatWhen(b.startsAt)],
    button: `b/${g.token}`,
    subject: `Booking changed: now ${formatWhen(b.startsAt)}`,
    text: `Hi ${first(g.name)}, the Brewllo booking (${b.code}) is now ${describe(b)} on ${formatWhen(b.startsAt)}.`,
    cta: { label: 'View booking', url: manageUrl(g.token) },
  }),
  cancelled: (b: Booking, g: Guest, note: string): Message => ({
    template: 'booking_cancelled',
    params: [first(g.name), formatWhen(b.startsAt), b.code, note || '-'],
    subject: `Booking cancelled: ${formatWhen(b.startsAt)}`,
    text: `Hi ${first(g.name)}, the Brewllo booking ${b.code} on ${formatWhen(b.startsAt)} is cancelled. ${note}`.trim(),
  }),
  removed: (b: Booking, g: Guest): Message => ({
    template: 'guest_removed',
    params: [first(g.name), first(b.hostName), formatWhen(b.startsAt)],
    subject: `You've been removed from a Brewllo booking`,
    text: `Hi ${first(g.name)}, ${first(b.hostName)} removed you from their Brewllo booking on ${formatWhen(b.startsAt)}.`,
  }),
  paymentNeeded: (b: Booking, host: Guest, what: string): Message => ({
    template: 'payment_needed',
    params: [first(host.name), what, formatWhen(b.startsAt)],
    button: `b/${host.token}`,
    subject: `Payment needed for your booking`,
    text: `Hi ${first(host.name)}, ${what} for your booking on ${formatWhen(b.startsAt)} needs paying online: ${manageUrl(host.token)}`,
    cta: { label: 'Pay now', url: manageUrl(host.token) },
  }),
  findLinks: (name: string, lines: string[]): Message => ({
    template: 'manage_links',
    params: [first(name), lines.join(' | ')],
    subject: 'Your Brewllo booking links',
    text: `Hi ${first(name)}, here are your Brewllo bookings:\n\n${lines.join('\n')}`,
  }),
}

async function claim(dedupeKey: string | undefined): Promise<boolean> {
  if (!dedupeKey) return true
  const rows = await sql`insert into notifications (dedupe_key, channel, template, status) values (${dedupeKey}, 'claim', 'claim', 'claimed')
    on conflict (dedupe_key) do nothing returning id`
  return rows.length > 0
}

async function log(entry: { bookingId?: string; guestId?: string; channel: string; template: string; recipient?: string | null; status: string; error?: string }) {
  try {
    await sql`insert into notifications (booking_id, guest_id, channel, template, recipient, status, error)
      values (${entry.bookingId ?? null}, ${entry.guestId ?? null}, ${entry.channel}, ${entry.template}, ${entry.recipient ?? null}, ${entry.status}, ${entry.error ?? null})`
  } catch (e) {
    console.error('notification log failed', e)
  }
}

async function sendWhatsApp(to: string, m: Message) {
  const components: unknown[] = [{ type: 'body', parameters: m.params.map((p) => ({ type: 'text', text: p || '-' })) }]
  if (m.button) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: m.button }] })
  const res = await fetch(`https://graph.facebook.com/v21.0/${env.whatsapp.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.whatsapp.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: { name: m.template, language: { code: env.whatsapp.lang }, components },
    }),
  })
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${(await res.text()).slice(0, 300)}`)
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
}

async function sendEmail(to: string, m: Message) {
  const html = `<!doctype html><html><body style="margin:0;background:#0b1117;font-family:Inter,Segoe UI,Arial,sans-serif;color:#e8f2f7">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px">
    <div style="font-weight:600;font-size:20px;letter-spacing:-0.01em;margin-bottom:24px">Brewllo</div>
    <div style="font-size:15px;line-height:22px;white-space:pre-line">${escapeHtml(m.text)}</div>
    ${m.cta ? `<a href="${m.cta.url}" style="display:inline-block;margin-top:24px;background:#3cc8e6;color:#04161c;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:12px">${escapeHtml(m.cta.label)}</a>` : ''}
  </div></body></html>`
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.resend.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.resend.from, to, subject: m.subject, text: m.text, html }),
  })
  if (!res.ok) throw new Error(`Email ${res.status}: ${(await res.text()).slice(0, 300)}`)
}

/** Send to a guest or host: WhatsApp first, email as backup. Never throws. */
export async function send(to: Recipient, m: Message, ctx: { bookingId?: string; guestId?: string; dedupeKey?: string } = {}) {
  try {
    if (!(await claim(ctx.dedupeKey))) return 'skipped'
    let delivered = false
    if (to.phone && whatsappEnabled()) {
      try {
        await sendWhatsApp(to.phone, m)
        delivered = true
        await log({ ...ctx, channel: 'whatsapp', template: m.template, recipient: to.phone, status: 'sent' })
      } catch (e) {
        await log({ ...ctx, channel: 'whatsapp', template: m.template, recipient: to.phone, status: 'failed', error: String(e) })
      }
    }
    if (!delivered && to.email && env.resend.apiKey) {
      try {
        await sendEmail(to.email, m)
        delivered = true
        await log({ ...ctx, channel: 'email', template: m.template, recipient: to.email, status: 'sent' })
      } catch (e) {
        await log({ ...ctx, channel: 'email', template: m.template, recipient: to.email, status: 'failed', error: String(e) })
      }
    }
    if (!delivered) {
      await log({ ...ctx, channel: 'none', template: m.template, recipient: to.phone ?? to.email, status: 'not_configured' })
      if (process.env.NODE_ENV !== 'production') console.info(`[notify] ${m.template} -> ${to.phone ?? to.email}: ${m.text}`)
    }
    return delivered ? 'sent' : 'undelivered'
  } catch (e) {
    console.error('notify failed', e)
    return 'error'
  }
}

/** Owners' alerts through a free Telegram bot. Never throws. */
export async function notifyOwners(text: string, dedupeKey?: string) {
  try {
    if (!(await claim(dedupeKey))) return
    if (!env.telegram.token || !env.telegram.chatId) {
      await log({ channel: 'telegram', template: 'owner', status: 'not_configured' })
      if (process.env.NODE_ENV !== 'production') console.info(`[owners] ${text}`)
      return
    }
    const res = await fetch(`https://api.telegram.org/bot${env.telegram.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.telegram.chatId, text, disable_web_page_preview: true }),
    })
    await log({ channel: 'telegram', template: 'owner', status: res.ok ? 'sent' : 'failed', error: res.ok ? undefined : await res.text() })
  } catch (e) {
    console.error('owner notify failed', e)
  }
}
