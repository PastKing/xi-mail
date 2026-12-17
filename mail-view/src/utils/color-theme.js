import { normalizeColorTheme } from '../../../mail-worker/src/const/color-themes.js'

export function applyColorTheme(value) {
  const theme = normalizeColorTheme(value)
  const root = document.documentElement
  if (theme.startsWith('#')) {
    root.dataset.colorTheme = 'custom'
    root.style.setProperty('--xi-custom-primary', theme)
    return
  }

  root.dataset.colorTheme = theme
  root.style.removeProperty('--xi-custom-primary')
}

