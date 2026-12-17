import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Root } from '../Root'
import type { Services } from '../services/types'

export function renderApp(services: Services | null, path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Root services={services} />
    </MemoryRouter>,
  )
}
