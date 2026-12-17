const presets = new Set(['jade', 'indigo', 'rose', 'emerald', 'amber', 'sky', 'purple'])

// Used both for the initial HTML and after the client loads its settings.
export function normalizeColorTheme(value) {
  if (presets.has(value)) return value
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : 'indigo'
}
