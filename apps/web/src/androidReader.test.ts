import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

// The script the Android app runs in a recipe page for "Use this recipe" (android/).
const source = readFileSync(resolve(__dirname, '../../../android/app/src/main/assets/recipe-reader.js'), 'utf8')
type Read = { url: string; title: string; text: string }
const read = (): Read => new Function(`return ${source.replace(/^\s*\/\/.*$/gm, '').trim()}`)() as Read

function page(body: string, title = 'Pâté chinois | Ricardo') {
  document.title = title
  document.body.innerHTML = body
}

afterEach(() => {
  window.getSelection()?.removeAllRanges()
  document.body.innerHTML = ''
})

const LD = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebPage', name: 'Ricardo' },
    {
      '@type': ['Recipe', 'NewsArticle'],
      name: 'Pâté chinois',
      recipeYield: ['6', '6 portions'],
      totalTime: 'PT1H',
      recipeIngredient: ['1 lb (450 g) bœuf haché', '<b>2 tasses</b> de maïs en crème', 'Purée de pommes de terre &amp; beurre'],
      recipeInstructions: [
        { '@type': 'HowToSection', name: 'Viande', itemListElement: [{ '@type': 'HowToStep', text: 'Dorer le bœuf.' }] },
        { '@type': 'HowToStep', text: 'Étager le maïs puis la purée.' },
        'Cuire 30 minutes.',
      ],
    },
  ],
}

describe('Use this recipe (Android app): what the page gives the app', () => {
  it('the recipe described for search engines, as text: title, servings, time, ingredients and steps', () => {
    page(`<script type="application/ld+json">${JSON.stringify(LD)}</script><main>Ads and comments</main>`)
    const r = read()
    expect(r.title).toBe('Pâté chinois | Ricardo')
    expect(r.url).toBe(location.href)
    expect(r.text).toBe(
      [
        'Pâté chinois',
        'Servings: 6',
        'Total time: PT1H',
        '',
        'Ingredients:',
        '- 1 lb (450 g) bœuf haché',
        '- 2 tasses de maïs en crème',
        '- Purée de pommes de terre & beurre',
        '',
        'Steps:',
        '1. Viande:',
        '2. Dorer le bœuf.',
        '3. Étager le maïs puis la purée.',
        '4. Cuire 30 minutes.',
      ].join('\n'),
    )
  })

  it('words the person selected come first when there are enough of them', () => {
    const words = 'Mélanger la farine, le sucre et les œufs. '.repeat(5)
    page(`<script type="application/ld+json">${JSON.stringify(LD)}</script><p id="sel">${words}</p>`)
    const range = document.createRange()
    range.selectNodeContents(document.getElementById('sel')!)
    window.getSelection()!.addRange(range)
    expect(read().text).toBe(words.trim())

    // A few words selected by mistake: the recipe is used.
    range.selectNodeContents(document.getElementById('sel')!.firstChild!)
    range.setEnd(document.getElementById('sel')!.firstChild!, 10)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    expect(read().text).toMatch(/^Pâté chinois\n/)
  })

  it('broken or unrelated JSON-LD is skipped; without a recipe, the main text of the page, cut to 19,000 characters', () => {
    page(
      `<script type="application/ld+json">{ not json</script>
       <script type="application/ld+json">{"@type":"Organization","name":"Site"}</script>
       <script type="application/ld+json">{"@type":"Recipe","name":"Empty"}</script>
       <nav>Menu</nav><main><h1>Soupe</h1>\n\n\n<p>${'Ajouter le bouillon. '.repeat(1200)}</p></main>`,
    )
    const r = read()
    expect(r.text.startsWith('Soupe\n')).toBe(true)
    expect(r.text).not.toContain('Menu')
    expect(r.text).toHaveLength(19000)
  })

  it('steps given as one string with one step per line, and a recipe found under mainEntity', () => {
    page(
      `<script type="application/ld+json">${JSON.stringify({
        '@type': 'WebPage',
        mainEntity: { '@type': 'Recipe', name: 'Crêpes', recipeIngredient: '2 œufs', recipeInstructions: 'Fouetter.\nCuire.' },
      })}</script>`,
    )
    expect(read().text).toBe('Crêpes\n\nIngredients:\n- 2 œufs\n\nSteps:\n1. Fouetter.\n2. Cuire.')
  })
})
