// "Use this recipe" in the Android app: runs in the page open in the app's browser and returns
// { url, title, text } for the Kitchen app to read with the AI. Nothing leaves the phone here.
// The text is, in order: the words the person selected (at least 150 characters), the recipe the
// page describes for search engines (schema.org Recipe in JSON-LD: title, servings, times,
// ingredients, steps), or the page's main text. At most 19,000 characters (the app takes 20,000).
// Tested in apps/web/src/androidReader.test.ts.
(function () {
  var MAX = 19000
  var MIN_SELECTION = 150

  function clean(s) {
    if (s === null || s === undefined) return ''
    var box = document.createElement('textarea')
    // Entities in JSON-LD (&amp;, &#39;) become characters; tags are dropped.
    box.innerHTML = String(s).replace(/<[^>]*>/g, ' ')
    return box.value.replace(/\s+/g, ' ').trim()
  }

  function isRecipe(node) {
    var type = node && node['@type']
    if (Array.isArray(type)) return type.indexOf('Recipe') >= 0
    return type === 'Recipe'
  }

  function findRecipe(node, depth) {
    if (!node || typeof node !== 'object' || depth > 6) return null
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        var inList = findRecipe(node[i], depth + 1)
        if (inList) return inList
      }
      return null
    }
    if (isRecipe(node)) return node
    var keys = ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']
    for (var k = 0; k < keys.length; k++) {
      var found = findRecipe(node[keys[k]], depth + 1)
      if (found) return found
    }
    return null
  }

  function steps(value, out) {
    if (!value) return
    if (typeof value === 'string') {
      // Some sites put all the steps in one string, one per line.
      value.split(/\n+/).forEach(function (line) {
        var s = clean(line)
        if (s) out.push(s)
      })
      return
    }
    if (Array.isArray(value)) {
      value.forEach(function (v) {
        steps(v, out)
      })
      return
    }
    if (typeof value === 'object') {
      if (value.itemListElement) {
        if (value.name) out.push(clean(value.name) + ':')
        steps(value.itemListElement, out)
      } else {
        var s = clean(value.text || value.name)
        if (s) out.push(s)
      }
    }
  }

  function list(value) {
    if (!value) return []
    return (Array.isArray(value) ? value : [value]).map(clean).filter(Boolean)
  }

  function fromJsonLd() {
    var scripts = document.querySelectorAll('script[type="application/ld+json"]')
    for (var i = 0; i < scripts.length; i++) {
      var data
      try {
        data = JSON.parse(scripts[i].textContent || '')
      } catch (e) {
        continue
      }
      var r = findRecipe(data, 0)
      if (!r) continue
      var ingredients = list(r.recipeIngredient || r.ingredients)
      var method = []
      steps(r.recipeInstructions, method)
      if (!ingredients.length && !method.length) continue
      var lines = []
      if (r.name) lines.push(clean(r.name))
      var servings = list(r.recipeYield)[0]
      if (servings) lines.push('Servings: ' + servings)
      if (r.prepTime) lines.push('Prep time: ' + clean(r.prepTime))
      if (r.cookTime) lines.push('Cook time: ' + clean(r.cookTime))
      if (r.totalTime) lines.push('Total time: ' + clean(r.totalTime))
      lines.push('', 'Ingredients:')
      ingredients.forEach(function (x) {
        lines.push('- ' + x)
      })
      lines.push('', 'Steps:')
      method.forEach(function (x, n) {
        lines.push(n + 1 + '. ' + x)
      })
      return lines.join('\n')
    }
    return ''
  }

  function pageText() {
    var main = document.querySelector('[itemtype*="schema.org/Recipe"]') || document.querySelector('main') || document.querySelector('article') || document.body
    if (!main) return ''
    var text = main.innerText !== undefined ? main.innerText : main.textContent
    return String(text || '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n+/g, '\n')
      .trim()
  }

  var selection = window.getSelection ? String(window.getSelection() || '').trim() : ''
  var text = selection.length >= MIN_SELECTION ? selection : fromJsonLd() || pageText()
  return { url: location.href, title: document.title || '', text: text.slice(0, MAX) }
})()
