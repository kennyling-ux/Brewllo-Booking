/**
 * Normalise a Malaysian (or international) phone number to E.164 digits without '+',
 * e.g. "012-345 6789" -> "60123456789". Returns null when it can't be a phone number.
 */
export function normalisePhone(input: string): string | null {
  let d = (input || '').replace(/[^\d+]/g, '')
  if (d.startsWith('+')) d = d.slice(1)
  else if (d.startsWith('00')) d = d.slice(2)
  else if (d.startsWith('0')) d = '6' + d // 012... -> 6012...
  else if (/^1\d{8,9}$/.test(d)) d = '60' + d // 12... typed after the +60 prefix
  d = d.replace(/\D/g, '')
  if (d.length < 9 || d.length > 15) return null
  return d
}

export function displayPhone(e164: string | null | undefined): string {
  if (!e164) return ''
  if (e164.startsWith('60')) {
    const rest = e164.slice(2)
    return `+60 ${rest.slice(0, 2)}-${rest.slice(2, 5)} ${rest.slice(5)}`.trim()
  }
  return `+${e164}`
}

export function waLink(phone: string, text?: string): string {
  return `https://wa.me/${phone}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
