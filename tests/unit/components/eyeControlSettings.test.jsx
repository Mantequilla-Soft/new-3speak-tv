// @vitest-environment jsdom
// The Eye control card in Settings (components/EyeControl/EyeControlSettings.jsx):
// what it says about the camera is there before anything is switched on.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import '../../../src/i18n'
import EyeControlSettings from '../../../src/components/EyeControl/EyeControlSettings'
import { useEyeControl } from '../../../src/lib/eyeControl/store'

const camera = vi.fn()
beforeEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  camera.mockReset()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: camera } })
  useEyeControl.setState({ on: false, training: null, wish: 'go', run: 0, options: { press: 'look', ms: 1500, autoStart: false } })
})

describe('Eye control in Settings', () => {
  it('is off, experimental, and says what happens with the camera picture', () => {
    render(<EyeControlSettings />)
    expect(screen.getByText('Experimental')).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'Use eye control' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText(/never saved and never sent, not to 3Speak/)).toBeTruthy()
    expect(screen.getByText(/list of numbers, no picture/)).toBeTruthy()
    expect(camera).not.toHaveBeenCalled()
  })

  it('switching it on closes Settings and starts it', () => {
    const onClose = vi.fn()
    render(<EyeControlSettings onClose={onClose} />)
    fireEvent.click(screen.getByRole('switch', { name: 'Use eye control' }))
    expect(onClose).toHaveBeenCalled()
    expect(useEyeControl.getState()).toMatchObject({ on: true, wish: 'go' })
  })

  it('offers Teach again, Delete and Start by itself only once there is a training', () => {
    const { rerender } = render(<EyeControlSettings />)
    expect(screen.queryByText('Delete my training')).toBeNull()
    expect(screen.queryByText('Start by itself')).toBeNull()
    useEyeControl.setState({ training: { at: Date.now(), error: 48 } })
    rerender(<EyeControlSettings />)
    expect(screen.getByText(/about 48 pixels off/)).toBeTruthy()
    fireEvent.click(screen.getByText('Delete my training'))
    expect(useEyeControl.getState().training).toBeNull()
  })

  it('remembers how to press', () => {
    render(<EyeControlSettings />)
    fireEvent.click(screen.getByRole('tab', { name: 'Raising my eyebrows' }))
    expect(JSON.parse(localStorage.getItem('3speak_eye_control')).press).toBe('brow')
    expect(screen.queryByText('How long to look')).toBeNull()
  })

  it('says so when the browser has no camera access', () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
    render(<EyeControlSettings />)
    expect(screen.getByText(/cannot use a camera here/)).toBeTruthy()
    expect(screen.queryByRole('switch')).toBeNull()
  })
})
