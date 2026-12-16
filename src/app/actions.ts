'use server'
// Public server actions. A personal token (from the host's or guest's own link) is the key to
// each booking; the service layer checks role and booking state on every call.
import { revalidatePath } from 'next/cache'
import * as svc from '@/lib/bookings'
import type { ActionResult } from '@/components/types'

async function run(fn: () => Promise<ActionResult | void>): Promise<ActionResult> {
  try {
    return (await fn()) ?? { ok: true }
  } catch (e) {
    if (e instanceof svc.UserError) return { ok: false, error: e.message, code: e.code }
    console.error(e)
    return { ok: false, error: 'Something went wrong on our side. Please try again.' }
  }
}

export async function submitBooking(input: svc.CreateInput): Promise<ActionResult> {
  return run(async () => {
    const r = await svc.createBooking({ ...input, admin: false })
    return { ok: true, url: r.checkoutUrl ?? `/b/${r.hostToken}?new=1` }
  })
}

export async function joinAction(code: string, input: { name: string; phone: string; email?: string }): Promise<ActionResult> {
  return run(async () => {
    const r = await svc.joinBooking(code, input)
    return { ok: true, url: `/b/${r.token}?joined=1` }
  })
}

export async function saveOrderAction(token: string, lines: svc.OrderLine[], forGuestId?: string): Promise<ActionResult> {
  return run(async () => {
    await svc.setOrder(token, lines, forGuestId)
    revalidatePath(`/b/${token}`)
  })
}

export async function leaveAction(token: string): Promise<ActionResult> {
  return run(async () => {
    await svc.leaveBooking(token)
    revalidatePath(`/b/${token}`)
  })
}

export async function removeGuestAction(token: string, guestId: string): Promise<ActionResult> {
  return run(async () => {
    await svc.removeGuest(token, guestId)
    revalidatePath(`/b/${token}`)
  })
}

export async function addFriendAction(token: string, name: string): Promise<ActionResult> {
  return run(async () => {
    await svc.addFriend(token, name)
    revalidatePath(`/b/${token}`)
  })
}

export async function confirmAction(token: string): Promise<ActionResult> {
  return run(async () => {
    await svc.confirmAttendance(token)
    revalidatePath(`/b/${token}`)
  })
}

export async function payWholeBillAction(token: string, on: boolean): Promise<ActionResult> {
  return run(async () => {
    await svc.setPayWholeBill(token, on)
    revalidatePath(`/b/${token}`)
  })
}

export async function cancelAction(token: string): Promise<ActionResult> {
  return run(async () => {
    const o = await svc.cancelByToken(token)
    revalidatePath(`/b/${token}`)
    return { ok: true, message: o.summary }
  })
}

export async function changeAction(token: string, input: { date: string; time: string; headcount: number }): Promise<ActionResult> {
  return run(async () => {
    await svc.changeBooking(token, input)
    revalidatePath(`/b/${token}`)
    return { ok: true, url: `/b/${token}?changed=1` }
  })
}

export async function addCakeAction(token: string, lines: svc.OrderLine[]): Promise<ActionResult> {
  return run(async () => ({ ok: true, url: await svc.addPrepaidItems(token, lines) }))
}

export async function groupPayAction(token: string): Promise<ActionResult> {
  return run(async () => ({ ok: true, url: await svc.startGroupOrderPayment(token) }))
}

export async function retryPayAction(token: string, paymentId: string): Promise<ActionResult> {
  return run(async () => ({ ok: true, url: await svc.retryCheckout(token, paymentId) }))
}

export async function findAction(phone: string): Promise<ActionResult> {
  return run(async () => {
    await svc.sendMyLinks(phone)
    // Same answer whether or not the number has bookings, so numbers can't be probed.
    return { ok: true, message: "If that number has upcoming bookings, we've sent the links to its WhatsApp (or email on file)." }
  })
}

export async function saveOrderForAction(token: string, guestId: string, lines: svc.OrderLine[]): Promise<ActionResult> {
  return saveOrderAction(token, lines, guestId)
}
