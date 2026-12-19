import { chromium } from '@playwright/test'
import { fileURLToPath } from 'node:url'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1200, height: 630 } })
await p.goto('file://' + fileURLToPath(new URL('./og.html', import.meta.url)))
await p.evaluate(() => document.fonts.ready)
await p.waitForTimeout(500)
await p.screenshot({ path: 'public/og.png' })
const f = await b.newPage({ viewport: { width: 180, height: 180 } })
await f.goto('file://' + fileURLToPath(new URL('../public/favicon.svg', import.meta.url)))
await f.screenshot({ path: 'public/favicon.png' })
await b.close()
