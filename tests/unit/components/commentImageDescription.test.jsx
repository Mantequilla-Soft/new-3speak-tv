// @vitest-environment jsdom
import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
const { CommentDropZone } = await import('../../../src/components/playVideo/commentTools.jsx')

function Box({ start }) {
  const [value, setValue] = useState(start)
  return <CommentDropZone value={value} setValue={setValue}><textarea aria-label="comment" value={value} readOnly /></CommentDropZone>
}
const A = 'https://images.hive.blog/a.png'
const B = 'https://images.hive.blog/b.png'

describe('describing a picture in a comment', () => {
  it('writes the description into the right picture, without brackets, and back to "image" when emptied', async () => {
    const { user } = renderWithProviders(<Box start={`Hi ![image](${A}) and ![image](${B})`} />)
    const [, second] = screen.getAllByLabelText('Describe this picture')
    expect(second).toHaveValue('')
    await user.click(second)
    await user.paste('a red [car]')
    expect(screen.getByLabelText('comment')).toHaveValue(`Hi ![image](${A}) and ![a red car](${B})`)
    await user.clear(screen.getAllByLabelText('Describe this picture')[1])
    expect(screen.getByLabelText('comment')).toHaveValue(`Hi ![image](${A}) and ![image](${B})`)
  })
})
