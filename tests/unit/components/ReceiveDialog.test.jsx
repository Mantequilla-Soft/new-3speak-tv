// @vitest-environment jsdom
// The wallet's Receive window (components/Wallet/ReceiveDialog.jsx): a QR code
// of the account, and optionally an amount, a coin and a memo to ask for
// (owner 2026-11-12). The QR image is stood in for by its text.
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'
import { parseScannedRecipient } from '../../../src/lib/scannedRecipient.js'

vi.mock('qrcode.react', () => ({ QRCodeSVG: ({ value }) => <output data-testid="qr">{value}</output> }))

const { default: ReceiveDialog } = await import('../../../src/components/Wallet/ReceiveDialog.jsx')

const mount = () => renderWithProviders(<ReceiveDialog open onClose={vi.fn()} user="badadib" />)
const qr = () => screen.getByTestId('qr').textContent

describe('the Receive window', () => {
  it('shows the plain account name until something is asked for', () => {
    mount()
    expect(qr()).toBe('badadib')
    expect(screen.getByText(/Anyone can send HIVE or HBD/)).toBeInTheDocument()
  })

  it('an amount and a coin go into the code, and the line under it says so', async () => {
    const { user } = mount()
    await user.type(screen.getByLabelText('Ask for an amount (optional)'), '5')
    await user.click(screen.getByRole('radio', { name: 'HIVE' }))
    expect(parseScannedRecipient(qr())).toEqual({ to: 'badadib', amount: '5.000', coin: 'HIVE' })
    expect(screen.getByText(/asks for 5\.000 HIVE/)).toBeInTheDocument()
  })

  it('a memo goes in too, also without an amount', async () => {
    const { user } = mount()
    await user.type(screen.getByLabelText('Memo (optional)'), 'Invoice 42')
    expect(parseScannedRecipient(qr())).toEqual({ to: 'badadib', memo: 'Invoice 42' })
    expect(screen.getByText(/fills in your account name and the memo/)).toBeInTheDocument()
  })

  it("opens on the coin it is given (a coin tile's Receive)", () => {
    renderWithProviders(<ReceiveDialog open onClose={vi.fn()} user="badadib" coin="HIVE" />)
    expect(screen.getByRole('radio', { name: 'HIVE' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'HBD' })).toHaveAttribute('aria-checked', 'false')
  })
})

describe('the Receive window: points', () => {
  it('no Points chip unless the points server sends points', () => {
    mount()
    expect(screen.queryByRole('radio', { name: 'Points' })).not.toBeInTheDocument()
  })

  it('Points as the start coin: on Points with the points server, else HBD', () => {
    const { unmount } = renderWithProviders(<ReceiveDialog open onClose={vi.fn()} user="badadib" points coin="POINTS" />)
    expect(screen.getByRole('radio', { name: 'Points' })).toHaveAttribute('aria-checked', 'true')
    expect(qr()).toMatch(/\/wallet\?send=points&to=badadib$/)
    unmount()
    renderWithProviders(<ReceiveDialog open onClose={vi.fn()} user="badadib" coin="POINTS" />)
    expect(screen.queryByRole('radio', { name: 'Points' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'HBD' })).toHaveAttribute('aria-checked', 'true')
  })

  it('on Points the code is a 3Speak link asking for whole points, and there is no memo', async () => {
    const { user } = renderWithProviders(<ReceiveDialog open onClose={vi.fn()} user="badadib" points />)
    await user.click(screen.getByRole('radio', { name: 'Points' }))
    expect(screen.queryByLabelText('Memo (optional)')).not.toBeInTheDocument()
    expect(screen.getByText('Anyone on 3Speak can scan this code to send you points.')).toBeInTheDocument()
    expect(qr()).toMatch(/\/wallet\?send=points&to=badadib$/)
    await user.type(screen.getByLabelText('Ask for an amount (optional)'), '500')
    expect(parseScannedRecipient(qr())).toEqual({ to: 'badadib', coin: 'POINTS', amount: '500' })
    expect(screen.getByText('Scanning this code on 3Speak asks for 500 points.')).toBeInTheDocument()
  })
})
