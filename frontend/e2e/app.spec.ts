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

test.describe('Evolve game', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('emb.toursSeen', '["/evolve","/evolve#play"]')
      localStorage.setItem('emb.reduceMotion', '1')
      localStorage.removeItem('emb.evolve.autosave')
    })
  })

  test('play: divide, choose a mutation, and see the next generation', async ({ page }) => {
    await page.goto('/evolve?seed=1')
    await expect(page.getByText('A GAME · NOT RESEARCH DATA')).toBeVisible()
    await page.getByTestId('begin').click()
    await expect(page.getByTestId('generation')).toHaveText('0', { timeout: 10000 })
    await expect(page.getByTestId('evolve-game')).toHaveAttribute('data-colour', 'off')
    await page.waitForFunction(() => !document.querySelector('[data-testid=cinematic]'))
    await page.evaluate(() => (window as unknown as { __evolve: { feed: () => void } }).__evolve.feed())
    await page.keyboard.press(' ')
    await expect(page.getByTestId('mutation-choice')).toBeVisible()
    await page.getByTestId('offer-none').click()
    await expect(page.getByTestId('generation')).toHaveText('1')
    await page.getByTestId('tab-dna').click()
    await expect(page.getByTestId('dna-viewer')).toContainText('Body plan')
    await page.getByTestId('tab-family').click()
    await expect(page.getByTestId('ancestry')).toContainText('Tree of life')
  })

  test('colour unlocks when eyes evolve', async ({ page }) => {
    await page.goto('/evolve')
    await page.getByTestId('begin').click()
    await page.waitForFunction(() => !document.querySelector('[data-testid=cinematic]'))
    await page.evaluate(() => {
      const ev = (window as unknown as { __evolve: { state: () => { player: { id: number }; orgs: { id: number; g: { t: Record<string, number> } }[] } } }).__evolve
      const s = ev.state()
      s.orgs.find((o) => o.id === s.player.id)!.g.t.eyes = 2
    })
    await expect(page.getByTestId('evolve-game')).toHaveAttribute('data-colour', 'on', { timeout: 10000 })
  })

  test('rewind creates an alternate timeline; saves download and load back', async ({ page }) => {
    await page.goto('/evolve?seed=2')
    await page.getByTestId('begin').click()
    await page.waitForFunction(() => !document.querySelector('[data-testid=cinematic]'))
    await page.getByRole('button', { name: 'Speed 8 times' }).click()
    await page.waitForTimeout(3000)
    await page.getByTestId('tab-timeline').click()
    const snaps = page.getByTestId('snapshots').getByRole('button', { name: 'Go back' })
    await expect(snaps.nth(1)).toBeVisible()
    await snaps.last().click()
    await page.getByRole('button', { name: 'Play' }).first().click()
    await expect(page.getByTestId('branches').locator('li')).toHaveCount(2, { timeout: 10000 })

    await page.getByRole('button', { name: 'Game' }).click()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()])
    const file = await dl.path()
    await page.getByRole('button', { name: 'Game' }).click()
    await page.getByRole('button', { name: 'Save and quit' }).click()
    await page.getByTestId('load-file').setInputFiles(file!)
    await expect(page.getByTestId('status')).toBeVisible()
    await page.getByTestId('tab-timeline').click()
    await expect(page.getByTestId('branches').locator('li')).toHaveCount(2)
  })

  test('extinction ends in a personal recap with a way back', async ({ page }) => {
    await page.goto('/evolve?seed=3')
    await page.getByTestId('begin').click()
    await page.waitForFunction(() => !document.querySelector('[data-testid=cinematic]'))
    await page.waitForTimeout(2000)
    await page.evaluate(() => (window as unknown as { __evolve: { endLineage: () => void } }).__evolve.endLineage())
    const recap = page.getByTestId('recap')
    await expect(recap).toContainText('The story of the', { timeout: 15000 })
    await expect(recap).toContainText('Your lineage began as')
    await expect(page.getByTestId('recap-rewind')).toBeVisible()
  })
})

test.describe('Evolve Stage 2', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('emb.toursSeen', '["/evolve","/evolve#play","/evolve#planet"]')
      localStorage.setItem('emb.reduceMotion', '1')
      localStorage.removeItem('emb.evolve.autosave')
    })
  })
  type Hook = { __planet: { state: () => { influence: number; pending: unknown }; run: (n: number) => void } }

  test('a living planet: choose an adaptation, split into parallel worlds, save and load', async ({ page }) => {
    await page.goto('/evolve')
    await page.getByTestId('begin-planet').click()
    await expect(page.getByTestId('myr')).toContainText('million years ago', { timeout: 10000 })
    await page.waitForFunction(() => !document.querySelector('[data-testid=cinematic]'))
    await expect(page.getByTestId('tree-of-life')).toContainText('in your lineage')
    // spur a split of your own species and choose how it adapts
    await page.evaluate(() => { const s = (window as unknown as Hook).__planet.state(); s.influence = 10 })
    if (!(await page.getByTestId('adaptation-choice').count())) await page.getByTestId('tool-spur').click()
    await expect(page.getByTestId('adaptation-choice')).toBeVisible()
    await page.getByTestId('adapt-0').click()
    await expect(page.getByTestId('adaptation-choice')).toHaveCount(0)
    await page.getByTestId('ptab-species').click()
    await expect(page.getByTestId('species-panel2')).toContainText('How it evolved')
    // parallel worlds: keep world B, which becomes a new timeline
    await page.getByTestId('open-parallel').click()
    await expect(page.getByTestId('parallel')).toBeVisible()
    await page.getByTestId('world-1').click()
    await page.getByTestId('ptab-timeline').click()
    await expect(page.getByTestId('planet-branches').locator('li')).toHaveCount(2)
    // save and load
    await page.getByRole('button', { name: 'Game' }).click()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save2').click()])
    const file = await dl.path()
    await page.getByRole('button', { name: 'Game' }).click()
    await page.getByRole('button', { name: 'Save and quit' }).click()
    await page.getByTestId('load-file').setInputFiles(file!)
    await expect(page.getByTestId('planet-game')).toBeVisible()
    await page.getByTestId('ptab-timeline').click()
    await expect(page.getByTestId('planet-branches').locator('li')).toHaveCount(2)
  })

  test('a multicellular Stage 1 lineage can move on to Stage 2', async ({ page }) => {
    await page.goto('/evolve?seed=4')
    await page.getByTestId('begin').click()
    await page.waitForFunction(() => !document.querySelector('[data-testid=cinematic]'))
    await page.evaluate(() => {
      const ev = (window as unknown as { __evolve: { state: () => { player: { id: number }; orgs: { id: number; g: { t: Record<string, number> } }[] } } }).__evolve
      const s = ev.state()
      Object.assign(s.orgs.find((o) => o.id === s.player.id)!.g.t, { size: 2, body: 2 })
    })
    await page.getByTestId('go-stage2').click()
    await expect(page.getByTestId('planet-game')).toBeVisible({ timeout: 10000 })
    await page.waitForFunction(() => !document.querySelector('[data-testid=cinematic]'))
    await expect(page.getByTestId('tree-of-life')).toContainText('in your lineage')
  })
})

test.describe('Evolve Stage 3', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('emb.toursSeen', '["/evolve","/evolve#play","/evolve#planet","/evolve#life"]')
      localStorage.setItem('emb.reduceMotion', '1')
      localStorage.removeItem('emb.evolve.autosave')
    })
  })
  const calm = (page: import('@playwright/test').Page) => page.waitForFunction(() => !document.querySelector('[data-testid=cinematic]'), null, { timeout: 30000 })

  test('one life: from the womb to birth, growing up, and an alternate life', async ({ page }) => {
    await page.goto('/evolve')
    await page.getByTestId('begin-life').click()
    await calm(page)
    await expect(page.getByTestId('life-age')).toContainText('Week 0 of 40')
    while (await page.getByTestId('womb-next').count()) await page.getByTestId('womb-next').click()
    await page.getByLabel('Your name').fill('Wren')
    await page.getByTestId('be-born').click()
    await calm(page)
    await expect(page.getByTestId('life-name')).toContainText('Wren')
    await expect(page.getByTestId('life-age')).toContainText('0 years old')
    for (let y = 0; y < 4; y++) {
      await calm(page)
      while (await page.getByTestId('life-event').count()) {
        await calm(page)
        if (await page.getByTestId('event-ok').count()) await page.getByTestId('event-ok').click()
        else await page.getByTestId('life-event').locator('button').first().click()
      }
      await page.getByTestId('age-up').click()
    }
    await calm(page)
    while (await page.getByTestId('life-event').count()) { await calm(page); if (await page.getByTestId('event-ok').count()) await page.getByTestId('event-ok').click(); else await page.getByTestId('life-event').locator('button').first().click() }
    await expect(page.getByTestId('life-age')).toContainText('4 years old')
    await expect(page.getByTestId('actions')).toContainText('Play outside')
    await page.getByTestId('act-play').click()
    // rewind to birth and live differently
    await page.getByTestId('ltab-timeline').click()
    await page.getByTestId('life-timeline').getByRole('button', { name: 'Go back' }).last().click()
    await calm(page)
    while (await page.getByTestId('life-event').count()) { if (await page.getByTestId('event-ok').count()) await page.getByTestId('event-ok').click(); else await page.getByTestId('life-event').locator('button').first().click() }
    if (await page.getByTestId('womb-next').count()) await page.getByTestId('womb-next').click()
    else await page.getByTestId('age-up').click()
    await calm(page)
    await page.getByTestId('ltab-timeline').click()
    await expect(page.getByTestId('lives').locator('li')).toHaveCount(2)
  })

  test('a sapient Stage 2 lineage can live one life', async ({ page }) => {
    await page.goto('/evolve')
    await page.getByTestId('begin-planet').click()
    await calm(page)
    await page.evaluate(() => {
      const s = (window as unknown as { __planet: { state: () => { unlocked: string[]; clade: number; species: { id: number; clade: number; t: Record<string, number> }[] } } }).__planet.state()
      const me = s.species.find((x) => x.id === s.clade)!
      Object.assign(me.t, { skeleton: 2, limbs: 3, realm: 2, eyes: 2, warm: 1, social: 2, brain: 6 })
      s.unlocked.push('sapience')
    })
    await page.getByTestId('go-stage3').click()
    await expect(page.getByTestId('life-game')).toBeVisible({ timeout: 10000 })
    await calm(page)
    await expect(page.getByTestId('life-age')).toContainText('Week 0')
  })
})
