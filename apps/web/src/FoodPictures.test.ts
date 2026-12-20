// Food pictures (owner request 2026-12-20): which 3D picture each food and recipe gets.
import { describe, expect, it } from 'vitest'
import { PICTURE_KEYS, foodPictureUrl, pictureFor, recipePictureUrl, shoppingPictureUrl } from './lib/foodPictures'

describe('food pictures', () => {
  it('every picture the rules use was made', () => {
    const made = Object.keys(import.meta.glob('./assets/food3d/*.webp'))
    for (const key of PICTURE_KEYS) expect(made, key).toContain(`./assets/food3d/${key}.webp`)
  })

  it('finds the food in its English key or its name, in English or French', () => {
    expect(pictureFor('milk', 'Lait 2 %')).toBe('glass_of_milk')
    expect(pictureFor(null, 'Œufs')).toBe('egg')
    expect(pictureFor(null, 'Épinards')).toBe('leafy_green')
    expect(pictureFor(null, 'Cuisses de poulet')).toBe('poultry_leg')
    expect(pictureFor(null, 'Bœuf haché')).toBe('cut_of_meat')
    expect(pictureFor(null, 'Pommes')).toBe('red_apple')
    expect(pictureFor(null, 'Pommes de terre')).toBe('potato')
    expect(pictureFor(null, 'Patates douces')).toBe('roasted_sweet_potato')
    expect(pictureFor(null, 'Black pepper')).toBe('salt')
    expect(pictureFor(null, 'Red pepper')).toBe('bell_pepper')
    expect(recipePictureUrl('Stuffed peppers')).toContain('bell_pepper')
    expect(foodPictureUrl({ category: 'leftovers', name: 'Leftover chili' })).toContain('pot_of_food')
    expect(foodPictureUrl({ category: 'leftovers', name: 'Restes' })).toContain('takeout_box')
    expect(pictureFor(null, 'Beurre d’arachide')).toBe('peanuts')
    expect(pictureFor(null, 'Beurre')).toBe('butter')
    expect(pictureFor(null, 'Tomatoes')).toBe('tomato')
    expect(pictureFor(null, 'Frozen peas')).toBe('pea_pod')
    expect(pictureFor(null, 'Yogourt grec')).toBe('bowl_with_spoon')
    expect(pictureFor(null, 'Crème glacée')).toBe('ice_cream')
  })

  it('matches whole words only, so a word inside another is not taken', () => {
    expect(pictureFor(null, 'Hamburger buns')).toBe('hamburger')
    expect(pictureFor(null, 'Veau')).toBe('cut_of_meat')
    expect(pictureFor(null, 'Ailes de poulet')).toBe('poultry_leg')
    expect(pictureFor(null, 'Xyz')).toBeNull()
  })

  it('a food with no word gets its category’s picture', () => {
    expect(foodPictureUrl({ category: 'canned', name: 'Mystery' })).toContain('canned_food')
    expect(foodPictureUrl({ category: 'other', name: 'Mystery' })).toContain('fork_and_knife_with_plate')
  })

  it('a shopping line with no picture word shows its store aisle’s picture', () => {
    expect(shoppingPictureUrl('Trempette')).toContain('glass_of_milk')
    expect(shoppingPictureUrl('Lemons')).toContain('lemon')
    expect(shoppingPictureUrl('Mystery')).toContain('fork_and_knife_with_plate')
  })

  it('a recipe shows the dish its title names before its ingredients', () => {
    expect(recipePictureUrl('Chicken soup')).toContain('pot_of_food')
    expect(recipePictureUrl('Easy Creamy Butter Chicken-Style Curry')).toContain('curry_rice')
    expect(recipePictureUrl('Pâté chinois classique au bœuf')).toContain('pie')
    expect(recipePictureUrl('Spinach and Cheddar Frittata')).toContain('egg')
    expect(recipePictureUrl('Vegetable and Beef Stir-Fry')).toContain('steaming_bowl')
    expect(recipePictureUrl('Pasta Primavera')).toContain('spaghetti')
    expect(recipePictureUrl('Mystery bowl of joy', ['Chicken'])).toContain('steaming_bowl')
    expect(recipePictureUrl('Something special', ['Salmon', 'Rice'])).toContain('fish')
    expect(recipePictureUrl('Something special')).toContain('fork_and_knife_with_plate')
  })
})
