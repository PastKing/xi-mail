<template>
  <svg ref="art" class="mail-crew" :class="{ privacy }" viewBox="0 0 520 420" fill="none" aria-hidden="true">
    <g class="flight">
      <path d="M276 94C311 49 365 93 343 111S320 66 413 47" stroke="#937dce" stroke-width="2" stroke-dasharray="5 7" stroke-linecap="round"/>
      <path d="M399 39L471 14 440 75 426 51Z" fill="#8061ec"/>
      <path d="M426 51L471 14 432 58 421 64Z" fill="#442c90"/>
    </g>
    <ellipse cx="262" cy="393" rx="236" ry="11" fill="#3b275f" opacity=".09"/>
    <g v-for="friend in friends" :key="friend.shape" :class="['friend', friend.shape]">
      <g v-if="friend.shape === 'letter'">
        <rect x="93" y="69" width="177" height="320" rx="15" fill="#7650e5"/>
        <path d="M94 91l80 51q8 5 16 0l79-51" stroke="#5133b3" stroke-width="4"/>
        <circle cx="182" cy="139" r="13" fill="#ffcf4d"/>
        <path d="M175 138l6 4 8-8" stroke="#6645c6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g v-else-if="friend.shape === 'parcel'">
        <rect x="236" y="155" width="138" height="235" rx="10" fill="#272436"/>
        <path d="M290 155h32v37l-8-5-8 5-8-5-8 5z" fill="#ae99ff"/>
      </g>
      <g v-else-if="friend.shape === 'sun'">
        <path d="M27 387a113 113 0 0 1 226 0q0 6-7 6H34q-7 0-7-6" fill="#ff8647"/>
        <path d="M73 355h14m109 0h14" stroke="#ea572e" stroke-linecap="round" stroke-width="8"/>
      </g>
      <g v-else>
        <path d="M329 392v-92a73 73 0 0 1 146 0v92Z" fill="#ffcc47"/>
        <rect x="352" y="347" width="100" height="10" rx="5" fill="#292437"/>
        <path d="M367 352h70v27h-70z" fill="white"/>
        <path d="M367 352l35 19 35-19" stroke="#e8a94c" stroke-width="3"/>
      </g>
      <g :transform="'translate(' + friend.x + ' ' + friend.y + ')'">
        <g class="face">
          <g v-for="offset in [-20,20]" :key="offset" :transform="'translate(' + offset + ' 0)'">
            <g class="eye">
              <circle r="13" fill="#fff"/>
              <circle class="pupil" r="6.5" fill="#211f30"/>
            </g>
            <path class="closed" d="M-10 0q10 8 20 0" stroke="currentColor" stroke-linecap="round" stroke-width="4"/>
          </g>
          <path v-if="friend.shape !== 'box'" d="M-9 20q9 12 18 0" stroke="currentColor" stroke-linecap="round" stroke-width="4"/>
        </g>
      </g>
    </g>
  </svg>
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'

defineProps({ privacy: Boolean })
const art = ref(null)
const friends = [
  { shape: 'letter', x: 183, y: 200 },
  { shape: 'parcel', x: 306, y: 233 },
  { shape: 'sun', x: 142, y: 333 },
  { shape: 'box', x: 403, y: 292 },
]
const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (pointer: fine)')
let frame = 0
function follow({ clientX, clientY }) {
  if (frame || !motion.matches) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const box = art.value.getBoundingClientRect()
    const x = clientX - box.left - box.width / 2
    const y = clientY - box.top - box.height / 2
    const distance = Math.max(140, Math.hypot(x, y))
    art.value.style.setProperty('--look-x', String(x / distance))
    art.value.style.setProperty('--look-y', String(y / distance))
  })
}
onMounted(() => window.addEventListener('pointermove', follow))
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', follow)
  cancelAnimationFrame(frame)
})
</script>

<style scoped>
.mail-crew {
  --look-x: .55;
  --look-y: 0;
  color: #262239;
  width: min(82%, 580px);
  overflow: visible;
}
.letter, .parcel { color: white; }
.letter { --delay: -2s; --lean: -4deg; }
.parcel { --delay: -.4s; --lean: -3deg; }
.sun { --delay: -1.25s; --lean: -1deg; }
.box { --delay: -3.4s; --lean: -2deg; }
.friend {
  transform-origin: 50% 93%;
  transform: skewX(calc(var(--lean) * var(--look-x)));
  transition: transform .3s ease-out;
}
.face {
  transform: translate(calc(12px * var(--look-x)), calc(8px * var(--look-y)));
  transition: transform .2s ease-out;
}
.pupil {
  transform: translate(calc(6px * var(--look-x)), calc(6px * var(--look-y)));
  transition: transform .12s;
}
.eye { animation: blink 4s var(--delay) infinite; }
@keyframes blink { 0%, 95%, 100% { transform: scaleY(1); } 97% { transform: scaleY(.06); } }
.closed { display: none; }
.mail-crew.privacy, :global(.template-crew:has(:is(.field-password,.field-confirm):focus-within) .mail-crew) {
  --look-x: -1 !important;
  --look-y: -.6 !important;
}
.privacy .eye, :global(.template-crew:has(:is(.field-password,.field-confirm):focus-within) .mail-crew .eye) { display: none; }
.privacy .closed, :global(.template-crew:has(:is(.field-password,.field-confirm):focus-within) .mail-crew .closed) { display: block; }
:global(.template-crew:has(.field-email:focus-within) .mail-crew:not(.privacy) .letter) { --look-x: 1; --look-y: .35; }
:global(.template-crew:has(.field-email:focus-within) .mail-crew:not(.privacy) .parcel) { --look-x: -1; --look-y: -.35; }
@media (max-width: 800px) {
  .mail-crew { position: absolute; right: 2%; height: 100%; width: 49%; }
}
@media (prefers-reduced-motion: reduce) {
  .friend, .face, .pupil { transition: none; transform: none; }
  .eye { animation: none; }
}
</style>
