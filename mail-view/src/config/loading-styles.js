export const loadingStyles = [
  {id: 'orbit', label: 'loadingOrbit'},
  {id: 'beam', label: 'loadingBeam'},
  {id: 'wave', label: 'loadingWave'},
  {id: 'ring', label: 'loadingRing'},
]

export function applyLoadingStyle(value) {
  const style = loadingStyles.some(option => option.id === value) ? value : 'orbit'
  document.documentElement.dataset.loader = style
  try { localStorage.setItem('xi-mail:loading-style', style) } catch {}
}
