import { useEffect, useRef } from 'react'

/**
 * Whether the screen is still shown. A save that finishes after the person went elsewhere must not
 * move them again.
 */
export function useMounted() {
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return mounted
}
