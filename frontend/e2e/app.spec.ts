import { expect, test } from '@playwright/test'

test('landing shows identity and live ecosystem', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('EMB–001').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The Evolution of Beauty' })).toBeVisible()
  await expect(page.locator('[data-testid=world-view] canvas')).toBeVisible()
})

test('observatory streams population statistics', async ({ page }) => {
  await page.goto('/observatory')
  const stats = page.getByTestId('stats')
  await expect(stats.getByText('● live')).toBeVisible({ timeout: 15000 })
  await expect(stats).toContainText('Organisms')
})

test('sandbox selection trial: observe, choose, next trial', async ({ page }) => {
  await page.goto('/chamber')
  await page.getByRole('button', { name: 'Sandbox only' }).click()
  const first = page.getByRole('button', { name: 'Organism 1' })
  await expect(first).toBeDisabled()
  await expect(first).toBeEnabled({ timeout: 10000 })
  await first.click()
  await expect(page.getByText('Completed this session: 1')).toBeVisible({ timeout: 10000 })
})

test('research page separates hypotheses from findings', async ({ page }) => {
  await page.goto('/research')
  await expect(page.getByText('Hypothesis — untested').first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'metrics.csv' })).toBeVisible()
})

test('lab requires a token', async ({ page }) => {
  await page.goto('/lab')
  await page.getByLabel('Admin token').fill('wrong')
  await page.getByRole('button', { name: 'Enter' }).click()
  await expect(page.getByText('Invalid token')).toBeVisible()
})
