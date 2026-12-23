/** Remembers a function's answer for each text: names are compared with the whole inventory, the
 *  same ones thousands of times on a screen of recipes. Emptied when it grows (typing in a field
 *  gives a new text at each letter). The answers are shared: never change one. */
export function remember<T>(of: (text: string) => T, most = 5000): (text: string) => T {
  const known = new Map<string, T>()
  return (text) => {
    if (known.has(text)) return known.get(text) as T
    const answer = of(text)
    if (known.size >= most) known.clear()
    known.set(text, answer)
    return answer
  }
}
