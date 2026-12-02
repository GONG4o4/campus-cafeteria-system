import { useCallback, useEffect, useState } from 'react'

const THEME_KEY = 'queu-theme'
const THEME_EVENT = 'queu-theme-change'

export function getSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') {
      return saved
    }
  } catch {
    return 'light'
  }
  return 'light'
}

export function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light'
  document.documentElement.dataset.theme = next
  document.documentElement.style.colorScheme = next
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    return next
  }
  return next
}

export function useTheme() {
  const [theme, setTheme] = useState(getSavedTheme)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    function handleSync(event) {
      const next = event.detail === 'dark' ? 'dark' : 'light'
      setTheme(next)
    }

    function handleStorage(event) {
      if (event.key === THEME_KEY) {
        setTheme(event.newValue === 'dark' ? 'dark' : 'light')
      }
    }

    window.addEventListener(THEME_EVENT, handleSync)
    window.addEventListener('storage', handleStorage)

    return () => {
      window.removeEventListener(THEME_EVENT, handleSync)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark'
      applyTheme(next)
      window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: next }))
      return next
    })
  }, [])

  return {
    theme,
    isDark: theme === 'dark',
    toggleTheme,
  }
}
