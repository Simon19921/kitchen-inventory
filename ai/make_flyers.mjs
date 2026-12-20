// Makes the flyer pages of the flyer eval (ai/flyer-cases.json): made-up stores, brands and
// prices drawn as HTML and saved like a phone screenshot (1080 px wide, JPEG). No real flyer is
// copied. Run after changing a page: node ai/make_flyers.mjs (needs Playwright's Chromium).
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

// Playwright is installed on the machine, not in this repo (as for e2e/).
const { chromium } = createRequire(import.meta.url)('playwright')
const out = fileURLToPath(new URL('flyers/', import.meta.url))

const tile = ({ name, detail = '', price, unit = '', note = '', tag = '' }) => `
  <div class="tile">
    ${tag ? `<div class="tag">${tag}</div>` : ''}
    <div class="art"></div>
    <div class="name">${name}</div>
    <div class="detail">${detail}</div>
    <div class="price">${price}<small>${unit}</small></div>
    <div class="note">${note}</div>
  </div>`

const page = (header, footer, tiles) => `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; width: 1080px; font-family: 'DejaVu Sans', Arial, sans-serif; background: #fff8e8; }
  header { background: #1f6f43; color: #fff; padding: 36px 40px; }
  header h1 { margin: 0; font-size: 64px; } header p { margin: 8px 0 0; font-size: 36px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; padding: 28px; }
  .tile { position: relative; background: #fff; border-radius: 18px; padding: 24px; min-height: 360px; box-shadow: 0 2px 6px #0002; }
  .art { height: 110px; border-radius: 12px; background: repeating-linear-gradient(45deg, #f3d9a4, #f3d9a4 14px, #f8e7c4 14px, #f8e7c4 28px); margin-bottom: 14px; }
  .name { font-size: 36px; font-weight: bold; } .detail { font-size: 26px; color: #555; margin-top: 4px; }
  .price { font-size: 76px; font-weight: 900; color: #c62828; margin-top: 10px; } .price small { font-size: 32px; margin-left: 6px; }
  .note { font-size: 24px; color: #333; } .tag { position: absolute; top: 18px; right: 18px; background: #ffd54f; padding: 6px 14px; border-radius: 10px; font-size: 24px; font-weight: bold; }
  footer { padding: 10px 40px 40px; font-size: 24px; color: #555; }
</style></head><body><header>${header}</header><div class="grid">${tiles.map(tile).join('')}</div><footer>${footer}</footer></body></html>`

const pages = {
  'flyer-fr.jpg': page(
    '<h1>Marché Belle-Rive</h1><p>Circulaire · Du 18 au 24 décembre</p>',
    'Prix en vigueur du jeudi 18 au mercredi 24 décembre. Quantités limitées.',
    [
      { name: 'Lait 2 %', detail: 'Laiterie des Prés · 4 L', price: '5,49 $', note: 'Rég. 6,79 $' },
      { name: 'Poitrines de poulet désossées', detail: 'Fraîches, emballage familial', price: '4,99 $', unit: '/lb', note: '11,00 $/kg' },
      { name: 'Bananes', detail: 'Produit de l’Équateur', price: '0,69 $', unit: '/lb' },
      { name: 'Yogourt grec nature', detail: 'Crémerie Sainte-Anne · 750 g', price: '2/7,00 $', note: 'ou 4,29 $ ch.' },
      { name: 'Cheddar fort', detail: 'Fromagerie du Lac · 400 g', price: '5,99 $', note: 'Prix membre avec la carte Belle-Rive', tag: 'MEMBRE' },
      { name: 'Savon à vaisselle', detail: 'Brillo-Net · 740 mL', price: '2,99 $', note: 'Économisez 1,50 $' },
    ],
  ),
  'flyer-en.jpg': page(
    '<h1>Northfield Grocer</h1><p>Weekly flyer · Valid Dec 26 – Jan 1</p>',
    'Prices valid Friday, December 26 to Thursday, January 1. While quantities last.',
    [
      { name: 'Lean ground beef', detail: 'Fresh, family pack', price: '$3.99', unit: '/lb', note: '$8.80/kg' },
      { name: 'Orange juice', detail: 'Sunvale · 1.75 L', price: '2 for $6', note: 'or $3.49 each' },
      { name: 'Large eggs', detail: 'Hillcrest Farms · dozen', price: '$3.49', note: 'Save $1.00' },
      { name: 'Gala apples', detail: 'Product of Canada', price: '$1.29', unit: '/lb', note: '$2.84/kg' },
      { name: 'Paper towels', detail: 'Softrol · 6 rolls', price: '$5.99' },
      { name: 'Whole wheat bread', detail: 'Golden Crust · 675 g', price: '$2.79', note: 'Reg. $3.99' },
    ],
  ),
}

const browser = await chromium.launch()
const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 })
for (const [file, html] of Object.entries(pages)) {
  await tab.setContent(html)
  await tab.screenshot({ path: out + file, type: 'jpeg', quality: 80, fullPage: true })
  console.log(file)
}
await browser.close()
