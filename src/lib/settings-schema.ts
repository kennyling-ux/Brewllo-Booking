// Every business number is a setting owners can change in Admin > Settings.
// This file is shared by server and client, so it holds no secrets and no DB access.

export type BookingType = 'table' | 'group' | 'catering'

export type DayHours = { open: boolean; first: string; last: string } // first / last start time, HH:MM Malaysia time

export type Settings = {
  cafeName: string
  tagline: string
  address: string
  mapsUrl: string
  instagram: string
  whatsappNumber: string // digits only, e.g. 60123456789
  heroImageUrl: string
  totalSeats: number
  slotMinutes: number
  seatingMinutes: number
  bookingWindowDays: number
  hours: DayHours[] // index 0 = Sunday
  table: { min: number; max: number; leadMinutes: number; orderCutoffMinutes: number }
  group: { min: number; max: number; leadDays: number; orderCutoffHours: number; perNight: number; allowWholeSpace: boolean }
  catering: { min: number; max: number; leadDays: number }
  graceMinutes: number
  paymentHoldMinutes: number
  tableConfirmHour: number // local hour on the booking day when tables are asked to confirm
  groupReminderDays: number
  groupNoAnswerAlertHours: number
  reminderHours: number
  cateringReminderDays: number
  ownerSummaryHour: number
  strikes: { tableThreshold: number; groupThreshold: number; drinkCreditCents: number; lateCancelStrikeTypes: BookingType[] }
  refunds: { creditDays: number; cateringPartialPercent: number }
}

const evening: DayHours = { open: true, first: '19:00', last: '21:30' }

export const DEFAULT_SETTINGS: Settings = {
  cafeName: 'Brewllo',
  tagline: 'Night bookings for tables, groups and catering.',
  address: 'Brewllo, Kuala Lumpur',
  mapsUrl: '',
  instagram: 'brewllo',
  whatsappNumber: '60123456789',
  heroImageUrl: '',
  totalSeats: 20,
  slotMinutes: 30,
  seatingMinutes: 120,
  bookingWindowDays: 60,
  hours: [evening, { ...evening, open: false }, evening, evening, evening, { ...evening, last: '22:00' }, { ...evening, last: '22:00' }],
  table: { min: 1, max: 11, leadMinutes: 60, orderCutoffMinutes: 60 },
  group: { min: 12, max: 20, leadDays: 3, orderCutoffHours: 24, perNight: 1, allowWholeSpace: true },
  catering: { min: 10, max: 20, leadDays: 7 },
  graceMinutes: 15,
  paymentHoldMinutes: 10,
  tableConfirmHour: 15,
  groupReminderDays: 3,
  groupNoAnswerAlertHours: 12,
  reminderHours: 24,
  cateringReminderDays: 3,
  ownerSummaryHour: 18,
  strikes: { tableThreshold: 2, groupThreshold: 1, drinkCreditCents: 1200, lateCancelStrikeTypes: ['group'] },
  refunds: { creditDays: 60, cateringPartialPercent: 50 },
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Deep-merge stored settings over defaults so new settings always have a value. */
export function mergeSettings(stored: unknown): Settings {
  const merge = (base: unknown, over: unknown): unknown => {
    if (isObj(base) && isObj(over)) {
      const out: Record<string, unknown> = { ...base }
      for (const k of Object.keys(base)) if (k in over) out[k] = merge(base[k], over[k])
      return out
    }
    if (Array.isArray(base) && Array.isArray(over)) {
      if (base.length && isObj(base[0])) return base.map((b, i) => merge(b, over[i]))
      return over
    }
    if (over === undefined || over === null) return base
    return typeof over === typeof base ? over : base
  }
  return merge(DEFAULT_SETTINGS, stored) as Settings
}

export function headcountLimits(s: Settings, type: BookingType) {
  return type === 'table' ? s.table : type === 'group' ? s.group : s.catering
}
