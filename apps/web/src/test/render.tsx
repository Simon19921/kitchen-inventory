import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Root } from '../Root'
import { browserPushDevice, PushDeviceContext, type PushDevice } from '../lib/push'
import type { Services } from '../services/types'

export function renderApp(services: Services | null, path = '/', device: PushDevice = browserPushDevice) {
  return render(
    <PushDeviceContext.Provider value={device}>
      <MemoryRouter initialEntries={[path]}>
        <Root services={services} />
      </MemoryRouter>
    </PushDeviceContext.Provider>,
  )
}
