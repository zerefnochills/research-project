import { expect, test } from '@playwright/test'

test('landing shows identity and live ecosystem', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('A living experiment by EMBER')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The Evolution of Beauty' })).toBeVisible()
  await expect(page.locator('[data-testid=world-view] canvas')).toBeVisible()
})

test('observatory streams population statistics', async ({ page }) => {
  await page.goto('/observatory')
  const stats = page.getByTestId('stats')
  await expect(stats.getByText('● live')).toBeVisible({ timeout: 15000 })
  await expect(stats).toContainText('Creatures alive')
})

test('sandbox selection trial: observe, choose, next trial', async ({ page }) => {
  await page.goto('/chamber')
  await page.getByRole('button', { name: 'Start practising' }).click()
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

test('official logo is shown in the navigation', async ({ page }) => {
  await page.goto('/research')
  const logo = page.getByRole('img', { name: 'EMBER' }).first()
  await expect(logo).toBeVisible()
  expect(await logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
})

test('archive replays a recorded interval tick by tick', async ({ page }) => {
  await page.goto('/archive')
  await page.getByRole('button', { name: 'Replay from here' }).click()
  const slider = page.getByLabel('Replay position (tick)')
  await expect(slider).toBeEnabled({ timeout: 15000 })
  const start = Number(await slider.getAttribute('min'))
  await page.getByRole('button', { name: 'Play' }).click()
  await expect.poll(async () => Number(await slider.inputValue()), { timeout: 15000 }).toBeGreaterThan(start)
})

test('mobile navigation opens a menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/research')
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.locator('#mobile-nav').getByRole('link', { name: /History/ })).toBeVisible()
})

test('help panel starts a guided tour of the page', async ({ page }) => {
  await page.goto('/observatory')
  await page.getByRole('button', { name: /Help/ }).first().click()
  await page.getByRole('button', { name: 'Take the tour of this page' }).click()
  const tour = page.getByRole('dialog', { name: /Tour/ })
  await expect(tour).toContainText('Step 1 of')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(tour).toContainText('Step 2 of')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(tour).toContainText('Step 1 of')
  await page.keyboard.press('Escape')
  await expect(tour).toHaveCount(0, { timeout: 10000 })
  // the tour can be restarted and closed with its own button too
  await page.getByRole('button', { name: /Help/ }).first().click()
  await page.getByRole('button', { name: 'Take the tour of this page' }).click()
  await page.getByRole('button', { name: 'Skip tour' }).click()
  await expect(page.getByRole('dialog', { name: /Tour/ })).toHaveCount(0)
})

test('glossary words explain themselves', async ({ page }) => {
  await page.goto('/observatory')
  await page.getByTestId('stats').getByRole('button', { name: 'Genetic variety' }).hover()
  await expect(page.getByRole('tooltip')).toContainText('How different the living creatures')
})

test('landing explains how it works with live creatures', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Five steps, real creatures' })).toBeVisible()
  await expect(page.getByText(/Right now \d+ creatures are alive/)).toBeVisible({ timeout: 15000 })
})

test('observatory lists emergent species', async ({ page }) => {
  await page.goto('/observatory')
  const panel = page.getByTestId('species-panel')
  await expect(panel).toContainText('Species alive', { timeout: 15000 })
  await expect(panel).toContainText('nobody designs them')
})

test('life story is labelled as a game and lets you follow a person', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('emb.toursSeen', '["/story"]'))
  await page.goto('/story?seed=7&year=120')
  await expect(page.getByText('STORY MODE · A GAME')).toBeVisible()
  await expect(page.getByText('Nothing here is research data')).toBeVisible()
  const log = page.getByTestId('chronicle')
  await expect(log).toContainText('became partners')
  await log.locator('button').filter({ hasText: /had a (son|daughter)/ }).first().click()
  await expect(page.getByTestId('person-card')).toContainText('Life story')
  await expect(page.getByTestId('person-card')).toContainText('was born to')
})
