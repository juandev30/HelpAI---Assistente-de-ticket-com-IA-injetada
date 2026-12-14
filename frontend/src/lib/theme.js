// Tema da interface: 'light' | 'dark' | 'system' (segue o sistema operacional).
import { useEffect, useState } from 'react'

const KEY = 'helpia.theme'
export const THEME_EVENT = 'helpia:theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

export const getThemePref = () => localStorage.getItem(KEY) || 'system'
export const resolveTheme = (pref = getThemePref()) => (pref === 'system' ? (media().matches ? 'dark' : 'light') : pref)

export function applyTheme(pref = getThemePref()) {
  document.documentElement.dataset.theme = resolveTheme(pref)
  window.dispatchEvent(new Event(THEME_EVENT))
}

export function setThemePref(pref) {
  if (pref === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, pref)
  applyTheme(pref)
}

// Quando em "sistema", acompanha a troca do SO em tempo real
if (typeof window !== 'undefined') {
  media().addEventListener('change', () => { if (getThemePref() === 'system') applyTheme('system') })
}

/** Preferência atual + tema efetivo, re-renderizando quando mudam. */
export function useTheme() {
  const [state, setState] = useState(() => ({ pref: getThemePref(), theme: resolveTheme() }))
  useEffect(() => {
    const on = () => setState({ pref: getThemePref(), theme: resolveTheme() })
    window.addEventListener(THEME_EVENT, on)
    return () => window.removeEventListener(THEME_EVENT, on)
  }, [])
  return { ...state, setPref: setThemePref }
}
