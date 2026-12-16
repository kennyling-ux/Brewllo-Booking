// Owner admin smoke test (local, with ADMIN_DEV_BYPASS=1). Run after smoke.mjs so there are bookings.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium, devices } = require('playwright')
const BASE = process.env.BASE || 'http://localhost:3000'
const SHOTS = process.env.SHOTS
const browser = await chromium.launch()
const page = await (await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 })).newPage()
page.on('dialog', (d) => d.accept())
const shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true })
const step = (m) => console.log(`- ${m}`)
try {
  const date = process.argv[2]
  await page.goto(`${BASE}/admin${date ? `?date=${date}` : ''}`)
  await page.getByText('Prep list').waitFor()
  await shot('a1-tonight')
  step('tonight screen loads')
  const counter = page.getByRole('link', { name: 'Counter' }).first()
  await counter.click()
  await page.getByRole('heading', { name: 'Counter' }).waitFor()
  await page.locator('select[name=menuItemId]').selectOption({ label: 'Americano · RM10' })
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByText('on the night').first().waitFor()
  step('item added at the counter')
  await page.getByRole('button', { name: 'Mark paid' }).first().click()
  await page.getByRole('button', { name: 'Paid ✓' }).first().waitFor()
  await shot('a2-counter')
  step('guest marked paid')
  await page.goto(`${BASE}/admin/calendar`)
  await page.locator('.cal-cell').first().waitFor()
  await shot('a3-calendar')
  step('calendar loads')
  const itemName = `Hojicha Latte ${Date.now().toString(36)}`
  await page.goto(`${BASE}/admin/menu?edit=new`)
  await page.getByLabel('Name').fill(itemName)
  await page.getByLabel('Category').fill('Non-coffee')
  await page.getByLabel('Price (RM)').fill('14.50')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.waitForURL(`${BASE}/admin/menu`)
  await page.getByText(itemName).waitFor()
  step('menu item added')
  await page.goto(`${BASE}/admin/settings`)
  await page.getByLabel('Total seats').fill('20')
  await page.getByRole('button', { name: 'Save settings' }).click()
  await page.getByText('Saved.').waitFor()
  await shot('a4-settings')
  step('settings saved')
  const res = await page.request.get(`${BASE}/admin/export?kind=bookings`)
  const text = await res.text()
  if (!text.startsWith('Night,Time,Code')) throw new Error('bad CSV')
  step(`bookings CSV: ${text.split('\n').length - 1} rows`)
  console.log('ADMIN OK')
} catch (e) {
  console.error('ADMIN FAILED:', e.message)
  process.exitCode = 1
} finally {
  await browser.close()
}
