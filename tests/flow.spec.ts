import { test, expect, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

const base = process.env.BASE_URL ?? 'https://juanmaacontreras.github.io/sanjos/'
const service = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
})
const shot = (p: Page, name: string) => p.screenshot({ path: `screenshots/${name}.png`, fullPage: false })

test('full voting flow on a phone', async ({ browser }) => {
  // Admin session via a one-time magic link (no email needed).
  const { data, error } = await service.auth.admin.generateLink({
    type: 'magiclink',
    email: process.env.ADMIN_EMAIL!,
    options: { redirectTo: `${base}admin` },
  })
  if (error) throw error
  const adminCtx = await browser.newContext()
  const admin = await adminCtx.newPage()
  await admin.goto(data.properties.action_link)
  await expect(admin.getByRole('heading', { name: 'En vivo' })).toBeVisible({ timeout: 30_000 })
  await shot(admin, 'admin-1-en-vivo')

  // Voter: waiting
  const voterCtx = await browser.newContext()
  const voter = await voterCtx.newPage()
  await voter.goto(base)
  await expect(voter.getByText('Esperando la próxima terna…')).toBeVisible({ timeout: 30_000 })
  await voter.waitForTimeout(1500)
  await shot(voter, 'voter-1-waiting')

  // Admin opens the second category ("MacGyver")
  const card = admin.locator('section', { hasText: 'MacGyver' })
  await card.locator('button').first().click()
  await card.getByRole('button', { name: 'Abrir votación' }).click()
  await expect(card.getByText('ABIERTA')).toBeVisible()

  // Voter switches without reload
  await expect(voter.getByRole('heading', { name: /MacGyver/ })).toBeVisible({ timeout: 15_000 })
  await voter.waitForTimeout(800)
  await shot(voter, 'voter-2-voting')
  const cards = voter.locator('button[aria-pressed]')
  await cards.nth(0).click()
  await shot(voter, 'voter-3-selected')
  await voter.getByRole('button', { name: 'Votar' }).click()
  await expect(voter.getByText('Tu voto quedó registrado')).toBeVisible()
  await voter.waitForTimeout(900)
  await shot(voter, 'voter-4-voted')

  // Admin sees 1 vote live
  await expect(card.getByText(/^1/).first()).toBeVisible()
  await expect(card.getByText('voto', { exact: true })).toBeVisible({ timeout: 15_000 })

  // Change vote
  await voter.getByRole('button', { name: 'Cambiar voto' }).click()
  await cards.nth(1).click()
  await voter.getByRole('button', { name: 'Votar' }).click()
  await expect(voter.getByText('Tu voto quedó registrado')).toBeVisible()
  const { data: votes } = await service.from('votes').select('*')
  expect(votes?.length).toBe(1)
  await admin.waitForTimeout(1500)
  await shot(admin, 'admin-2-open-round')

  // Close
  await card.getByRole('button', { name: 'Cerrar votación' }).click()
  await expect(voter.getByText('Votación cerrada')).toBeVisible({ timeout: 15_000 })
  await shot(voter, 'voter-5-closed')
  await expect(voter.getByText('Esperando la próxima terna…')).toBeVisible({ timeout: 15_000 })
  await shot(admin, 'admin-3-closed')

  // Other admin tabs
  await admin.getByRole('button', { name: 'Ternas' }).click()
  await admin.waitForTimeout(800)
  await shot(admin, 'admin-4-ternas')
  await admin.locator('li button').first().click()
  await admin.waitForTimeout(800)
  await shot(admin, 'admin-5-terna-editor')
  await admin.getByRole('button', { name: 'Listo' }).click()
  await admin.getByRole('button', { name: 'Personas' }).click()
  await admin.waitForTimeout(800)
  await shot(admin, 'admin-6-personas')
})
