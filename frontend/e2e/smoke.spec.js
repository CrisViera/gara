import { test, expect } from '@playwright/test'

test('login → mensaje → respuesta visible', async ({ page }) => {
  await page.goto('/')

  const email = page.locator('input[type="email"]')
  if (await email.isVisible({ timeout: 8000 }).catch(() => false)) {
    await email.fill(process.env.GARA_E2E_EMAIL || 'e2e@gara.test')
    await page.locator('input[type="password"]').fill(process.env.GARA_E2E_PASSWORD || 'e2e-secret-12')
    await page.getByRole('button', { name: /Entrar|Iniciar|Crear cuenta/i }).click()
  }

  const composer = page.locator('#gara-input')
  await expect(composer).toBeVisible({ timeout: 15000 })
  await composer.fill('Un vaso de agua')
  await page.getByRole('button', { name: 'Enviar' }).click()

  await expect(page.locator('.bubble[data-role="user"]')).toContainText('agua', { timeout: 15000 })
  await expect(page.locator('.bubble[data-role="gara"]')).toBeVisible({ timeout: 30000 })
})
