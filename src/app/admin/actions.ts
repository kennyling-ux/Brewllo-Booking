'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireOwner, supabaseServer, authConfigured } from '@/lib/auth'
import * as own from '@/lib/owner'
import { adminRefund, cancelBooking, createBooking, UserError } from '@/lib/bookings'
import { getSettings } from '@/lib/data'
import type { DayHours, Settings, BookingType } from '@/lib/settings-schema'

// Every owner action checks the session first.
async function guard<T>(fn: () => Promise<T>, path = '/admin'): Promise<{ ok: boolean; error?: string }> {
  await requireOwner()
  try {
    await fn()
    revalidatePath(path, 'layout')
    return { ok: true }
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message }
    throw e
  }
}

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const num = (f: FormData, k: string) => Number(str(f, k))
const cents = (f: FormData, k: string) => Math.round(Number(str(f, k).replace(/[^\d.]/g, '')) * 100)

export async function arrivedAction(id: string, on: boolean) { return guard(() => own.markArrived(id, on)) }
export async function noShowAction(id: string) { return guard(() => own.markNoShow(id)) }
export async function undoNoShowAction(id: string) { return guard(() => own.undoNoShow(id)) }
export async function completeAction(id: string) { return guard(() => own.completeBooking(id)) }
export async function guestPaidAction(guestId: string, paid: boolean) { return guard(() => own.markGuestPaid(guestId, paid)) }
export async function bookingPaidAction(id: string) { return guard(() => own.markBookingPaid(id)) }
export async function removeItemAction(itemId: string) { return guard(() => own.removeItem(itemId)) }

export async function addCounterItemAction(bookingId: string, f: FormData) {
  return guard(() => own.addCounterItem(bookingId, str(f, 'guestId'), str(f, 'menuItemId'), num(f, 'qty') || 1))
}
export async function addWalkInAction(bookingId: string, f: FormData) {
  return guard(() => own.addWalkInGuest(bookingId, str(f, 'name')))
}
export async function ownerCancelAction(bookingId: string, f: FormData) {
  return guard(() => cancelBooking(bookingId, 'brewllo', str(f, 'reason')))
}
export async function refundAction(paymentId: string, f: FormData) {
  return guard(() => adminRefund(paymentId, cents(f, 'amount'), str(f, 'reason')))
}
export async function clearStrikeAction(phone: string, all: boolean) { return guard(() => own.clearStrike(phone, all)) }
export async function closeNightAction(f: FormData) { return guard(() => own.closeNight(str(f, 'night'), str(f, 'reason'))) }
export async function reopenNightAction(night: string) { return guard(() => own.reopenNight(night)) }
export async function moveMenuAction(id: string, dir: -1 | 1) { return guard(() => own.moveMenuItem(id, dir)) }

export async function saveMenuAction(f: FormData) {
  const r = await guard(() =>
    own.saveMenuItem({
      id: str(f, 'id') || undefined,
      name: str(f, 'name'),
      description: str(f, 'description'),
      category: str(f, 'category'),
      priceCents: cents(f, 'price'),
      imageUrl: str(f, 'imageUrl'),
      bookingTypes: f.getAll('bookingTypes').map(String),
      prepaid: f.get('prepaid') === 'on',
      leadDays: num(f, 'leadDays'),
      hidden: f.get('hidden') === 'on',
      sort: num(f, 'sort'),
    }),
  )
  if (r.ok) redirect('/admin/menu')
  return r
}

export async function manualBookingAction(f: FormData) {
  await requireOwner()
  try {
    const r = await createBooking({
      type: str(f, 'type') as BookingType,
      date: str(f, 'date'),
      time: str(f, 'time'),
      headcount: num(f, 'headcount'),
      name: str(f, 'name'),
      phone: str(f, 'phone'),
      email: str(f, 'email'),
      notes: str(f, 'notes'),
      source: 'manual',
      admin: true,
    })
    revalidatePath('/admin', 'layout')
    redirect(`/admin/booking/${r.bookingId}?created=1`)
  } catch (e) {
    if (e instanceof UserError) redirect(`/admin/new?error=${encodeURIComponent(e.message)}`)
    throw e
  }
}

export async function saveSettingsAction(f: FormData) {
  await requireOwner()
  const cur = await getSettings()
  const n = (k: string, d: number) => (str(f, k) === '' ? d : Number(str(f, k)))
  const hours: DayHours[] = cur.hours.map((h, i) => ({
    open: f.get(`open${i}`) === 'on',
    first: str(f, `first${i}`) || h.first,
    last: str(f, `last${i}`) || h.last,
  }))
  const patch: Partial<Settings> = {
    cafeName: str(f, 'cafeName') || cur.cafeName,
    tagline: str(f, 'tagline'),
    address: str(f, 'address'),
    mapsUrl: str(f, 'mapsUrl'),
    instagram: str(f, 'instagram').replace(/^@/, ''),
    whatsappNumber: str(f, 'whatsappNumber').replace(/\D/g, '') || cur.whatsappNumber,
    heroImageUrl: str(f, 'heroImageUrl'),
    totalSeats: n('totalSeats', cur.totalSeats),
    slotMinutes: n('slotMinutes', cur.slotMinutes),
    seatingMinutes: n('seatingMinutes', cur.seatingMinutes),
    bookingWindowDays: n('bookingWindowDays', cur.bookingWindowDays),
    hours,
    table: { min: n('tableMin', cur.table.min), max: n('tableMax', cur.table.max), leadMinutes: n('tableLead', cur.table.leadMinutes), orderCutoffMinutes: n('tableCutoff', cur.table.orderCutoffMinutes) },
    group: {
      min: n('groupMin', cur.group.min), max: n('groupMax', cur.group.max), leadDays: n('groupLead', cur.group.leadDays),
      orderCutoffHours: n('groupCutoff', cur.group.orderCutoffHours), perNight: n('groupsPerNight', cur.group.perNight), allowWholeSpace: f.get('allowWholeSpace') === 'on',
    },
    catering: { min: n('cateringMin', cur.catering.min), max: n('cateringMax', cur.catering.max), leadDays: n('cateringLead', cur.catering.leadDays) },
    graceMinutes: n('graceMinutes', cur.graceMinutes),
    paymentHoldMinutes: n('paymentHoldMinutes', cur.paymentHoldMinutes),
    tableConfirmHour: n('tableConfirmHour', cur.tableConfirmHour),
    strikes: {
      tableThreshold: n('strikeTable', cur.strikes.tableThreshold), groupThreshold: n('strikeGroup', cur.strikes.groupThreshold),
      drinkCreditCents: Math.round(n('drinkCredit', cur.strikes.drinkCreditCents / 100) * 100),
      lateCancelStrikeTypes: (['table', 'group'] as BookingType[]).filter((t) => f.get(`lateStrike_${t}`) === 'on'),
    },
  }
  try {
    await own.saveSettings(patch)
  } catch (e) {
    if (e instanceof UserError) redirect(`/admin/settings?error=${encodeURIComponent(e.message)}`)
    throw e
  }
  revalidatePath('/', 'layout')
  redirect('/admin/settings?saved=1')
}

export async function signOutAction() {
  if (authConfigured()) {
    const supabase = await supabaseServer()
    await supabase.auth.signOut()
  }
  redirect('/admin/login')
}
