export function rm(cents: number): string {
  const v = cents / 100
  return `RM${Number.isInteger(v) ? v.toString() : v.toFixed(2)}`
}
