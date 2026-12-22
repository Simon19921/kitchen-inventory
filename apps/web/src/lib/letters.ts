/** "Œufs" and "bœuf" are typed "oeufs" and "boeuf" on most keyboards: œ and æ as two letters, so
 *  both spellings compare the same (owner report 2026-12-22). Accents are left to the caller. */
export const twoLetters = (s: string) => s.replace(/œ/g, 'oe').replace(/Œ/g, 'Oe').replace(/æ/g, 'ae').replace(/Æ/g, 'Ae')
