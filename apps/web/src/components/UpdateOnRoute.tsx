import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { updateRoute } from '../lib/appUpdate'

/** A new version of the app switches in when the person moves to a main screen (lib/appUpdate.ts). */
export function UpdateOnRoute() {
  const { pathname } = useLocation()
  useEffect(() => updateRoute(pathname), [pathname])
  return null
}
