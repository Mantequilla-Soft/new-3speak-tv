// @vitest-environment jsdom
// The live room's points shop in the site language (ShopLabels of
// @snapie/hangouts-react, read as liveShop.<key> by openpods/shopLabels.js),
// and the stream page's "Use points" tile (StreamPointsButton), which opens the
// SDK's menu with them and never shows for the host, a guest or signed out.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../../src/i18n'
import { LANGUAGE_CODES } from '../../../src/i18n/languages.js'

const m = vi.hoisted(() => ({ props: null, ctx: null, store: null }))
vi.mock('@snapie/hangouts-react', () => ({
  useStreamContext: () => m.ctx,
  PointsShopActions: (props) => { m.props = props; return <div role="dialog">{props.labels.menuTitle}</div> },
}))
vi.mock('../../../src/lib/store', () => ({ useAppStore: (sel) => sel(m.store) }))
vi.mock('../../../src/hive-api/aioha', () => ({ withHiveAuthWaiting: (fn) => fn }))

const { DEFAULT_SHOP_LABELS } = await import('@snapie/hangouts-react/dist/lib/shopLabels.js')
const { SHOP_LABEL_KEYS, shopLabelsFrom } = await import('../../../src/components/openpods/shopLabels.js')
const { default: StreamPointsButton } = await import('../../../src/components/openpods/StreamPointsButton.jsx')

const ROOT = path.resolve(__dirname, '../../../src/locales')
const read = (lang) => JSON.parse(fs.readFileSync(path.join(ROOT, lang, 'liveShop.json'), 'utf8'))
const singleBraces = (s) => [...String(s).matchAll(/(?<!\{)\{(\w+)\}(?!\})/g)].map((x) => x[1]).sort()

describe('shop labels', () => {
  it('reads exactly the keys the SDK has', () => {
    expect([...SHOP_LABEL_KEYS].sort()).toEqual(Object.keys(DEFAULT_SHOP_LABELS).sort())
  })

  it.each(LANGUAGE_CODES)('%s has every key with the SDK placeholders', (lang) => {
    const labels = read(lang)
    for (const k of SHOP_LABEL_KEYS) {
      expect(typeof labels[k], `${lang} ${k}`).toBe('string')
      expect(singleBraces(labels[k]), `${lang} ${k}`).toEqual(singleBraces(DEFAULT_SHOP_LABELS[k]))
    }
  })

  it('a missing text falls back to the SDK English', () => {
    const out = shopLabelsFrom((k) => (k === 'liveShop.buy' ? 'Kaufen für {points}' : k))
    expect(out).toEqual({ buy: 'Kaufen für {points}' })
  })
})

describe('the Use points tile', () => {
  beforeEach(async () => {
    m.props = null
    m.ctx = { roomName: 'alice-abc1234', isGuest: false, hostIdentity: 'alice' }
    m.store = { authenticated: true, user: 'fan' }
    await i18n.changeLanguage('en')
  })

  it('opens the SDK menu on the room and its host, in the site language', async () => {
    render(<StreamPointsButton />)
    await userEvent.click(screen.getByRole('button', { name: /Use points/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Spend your points')
    expect(m.props).toMatchObject({ roomName: 'alice-abc1234', host: 'alice', defaultOpen: true })
  })

  it('not for the host, a guest or signed out', () => {
    m.store = { authenticated: true, user: 'alice' }
    const { container, rerender } = render(<StreamPointsButton />)
    expect(container.innerHTML).toBe('')
    m.store = { authenticated: true, user: 'fan' }
    m.ctx = { ...m.ctx, isGuest: true }
    rerender(<StreamPointsButton variant="rail" />)
    expect(container.innerHTML).toBe('')
    m.ctx = { ...m.ctx, isGuest: false }
    m.store = { authenticated: false, user: null }
    rerender(<StreamPointsButton />)
    expect(container.innerHTML).toBe('')
  })
})
