<template>
  <div class="companion" aria-hidden="true">
    <div class="sprite"></div>
    <svg class="nap" viewBox="0 0 112 85" stroke="#202856" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="#233368">
      <defs>
        <linearGradient id="sea-hair" x2="0" y2="1">
          <stop stop-color="#242957"/><stop offset=".55" stop-color="#43579c"/><stop offset="1" stop-color="#6bdef7"/>
        </linearGradient>
        <g id="sea-girl">
          <path d="M22 35Q13 49 17 59T10 80Q20 88 36 71L66 72Q86 88 92 74C81 75 90 56 78 35" fill="url(#sea-hair)"/>
          <path d="M16 48Q10 57 23 61L33 55 34 40M73 50Q83 60 94 47L78 35" fill="#48a3e8"/>
          <path d="M19 34Q11 25 21 21Q19 13 28 14Q31 6 39 10Q44 3 51 10Q60 4 65 12Q75 9 77 20L81 35" fill="#fff"/>
          <path d="M19 51Q12 11 51 13Q88 13 84 49L71 65 28 64Z" fill="url(#sea-hair)"/>
          <path d="M58 14Q49 3 60 3Q66 3 62 9" fill="none" stroke-width="3"/>
          <path d="M26 40Q20 68 57 67Q87 67 81 39L55 25Z" fill="#ffebdf"/>
          <path d="M19 48Q24 15 49 16Q82 13 84 45Q73 40 69 29L66 41Q58 39 52 30Q49 38 35 44L36 35Q34 47 22 54" fill="#33407e"/>
          <path d="m32 26 6-3m5-2 4-1" stroke="#637fc2" stroke-width="3"/>
          <path d="m76 13 3 6 7 2-5 4 1 7-7-4-6 3 2-7-4-6 7 1Z" fill="#ffce7d"/>
          <path d="M22 53 12 51 15 64 24 60 31 67 35 55Z" fill="#7be2ef"/>
          <g stroke="none" fill="#ffabb3"><ellipse cx="36" cy="57" rx="5" ry="3"/><ellipse cx="76" cy="56" rx="4" ry="3"/></g>
        </g>
      </defs>
      <path class="tail" d="M56 58Q19 15 13 48 0 49 3 66l13-8 9 9q0-12-8-17 7-11 23 10Z" fill="#43579c"/>
      <g class="rest">
        <g transform="translate(26 6) rotate(8 51 50) scale(.93)">
          <use href="#sea-girl"/>
          <path d="M41 50q4 6 10 0m15-1q4 6 9 0m-20 9h5" fill="none" stroke-width="2.7"/>
        </g>
        <path d="M38 62q-14 9-4 16 9 6 14-10m43-4q-2 16 7 15t1-15" fill="#ffebdf"/>
      </g>
    </svg>
  </div>
</template>

<style scoped lang="scss">
.companion {
  display: contents;
  pointer-events: none;
  user-select: none;
}
.sprite, .nap { position: absolute; z-index: 2; transition: opacity .3s; }
.sprite {
  left: 0;
  bottom: 7px;
  width: clamp(76px, 6.5vw, 92px);
  aspect-ratio: 1;
  &::before {
    content: '';
    position: absolute;
    inset: 93% 18% 0 22%;
    border-radius: 50%;
    background: #235d9d28;
  }
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: url('./fish-walk.webp') 0 0 / 200% 200% no-repeat;
  }
}
.nap {
  grid-area: 2 / 2 / 3 / 3;
  top: -49px;
  right: 14px;
  width: 83px;
  opacity: 0;
}
.card-wrapper:has(.is-register) .companion {
  .sprite { opacity: 0; }
  .nap { opacity: 1; }
}
@media (min-width: 801px) and (max-height: 790px) {
  .nap { top: -35px; width: 60px; }
}
@media (max-width: 800px) {
  .nap { grid-area: 3 / 1 / 4 / 2; top: -34px; width: 58px; right: 10px; }
  .sprite { width: 54px; bottom: 4px; }
}
@media (prefers-reduced-motion: no-preference) {
  .sprite { animation: patrol 30s linear infinite; }
  .sprite::after { animation: walk .74s step-end infinite; }
  .tail { animation: wag 1.6s ease-in-out infinite; transform-origin: 40px 68px; }
  .rest { animation: breathe 3s ease-in-out infinite; }
  .card-wrapper:has(.is-register) .companion .sprite,
  .card-wrapper:has(.is-register) .companion .sprite::after { animation-play-state: paused; }
}
@media (max-width: 800px) and (prefers-reduced-motion: no-preference) {
  .sprite { animation-duration: 10s; --turn: calc(50vw - 56px); }
}
@media (prefers-reduced-motion: reduce) {
  .sprite, .nap { transition: none; }
  .sprite { left: 12px; }
}
@keyframes patrol {
  0% { transform: translateX(2vw); }
  49.99% { transform: translateX(calc(var(--turn, 46vw) - 100%)); }
  50% { transform: translateX(calc(var(--turn, 46vw) - 100%)) scaleX(-1); }
  100% { transform: translateX(2vw) scaleX(-1); }
}
@keyframes walk {
  0% { background-position: 0 0; }
  25% { background-position: 100% 0; }
  50% { background-position: 0 100%; }
  75% { background-position: 100% 100%; }
}
@keyframes wag { 50% { transform: rotate(-12deg); } }
@keyframes breathe { 50% { transform: translateY(2px); } }
</style>
