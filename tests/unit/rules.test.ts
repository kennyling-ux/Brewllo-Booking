import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS as S, mergeSettings } from '../../src/lib/settings-schema.ts'
import { cancellationOutcome, nightInfo, peakSeats, prepayRule, timeOptions, slotTimes, orderCutoff, type HeldBooking } from '../../src/lib/rules.ts'
import { mytInstant, mytDate } from '../../src/lib/time.ts'
import { normalisePhone } from '../../src/lib/phone.ts'

const at = (hm: string, date = '2026-12-19') => mytInstant(date, hm)
const bk = (id: string, start: string, seats: number, type: HeldBooking['type'] = 'table'): HeldBooking => ({
  id, type, seats, startsAt: at(start), endsAt: new Date(at(start).getTime() + 120 * 60_000),
})

test('peak seats counts overlapping bookings only', () => {
  const b = [bk('a', '19:00', 8), bk('b', '20:00', 6), bk('c', '21:30', 10)]
  assert.equal(peakSeats(b, at('19:00'), at('21:00')), 14)
  assert.equal(peakSeats(b, at('21:00'), at('23:00')), 16) // b (6) + c (10) from 21:30
  assert.equal(peakSeats(b, at('19:00'), at('21:00'), 'a'), 6)
})

test('times hide slots without enough seats', () => {
  const now = new Date('2026-12-16T00:00:00Z')
  const opts = timeOptions(S, { date: '2026-12-19', type: 'table', seats: 7, bookings: [bk('a', '19:00', 14)], now })
  const byTime = Object.fromEntries(opts.map((o) => [o.time, o.ok]))
  assert.equal(byTime['19:00'], false)
  assert.equal(byTime['20:30'], false) // overlaps a until 21:00
  assert.equal(byTime['21:00'], true)
})

test('one group per night and lead times', () => {
  const now = new Date('2026-12-16T00:00:00Z') // Wed 8am MYT
  const g = nightInfo(S, { date: '2026-12-19', type: 'group', seats: 12, bookings: [bk('g', '19:00', 12, 'group')], now })
  assert.equal(g.status, 'group_taken')
  const soon = nightInfo(S, { date: '2026-12-17', type: 'group', seats: 12, bookings: [], now })
  assert.equal(soon.status, 'too_soon')
  const monday = nightInfo(S, { date: '2026-12-21', type: 'table', seats: 2, bookings: [], now })
  assert.equal(monday.status, 'closed')
  const black = nightInfo(S, { date: '2026-12-19', type: 'table', seats: 2, bookings: [], now, blackout: 'Private event' })
  assert.equal(black.status, 'blackout')
})

test('slot times every 30 minutes', () => {
  assert.deepEqual(slotTimes(S, '2026-12-17'), ['19:00', '19:30', '20:00', '20:30', '21:00', '21:30'])
})

test('order cutoffs', () => {
  assert.equal(orderCutoff(S, 'group', at('19:00')).toISOString(), at('19:00', '2026-12-18').toISOString())
  assert.equal(orderCutoff(S, 'table', at('19:00')).toISOString(), at('18:00').toISOString())
})

test('strike prepay rules', () => {
  assert.equal(prepayRule(S, 'table', 1), null)
  assert.equal(prepayRule(S, 'table', 2), 'drink_credit')
  assert.equal(prepayRule(S, 'group', 1), 'group_order')
})

test('refund rules', () => {
  const start = at('19:00')
  const h = (n: number) => new Date(start.getTime() - n * 3600_000)
  const prepaid = [{ kind: 'prepaid' as const, paidCents: 10000 }]
  assert.equal(cancellationOutcome(S, { type: 'table', startsAt: start, now: h(72), by: 'host', lines: prepaid }).refundCents, 10000)
  const mid = cancellationOutcome(S, { type: 'table', startsAt: start, now: h(30), by: 'host', lines: prepaid })
  assert.equal(mid.refundCents, 0); assert.equal(mid.creditCents, 10000)
  assert.equal(cancellationOutcome(S, { type: 'table', startsAt: start, now: h(5), by: 'host', lines: prepaid }).refundCents, 0)
  const cat = [{ kind: 'catering' as const, paidCents: 50000 }]
  assert.equal(cancellationOutcome(S, { type: 'catering', startsAt: start, now: h(24 * 8), by: 'host', lines: cat }).refundCents, 50000)
  assert.equal(cancellationOutcome(S, { type: 'catering', startsAt: start, now: h(24 * 5), by: 'host', lines: cat }).refundCents, 25000)
  assert.equal(cancellationOutcome(S, { type: 'catering', startsAt: start, now: h(24 * 2), by: 'host', lines: cat }).refundCents, 0)
  assert.equal(cancellationOutcome(S, { type: 'catering', startsAt: start, now: h(1), by: 'brewllo', lines: cat }).refundCents, 50000)
  // late group cancel is a strike, late table cancel is not (by default)
  assert.equal(cancellationOutcome(S, { type: 'group', startsAt: start, now: h(10), by: 'host', lines: [] }).strike, true)
  assert.equal(cancellationOutcome(S, { type: 'table', startsAt: start, now: h(10), by: 'host', lines: [] }).strike, false)
  // cake already ordered from supplier
  const cake = cancellationOutcome(S, { type: 'table', startsAt: start, now: h(72), by: 'host', lines: [{ kind: 'prepaid', paidCents: 12000, nonRefundableCents: 12000 }] })
  assert.equal(cake.refundCents, 0)
})

test('settings merge keeps defaults and stored values', () => {
  const m = mergeSettings({ totalSeats: 24, table: { max: 8 }, hours: [{ open: false }] })
  assert.equal(m.totalSeats, 24)
  assert.equal(m.table.max, 8)
  assert.equal(m.table.min, 1)
  assert.equal(m.hours[0].open, false)
  assert.equal(m.hours[0].first, '19:00')
  assert.equal(m.hours.length, 7)
})

test('phone normalisation', () => {
  assert.equal(normalisePhone('012-345 6789'), '60123456789')
  assert.equal(normalisePhone('+60 12 345 6789'), '60123456789')
  assert.equal(normalisePhone('123456789'), '60123456789')
  assert.equal(normalisePhone('+65 8123 4567'), '6581234567')
  assert.equal(normalisePhone('abc'), null)
})

test('malaysia date', () => {
  assert.equal(mytDate(new Date('2026-12-18T16:30:00Z')), '2026-12-19')
})
