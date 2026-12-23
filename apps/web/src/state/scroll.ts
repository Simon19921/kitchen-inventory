import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/** A new screen opens at its top; Back returns to where the last one was. */
export function useScreenScroll() {
  const { key, pathname } = useLocation()
  const how = useNavigationType()
  const at = useRef({ key, pathname })
  const places = useRef(new Map<string, number>())
  useEffect(() => {
    // The browser's own way is too early: the screen isn't drawn yet when it tries.
    window.history.scrollRestoration = 'manual'
    const onScroll = () => places.current.set(at.current.key, window.scrollY)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useLayoutEffect(() => {
    const moved = at.current.pathname !== pathname
    at.current = { key, pathname }
    if (!moved) return
    const top = how === 'POP' ? (places.current.get(key) ?? 0) : 0
    if (window.scrollY !== top) window.scrollTo(0, top)
  }, [key, pathname, how])
}
