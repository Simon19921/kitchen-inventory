// Shows Google's Search Suggestions in this page, exactly as Google sent them (Google's terms).
// The app frames this page in a sandbox without same-origin access: it can't read the app's
// storage or sign-in. Its own security policy (dist/_headers) allows the inline styles Google
// uses; the app's policy stays strict.
const box = document.getElementById('chips')
function reportHeight() {
  window.parent.postMessage({ height: document.documentElement.scrollHeight }, location.origin)
}
window.addEventListener('message', (e) => {
  if (e.source !== window.parent || e.origin !== location.origin) return
  if (!e.data || typeof e.data.html !== 'string' || e.data.html.length > 50000) return
  box.innerHTML = e.data.html
  requestAnimationFrame(reportHeight)
})
window.addEventListener('resize', reportHeight)
