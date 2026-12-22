// What a screen keeps while the app is open so that leaving it loses nothing (an unfinished photo
// review). In memory only: never saved on the phone, gone when the app closes or on sign-out.
const kept = new Map<string, { value: unknown; at: number }>()

export function keepInMemory(key: string, value: unknown) {
  if (value === null) kept.delete(key)
  else kept.set(key, { value, at: Date.now() })
}

export function fromMemory<T>(key: string, maxAgeMs: number): T | null {
  const entry = kept.get(key)
  return entry && Date.now() - entry.at < maxAgeMs ? (entry.value as T) : null
}

const alsoClear: (() => void)[] = []

/** What else lives in memory and must go on sign-out. */
export function onClearMemory(clear: () => void) {
  alsoClear.push(clear)
}

export function clearMemory() {
  kept.clear()
  for (const clear of alsoClear) clear()
}
