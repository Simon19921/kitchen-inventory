/** "A, B and C" in the given language. Very old browsers have no `Intl.ListFormat`: "A, B, C". */
export const joinNames = (names: string[], language?: string) =>
  typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(language).format(names) : names.join(', ')
