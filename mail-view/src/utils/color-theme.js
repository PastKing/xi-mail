const customColorPattern = /^#[0-9a-f]{6}$/i

export function applyColorTheme(theme) {
  const root = document.documentElement
  if (typeof theme === 'string' && customColorPattern.test(theme)) {
    root.dataset.colorTheme = 'custom'
    root.style.setProperty('--xi-custom-primary', theme.toLowerCase())
    return
  }

  root.dataset.colorTheme = theme || 'indigo'
  root.style.removeProperty('--xi-custom-primary')
}

