// Keep edge-aligned overlays inside the viewport even at fractional browser zoom.
export const rightEdgePopper = {
  strategy: 'fixed',
  modifiers: [
    { name: 'preventOverflow', options: { rootBoundary: 'viewport', padding: 8, altAxis: true } },
    { name: 'flip', options: { padding: 8, fallbackPlacements: ['top-end', 'left'] } },
  ],
}
