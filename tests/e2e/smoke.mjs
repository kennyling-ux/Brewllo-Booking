// End-to-end smoke test on a phone viewport: host books a group, a friend joins with the invite
// link and orders, a table host buys a cake through checkout.
// Usage: BASE=http://localhost:3000 SHOTS=./shots node tests/e2e/smoke.mjs
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium, devices } = require('playwright')
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE || 'http://localhost:3000'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const phone = () => `1${Math.floor(10000000 + Math.random() * 89999999)}`
const browser = await chromium.launch()
const device = { ...devices['Pixel 7'], deviceScaleFactor: 1 }
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false })
const step = (m) => console.log(`- ${m}`)

async function book(page, { type, size, pickItem, cake, dayIndex = 0 }) {
  await page.goto(`${BASE}/`)
  await shot(page, '01-landing')
  await page.getByRole('link', { name: 'Book a night' }).click()
  await page.waitForURL('**/book/type')
  await shot(page, '02-type')
  await page.getByRole('radio', { name: new RegExp(`^${type}`, 'i') }).click()
  await page.waitForURL('**/book/date')
  const day = page.locator('.date:not([disabled])').nth(dayIndex)
  await day.waitFor()
  await shot(page, '03-date')
  await day.click()
  await page.waitForURL('**/book/size')
  const more = page.getByRole('button', { name: 'More people' })
  for (let n = type === 'group' ? 12 : 2; n < size; n++) await more.click()
  await shot(page, '04-size')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.waitForURL('**/book/time')
  const chip = page.locator('.chip[role=radio]').first()
  await chip.waitFor()
  await shot(page, '05-time')
  await chip.click()
  await page.waitForURL('**/book/order')
  if (pickItem) {
    await page.locator('.menu-item', { hasText: pickItem }).first().click()
    await page.getByRole('button', { name: /^Add · / }).click()
  }
  if (cake) {
    await page.locator('.menu-item', { hasText: cake }).first().click()
    await page.getByRole('button', { name: /^Add · / }).click()
  }
  await shot(page, '06-order')
  await page.locator('.bar .btn-primary').click()
  await page.waitForURL('**/book/details')
  await page.getByLabel('Name').fill(type === 'group' ? 'Aisyah Rahman' : 'Wei Ming')
  await page.getByLabel('WhatsApp number').fill(phone())
  await shot(page, '07-details')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.waitForURL('**/book/review')
  await page.getByLabel('I accept these rules').check()
  await shot(page, '08-review')
  await page.locator('.bar .btn-primary').click()
}

try {
  // 1. Group booking
  const host = await (await browser.newContext(device)).newPage()
  await book(host, { type: 'group', size: 12, pickItem: 'Iced Latte' })
  await host.waitForURL(/\/b\/[A-Za-z0-9]+\?new=1/)
  await host.getByText('You’re booked').waitFor()
  await shot(host, '09-booked')
  const hostUrl = host.url().split('?')[0]
  const code = (await host.locator('.code').innerText()).trim()
  step(`group booked, code ${code}`)

  // 2. Friend joins and orders
  const friend = await (await browser.newContext(device)).newPage()
  await friend.goto(`${BASE}/j/${code}`)
  await shot(friend, '10-invite')
  await friend.getByLabel('Your name').fill('Daniel Lee')
  await friend.getByLabel('WhatsApp number').fill(phone())
  await friend.getByRole('button', { name: /^Join/ }).click()
  await friend.waitForURL(/joined=1/)
  await friend.getByRole('button', { name: 'Pick food and drinks' }).click()
  await friend.locator('.sheet .menu-item', { hasText: 'Truffle Fries' }).click()
  await friend.locator('.sheet .btn-primary', { hasText: /^Add · / }).click()
  await friend.getByRole('button', { name: 'Save order' }).click()
  await friend.locator('.card', { hasText: 'Truffle Fries' }).first().waitFor()
  await shot(friend, '11-guest-ordered')
  step('friend joined and ordered')

  // 3. Host sees the live headcount
  await host.goto(hostUrl)
  await host.getByText('of 12 joined').waitFor()
  const count = await host.locator('.headcount .big').innerText()
  if (count.trim() !== '2') throw new Error(`expected 2 joined, got ${count}`)
  await host.getByText('Truffle Fries').waitFor()
  await shot(host, '12-host-live')
  step('host sees 2 of 12 joined with orders')

  // 4. Second group the same night is blocked
  const r = await fetch(`${BASE}/api/availability?type=group&seats=12`).then((x) => x.json())
  const taken = r.nights.filter((n) => n.status === 'group_taken').length
  if (taken < 1) throw new Error('expected a night marked group_taken')
  step('night now shows "Group booked" for other groups')

  // 5. Table with a whole cake -> test checkout -> confirmed
  const t = await (await browser.newContext(device)).newPage()
  await book(t, { type: 'table', size: 3, cake: 'Whole Burnt Cheesecake', dayIndex: 4 })
  await t.waitForURL(/\/pay\/mock\//)
  await shot(t, '13-checkout')
  await t.getByRole('button', { name: /Pay RM/ }).click()
  await t.waitForURL(/\/b\/[A-Za-z0-9]+\?new=1/, { timeout: 15000 })
  await t.getByText('You’re booked').waitFor()
  await t.getByText('Paid online').first().waitFor()
  step('table + cake paid through checkout and confirmed')
  console.log('SMOKE OK')
} catch (e) {
  console.error('SMOKE FAILED:', e.message)
  process.exitCode = 1
} finally {
  await browser.close()
}
