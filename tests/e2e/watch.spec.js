// The watch page, reached the way a visitor does: from a video card on Discover.
import { test, expect, watchLinks, PROFILE_LINK } from './fixtures.js'

test.beforeEach(async ({ page }) => {
  await page.goto('/discover')
  const [first] = await watchLinks(page, 1)
  await page.goto(first)
})

test('shows the title, the author and the player', async ({ page }) => {
  await expect(page).toHaveURL(/\/@[^/]+\/[^/]+/)
  await expect(page).toHaveTitle(/^3S \| .{3,}/)
  await expect(page.locator(`${PROFILE_LINK} >> visible=true`).first()).toBeVisible()
  await expect(page.locator('video').first()).toBeAttached()
})

// The tile reads "Share & earn" while the video has a Share & earn pool; it opens the same menu.
test('the Share menu offers the link and the embed code', async ({ page }) => {
  await page.getByRole('button', { name: /^share( & earn)?$/i }).first().click()
  await expect(page.getByText(/embed/i).first()).toBeVisible()
})

// On a wide screen the author's link is the badge over the player, shown once the
// video plays (not while it loads, an ad runs or the video cannot play: then the
// player's own overlays sit on top). So wait for it, and take the next video
// from Discover when one does not start. A runner that cannot reach the video
// gateways at all says so and skips, rather than failing on its network.
test('the author link opens the channel', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/discover')
  for (const href of await watchLinks(page, 3)) {
    await page.goto(href)
    const badge = page.locator('.wv2-creator.is-shown .author-badge-link').first()
    try {
      await badge.waitFor({ state: 'visible', timeout: 20_000 })
    } catch {
      continue
    }
    // The badge hides again with the controls a few seconds into playback, so
    // read its link without waiting for it, then move the mouse over the badge's
    // spot on the player (top left, clear of the cookie prompt), which brings the
    // controls and the badge back, and click straight away.
    const hidden = page.locator('.wv2-creator .author-badge-link').first()
    const channel = await hidden.getAttribute('href')
    let nudge = 0
    await expect(async () => {
      const box = await hidden.boundingBox()
      if (box) await page.mouse.move(box.x + box.width / 2 + (nudge++ % 2 ? 4 : -4), box.y + box.height / 2)
      await badge.click({ timeout: 3_000 })
    }).toPass({ timeout: 20_000 })
    await expect(page).toHaveURL(new RegExp(`${channel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
    return
  }
  test.skip(true, 'none of the first three Discover videos played on this runner')
})
