// The unit for cooking temperatures (owner request 2027-01-01), kept on this phone like the
// color: it is how this person reads a recipe, not the household's. Until they choose, it follows
// their units (imperial: °F, metric: °C).
import { useSyncExternalStore } from 'react'
import type { TemperatureUnit } from '../lib/temperature'
import { useMyProfile } from './household'

const KEY = 'temperature'

// The choice on this phone. In private mode (no storage), it lasts until the app is closed.
let unsaved: TemperatureUnit | null = null
const listeners = new Set<() => void>()

export function savedTemperature(): TemperatureUnit | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'c' || v === 'f' ? v : unsaved
  } catch {
    return unsaved
  }
}

export function saveTemperature(unit: TemperatureUnit) {
  try {
    localStorage.setItem(KEY, unit)
  } catch {
    unsaved = unit
  }
  listeners.forEach((l) => l())
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  window.addEventListener('storage', onChange)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** The unit cooking temperatures are shown in: the one chosen on this phone, else by the units. */
export function useTemperature(): TemperatureUnit {
  const chosen = useSyncExternalStore(subscribe, savedTemperature, () => null)
  const units = useMyProfile()?.units
  return chosen ?? (units === 'imperial' ? 'f' : 'c')
}
