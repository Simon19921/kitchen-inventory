// Runs before the app's own code (vite.config.ts puts it in lang-preload.js, with TEXT filled in).
// When one of the first files doesn't come (a weak signal on a first opening), the app's code never
// runs, and without this the screen stays black for good. Reloads once, then says so.
;(function (TEXT) {
  var NOTE = 'startReload'
  var root = function () {
    return document.getElementById('root')
  }
  function note(value) {
    try {
      if (value === undefined) return sessionStorage.getItem(NOTE)
      if (value) sessionStorage.setItem(NOTE, value)
      else sessionStorage.removeItem(NOTE)
      return true
    } catch {
      return value === undefined ? 'blocked' : false // Without the note a reload could repeat for ever.
    }
  }
  function check() {
    if (!root() || root().firstChild) return
    if (!note() && navigator.onLine && note('1')) return location.reload()
    var lang
    try {
      lang = localStorage.getItem('lang')
    } catch {
      // The phone's language then.
    }
    var text = TEXT[/^fr/i.test(lang || navigator.language) ? 'fr' : 'en']
    // In the app's own place: if the app does start late, it takes this off by itself.
    var box = document.createElement('main')
    box.className = 'mx-auto flex min-h-full max-w-[480px] flex-col items-center justify-center gap-4 px-page text-center'
    var says = document.createElement('p')
    says.setAttribute('role', 'alert')
    says.textContent = text.failed
    var again = document.createElement('button')
    again.type = 'button'
    again.className = 'min-h-touch rounded-pill bg-accent px-6 font-semibold text-on-accent'
    again.textContent = text.retry
    again.onclick = function () {
      location.reload()
    }
    box.append(says, again)
    root().append(box)
  }
  // The page is "loaded" once the app's code has run (main.tsx marks it) or failed for good. When it
  // has run, it still waits for the language file: looked at again later.
  function loaded() {
    var running = document.documentElement.hasAttribute('data-app')
    if (!running) return setTimeout(check, 500)
    setTimeout(function () {
      if (root() && root().firstChild) note('')
      else check()
    }, 10000)
  }
  if (document.readyState === 'complete') loaded()
  else addEventListener('load', loaded)
})(__TEXT__)
