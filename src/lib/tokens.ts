import { randomBytes, randomInt } from 'node:crypto'

// No 0/O, 1/I/L: codes are read aloud and typed on phones.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const TOKEN_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function bookingCode(len = 6): string {
  let s = ''
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return s
}

/** Personal manage-link token: ~131 bits. */
export function personalToken(len = 22): string {
  const bytes = randomBytes(len)
  let s = ''
  for (let i = 0; i < len; i++) s += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length]
  return s
}
