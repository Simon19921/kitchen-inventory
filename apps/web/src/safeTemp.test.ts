import { describe, expect, it } from 'vitest'
import { lowTemperatures } from './lib/safeTemp'

const g = (name: string) => ({ name, quantity: null, status: 'have' as const, itemId: null })
const check = (step: string, ...foods: string[]) => lowTemperatures({ steps: [step], ingredients: foods.map(g) })[0]

describe('a temperature below Health Canada’s (2026-12-23)', () => {
  it('sees the American pork temperature, poultry and ground meat, in both languages and units', () => {
    expect(check('Cook the pork to an internal temperature of 145 °F.', 'Pork chops')).toBe('pork')
    expect(check('Cuire le porc jusqu’à une température interne de 63 °C.', 'Côtelettes de porc')).toBe('pork')
    expect(check('Roast until a thermometer reads 160F.', 'Chicken breasts')).toBe('poultry')
    expect(check('Griller jusqu’à ce que l’intérieur atteigne 65 °C.', 'Bœuf haché')).toBe('ground')
    expect(check('Cook until it reaches 145 degrees F.', 'Pork loin', 'Carrots')).toBe('pork')
  })

  it('says nothing of safe ones, ovens, beef cuts, or a step it can’t be sure of', () => {
    expect(check('Cook the pork to an internal temperature of 160 °F (71 °C).', 'Pork chops')).toBeNull()
    expect(check('Cook the chicken until it reaches 165 °F.', 'Chicken')).toBeNull()
    expect(check('Bake the pork at 180 °C until the inside is cooked.', 'Pork')).toBeNull()
    expect(check('Roast to an internal temperature of 57 °C.', 'Beef roast')).toBeNull()
    expect(check('Cook the pork sous vide at 60 °C.', 'Pork')).toBeNull()
    expect(check('Cook the beef until it reaches 57 °C.', 'Beef roast', 'Pork belly')).toBe('pork')
  })
})
