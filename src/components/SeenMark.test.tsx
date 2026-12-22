import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { saveResume } from '../lib/resume'
import SeenMark from './SeenMark'

beforeEach(() => localStorage.clear())

it('visto, parado no meio ou nada', () => {
  const { rerender, container } = render(<SeenMark seen={false} resumeKey="k" />)
  expect(container).toBeEmptyDOMElement()
  saveResume('k', 720, 1440)
  rerender(<SeenMark seen={false} resumeKey="k" />)
  expect(screen.getByText('Parou em 12:00')).toBeInTheDocument()
  expect(container.querySelector<HTMLElement>('.episode-progress')!.style.getPropertyValue('--done')).toBe('50%')
  rerender(<SeenMark seen resumeKey="k" />)
  expect(screen.getByText('✓ Visto')).toBeInTheDocument()
})
