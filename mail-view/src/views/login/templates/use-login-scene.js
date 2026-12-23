import { ref, watch } from 'vue'

// The artwork only responds to focus, tab changes and gestures. No form values
// or keystrokes are needed. Each animation ends at the original illustration.
function play(el, frames, duration, delay = 0) {
  if (!el?.animate) return
  if (el.getAnimations().some(a => a.id === 'scene')) return
  el.animate(frames, { id: 'scene', duration, delay, easing: 'ease-in-out' })
}

function petals(root, event) {
  const layer = root.querySelector('.verse-petals')
  const { width, height, left, top } = layer.getBoundingClientRect()
  const startX = event ? event.clientX - left : width * .9
  const startY = event ? Math.min(event.clientY - top, height * .74) : height * .24
  const wind = startX < width / 2 ? 1 : -1
  layer.querySelectorAll('i').forEach((petal, i) => {
    const distance = wind * width * (.36 + Math.random() * .56)
    const fall = (height - startY) * (.4 + Math.random() * .64)
    const scale = .64 + Math.random() * .59
    const frames = Array.from({ length: 17 }, (_, n) => {
      const t = n / 16
      const wave = Math.sin(t * 8 + i)
      const x = startX + distance * t + wave * 12
      const y = startY + fall * t + wave * Math.min(24, height * .18) - Math.sin(t * Math.PI) * height * .14
      return {
        transform: `translate(${x}px,${y}px) rotate(${i * 40 + t * 220}deg) scale(${scale},${scale * Math.cos(t * 9 + i)})`,
        opacity: Math.min(.95, t * 7, (1 - t) * 4)
      }
    })
    play(petal, frames, 1400 + Math.random() * 700, i * 48)
  })
}

function flight(root) {
  // Sample the actual printed route in SVG coordinates, including its loop.
  const path = root.querySelector('.flight-path')
  const length = path.getTotalLength()
  const frames = Array.from({ length: 49 }, (_, i) => {
    const d = length * i / 48
    const p = path.getPointAtLength(d)
    const q = path.getPointAtLength(d + 1)
    const angle = i === 48 ? 0 : Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI + 26
    return {
      transform: `translate(${p.x - 400}px,${p.y - 86}px) rotate(${angle}deg) scale(.63)`,
      opacity: Math.min(1, i / 4),
      offset: .16 + i / 48 * .74
    }
  })
  frames.unshift(
    { transform: 'none', opacity: 1 },
    { transform: 'translate(70px,-24px) scale(.7)', opacity: 0, offset: .15 }
  )
  frames.push({ transform: 'none', opacity: 1 })
  play(root.querySelector('.aircraft'), frames, 1450)
  play(root.querySelector('.arrival-stamp'), [
    { transform: 'none', opacity: 1 },
    { transform: 'scale(1.55) rotate(-8deg)', opacity: .1, offset: .48 },
    { transform: 'scale(.95)', opacity: 1, offset: .78 },
    { transform: 'none', opacity: 1 }
  ], 480, 970)
}

const scenes = {
  verse: petals,
  passport: flight,
  editorial(root) {
    const strip = window.matchMedia('(max-width: 800px)').matches
    play(root.querySelector('.flying-letter'), [
      { transform: 'none' },
      { transform: strip ? 'translate(-78px, 42px) rotate(12deg)' : 'translate(-78px, -26px) rotate(42deg)', offset: .32 },
      { transform: 'translate(-179px, 65px) rotate(23deg) scale(.92)', offset: .58, opacity: 1 },
      { transform: 'translate(-180px, 86px) rotate(23deg) scale(.85, .1)', offset: .73, opacity: 0 },
      { transform: 'translate(36px, -18px)', offset: .8, opacity: 0 },
      { transform: 'none', opacity: 1 }
    ], 1250)
    play(root.querySelector('.mail-flag'), {
      transform: ['none', 'rotate(-86deg)', 'rotate(-86deg)', 'rotate(6deg)', 'none']
    }, 1100)
  },
  grid(root) {
    play(root.querySelector('.pinwheel'), { transform: ['scale(1) rotate(0deg)', 'scale(.7) rotate(0deg)', 'scale(.7) rotate(360deg)', 'scale(1) rotate(360deg)'] }, 800)
    play(root.querySelector('.quarter'), { transform: ['none', 'scale(.28)', 'none'] }, 650, 120)
    play(root.querySelector('.eye'), { transform: ['none', 'scaleY(.06)', 'none'] }, 255, 220)
  },
  envelope(root) {
    play(root.querySelector('.letter-postage'), { transform: ['none', 'translateY(-4px) rotate(-9deg)', 'none'] }, 550)
    play(root.querySelector('.postmark'), [
      { opacity: 1, transform: 'none' },
      { opacity: .08, transform: 'translate(-12px, -6px) scale(1.35)', offset: .4 },
      { opacity: 1, transform: 'scale(.92)', offset: .74 },
      { opacity: 1, transform: 'none' }
    ], 450)
    play(root.querySelector('.wax-seal'), {
      transform: ['none', 'translateY(-5px) scale(1.12)', 'scale(.9)', 'scale(1.04)', 'none']
    }, 570, 230)
  }
}

export function useLoginScene(template, tab, revealing) {
  const root = ref(null)
  watch([root, template], ([el, name], _, cleanup) => {
    const scene = scenes[name]
    if (!el || !scene) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const react = event => { if (!reduced.matches) scene(el, event) }
    const onFocus = e => { if (e.target.matches('.fields .input-main > input')) react() }
    const onClick = e => {
      if (e.target.closest('button, input, a')) return
      if (e.target.closest('.scene-art, .verse-panel, .wax-seal, .passport-cover')) react(e)
    }
    el.addEventListener('focusin', onFocus)
    el.addEventListener('click', onClick)
    const stop = watch([tab, revealing], () => react(), { flush: 'post' })
    const stopTracking = name === 'grid' && trackPupil(el, reduced)
    const onMotionChange = () => {
      if (reduced.matches) el.getAnimations({ subtree: true }).forEach(a => {
        if (a.id === 'scene') a.cancel()
      })
    }
    reduced.addEventListener('change', onMotionChange)
    cleanup(() => {
      stop()
      if (stopTracking) stopTracking()
      reduced.removeEventListener('change', onMotionChange)
      el.removeEventListener('focusin', onFocus)
      el.removeEventListener('click', onClick)
    })
  }, { flush: 'post' })
  return root
}

function trackPupil(root, reduced) {
  const svg = root.querySelector('.scene-art svg')
  const part = svg.querySelector('.pupil')
  let frame
  function move(event) {
    if (event.pointerType === 'touch' || reduced.matches) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const matrix = svg.getScreenCTM()
      if (!matrix) return
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
      const x = point.x - 360, y = point.y - 360
      const gain = 18 / Math.max(90, Math.hypot(x, y))
      part.style.translate = `${x * gain}px ${y * gain}px`
    })
  }
  function reset() {
    cancelAnimationFrame(frame)
    part.style.translate = ''
  }
  root.addEventListener('pointermove', move)
  root.addEventListener('pointerleave', reset)
  reduced.addEventListener('change', reset)
  return () => {
    reset()
    root.removeEventListener('pointermove', move)
    root.removeEventListener('pointerleave', reset)
    reduced.removeEventListener('change', reset)
  }
}
