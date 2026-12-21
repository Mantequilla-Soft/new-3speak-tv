// @vitest-environment jsdom
// Scripts, the guide and the tour (src/components/Scripts/ScriptsGuide.jsx,
// ScriptsTour.jsx, lib/scriptsTour.js). The guide on /scripts says why to plan, the six steps,
// working together and three things good to know; "Got it" and "Take the tour"
// only when asked for. The tour on a project goes through eight steps in one
// docked card: each opens its tab (onTab), rings what it talks about
// (data-tour-on) and takes it off again; Back, Next, Done, Skip, the arrow
// keys and Escape; it remembers that it was seen. Without the mood board it
// has seven steps.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const { default: ScriptsGuide } = await import('../../../src/components/Scripts/ScriptsGuide.jsx')
const { default: ScriptsTour } = await import('../../../src/components/Scripts/ScriptsTour.jsx')
const { TOUR_STEPS, guideSeen, markGuideSeen, tourSeen } = await import('../../../src/lib/scriptsTour.js')

beforeEach(() => { localStorage.clear() })

describe('ScriptsGuide', () => {
  it('says why to plan, the six steps, working together and what is good to know', () => {
    renderWithProviders(<ScriptsGuide />)
    expect(screen.getByRole('heading', { name: 'Plan your video before you film it' })).toBeInTheDocument()
    expect(screen.getByText(/Good videos are planned/)).toBeInTheDocument()
    for (const step of ['1. Write down the idea', '2. Move it along', '3. Write the script', '4. Plan the shots', '5. Sketch how it looks', '6. Film and upload']) {
      expect(screen.getByText(step)).toBeInTheDocument()
    }
    expect(screen.getByText('Work together')).toBeInTheDocument()
    expect(screen.getByText(/Share a project with anyone on Hive by their name/)).toBeInTheDocument()
    expect(screen.getByText(/only you and the people you share a project with/)).toBeInTheDocument()
    // Nothing to press when nothing was asked for (signed out).
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('offers Got it and Take the tour when given', async () => {
    const onDone = vi.fn()
    const onTour = vi.fn()
    const { user } = renderWithProviders(<ScriptsGuide onDone={onDone} onTour={onTour} />)
    await user.click(screen.getByRole('button', { name: 'Take the tour' }))
    expect(onTour).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Got it' }))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('remembers that it was seen', () => {
    expect(guideSeen()).toBe(false)
    markGuideSeen()
    expect(guideSeen()).toBe(true)
  })
})

// The parts of a project page the tour points at.
function Page({ tab }) {
  return (
    <div>
      <header data-tour="intro">head<span data-tour="share">people</span><div data-tour="film">actions</div></header>
      <div className="scripts-tabs" role="tablist">
        {['idea', 'script', 'shots', 'storyboard', 'mood'].map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-value={k}>{k}</button>
        ))}
      </div>
      <div data-tour="panel">panel</div>
    </div>
  )
}

// `slow`: the page selects the new tab only later, like the real page does
// through the address (search params).
function Harness({ hasMood = true, onClose = () => {}, slow = false }) {
  const [tab, setTab] = useState('idea')
  window.__tabs = window.__tabs || []
  const select = (t) => { window.__tabs.push(t); if (slow) setTimeout(() => setTab(t), 200); else setTab(t) }
  return (
    <>
      <Page tab={tab} />
      <ScriptsTour hasMood={hasMood} onTab={select} onClose={onClose} />
    </>
  )
}

const ringed = () => [...document.querySelectorAll('[data-tour-on]')].map((el) => el.getAttribute('data-tour') || `tab:${el.textContent}`)

describe('ScriptsTour', () => {
  beforeEach(() => { window.__tabs = [] })

  it('has eight steps in the order of the page', () => {
    expect(TOUR_STEPS.map((s) => s.key)).toEqual(['intro', 'idea', 'script', 'shots', 'storyboard', 'mood', 'share', 'film'])
  })

  it('walks through the steps: opens each tab, rings its part, Back goes back', async () => {
    const onClose = vi.fn()
    const { user } = renderWithProviders(<Harness onClose={onClose} />)
    const card = screen.getByRole('dialog', { name: 'This is the plan for one video' })
    expect(card).toHaveTextContent('Step 1 of 8')
    await waitFor(() => expect(ringed()).toEqual(['intro']))
    expect(window.__tabs).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'Idea: why people should watch' })).toHaveTextContent('Step 2 of 8')
    expect(window.__tabs).toEqual(['idea'])
    await waitFor(() => expect(ringed()).toEqual(['tab:idea', 'panel']))

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'Script: what you say' })).toBeInTheDocument()
    expect(window.__tabs).toEqual(['idea', 'script'])
    await waitFor(() => expect(ringed()).toEqual(['tab:script', 'panel']))

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('dialog', { name: 'Idea: why people should watch' })).toBeInTheDocument()
    await waitFor(() => expect(ringed()).toEqual(['tab:idea', 'panel']))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('rings the step\'s own tab even when the page selects it only later', async () => {
    const { user } = renderWithProviders(<Harness slow />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(ringed()).toEqual(['tab:idea', 'panel']))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(ringed()).toEqual(['tab:script', 'panel']))
    // Still on Script once the page has caught up, and only there.
    await waitFor(() => expect(screen.getByRole('tab', { name: 'script' })).toHaveAttribute('aria-selected', 'true'))
    expect(ringed()).toEqual(['tab:script', 'panel'])
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(ringed()).toEqual(['tab:shots', 'panel']))
  })

  it('ends with Film and upload, and Done closes it, takes the ring off and remembers it', async () => {
    const onClose = vi.fn()
    const { user } = renderWithProviders(<Harness onClose={onClose} />)
    for (let i = 0; i < 7; i++) await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'Film and upload' })).toHaveTextContent('Step 8 of 8')
    expect(screen.getByRole('dialog')).toHaveTextContent('Open this tour again with the ? button.')
    await waitFor(() => expect(ringed()).toEqual(['film']))
    expect(window.__tabs).toEqual(['idea', 'script', 'shots', 'storyboard', 'mood'])
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(tourSeen()).toBe(true)
  })

  it('the share step talks about sharing, comments and versions', async () => {
    const { user } = renderWithProviders(<Harness />)
    for (let i = 0; i < 6; i++) await user.click(screen.getByRole('button', { name: 'Next' }))
    const card = screen.getByRole('dialog', { name: 'Work on it together' })
    expect(card).toHaveTextContent('Share the project with anyone on Hive')
    expect(card).toHaveTextContent('Older versions of the script are under More.')
    await waitFor(() => expect(ringed()).toEqual(['share']))
  })

  it('Skip closes it on any step and remembers it', async () => {
    const onClose = vi.fn()
    const { user } = renderWithProviders(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(tourSeen()).toBe(true)
  })

  it('the arrow keys step and Escape closes; keys typed into a field do not count', async () => {
    const onClose = vi.fn()
    renderWithProviders(<><input aria-label="field" /><Harness onClose={onClose} /></>)
    act(() => { fireEvent.keyDown(document, { key: 'ArrowRight' }) })
    expect(screen.getByRole('dialog')).toHaveTextContent('Step 2 of 8')
    act(() => { fireEvent.keyDown(document, { key: 'ArrowRight' }) })
    act(() => { fireEvent.keyDown(document, { key: 'ArrowLeft' }) })
    expect(screen.getByRole('dialog')).toHaveTextContent('Step 2 of 8')
    act(() => { fireEvent.keyDown(screen.getByRole('textbox', { name: 'field' }), { key: 'ArrowRight' }) })
    expect(screen.getByRole('dialog')).toHaveTextContent('Step 2 of 8')
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('without the mood board it has seven steps and never opens that tab', async () => {
    const { user } = renderWithProviders(<Harness hasMood={false} />)
    expect(screen.getByRole('dialog')).toHaveTextContent('Step 1 of 7')
    for (let i = 0; i < 5; i++) await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'Work on it together' })).toHaveTextContent('Step 6 of 7')
    expect(window.__tabs).not.toContain('mood')
  })
})
