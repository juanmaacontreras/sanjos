import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

// The phone's back button must close what is open (sheet, tab) and never leave the app.
const base = process.env.BASE_URL ?? 'https://juanmaacontreras.github.io/sanjos/'
const service = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
})

test('back button stays inside the voter page', async ({ page }) => {
  await page.goto('about:blank')
  await page.goto(base)
  await page.waitForTimeout(2000)
  await page.mouse.click(200, 300)
  await page.goBack()
  await page.waitForTimeout(500)
  expect(page.url()).toContain(new URL(base).host)
  await page.mouse.click(200, 300)
  await page.goBack()
  await page.waitForTimeout(500)
  expect(page.url()).toContain(new URL(base).host)
})

test('back button closes admin sheets and tabs first', async ({ page }) => {
  const { data, error } = await service.auth.admin.generateLink({
    type: 'magiclink',
    email: process.env.ADMIN_EMAIL!,
    options: { redirectTo: `${base}admin` },
  })
  if (error) throw error
  await page.goto('about:blank')
  await page.goto(data.properties.action_link)
  await expect(page.getByRole('heading', { name: 'En vivo' })).toBeVisible({ timeout: 30_000 })

  await page.getByRole('button', { name: 'Ternas' }).click()
  await page.getByRole('button', { name: /Vendedor ambulante/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Editar terna' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Editar terna' })).toBeHidden()
  await expect(page.getByRole('button', { name: /Vendedor ambulante/ }).first()).toBeVisible()

  await page.mouse.click(10, 200)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'En vivo' })).toBeVisible()

  await page.mouse.click(10, 200)
  await page.goBack()
  await page.waitForTimeout(500)
  expect(page.url()).toContain('/admin')
})
