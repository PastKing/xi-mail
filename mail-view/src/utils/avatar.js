export const EXAMPLE_AVATAR_VARIANT = 'beanheads-example';

const clothingColors = ['white', 'blue', 'black', 'green', 'red', 'pink'];
const exampleAvatar = {
  background: '#eee6f2',
  skin: 'light',
  body: 'breasts',
  eye: 'left-twitch-eyes',
  withLashes: true,
  lipColor: 'purple',
  facialHair: 'stubble',
  hair: 'buzz',
  hairColor: 'pink',
  clothing: 'dress-shirt',
  clothingColor: 'blue',
  clothingGraphic: 'graphql',
  accessory: 'shades',
  hat: 'beanie',
  hatColor: 'pink',
  faceMaskColor: 'black',
};

export function avatarHash(seed) {
  let hash = 2166136261;
  for (const char of String(seed)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return hash >>> 0;
}

export function createAvatar(seed) {
  if (seed.endsWith(`:${EXAMPLE_AVATAR_VARIANT}`)) return exampleAvatar;

  let state = avatarHash(seed) || 1;
  const pick = values => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return values[(state >>> 0) % values.length];
  };

  return {
    background: pick(['#e6eee9', '#e6eaf4', '#eee6f2', '#f5eadb', '#e0eef0', '#f4e4e4']),
    skin: pick(['light', 'light', 'light', 'light', 'yellow', 'yellow', 'brown', 'brown', 'brown', 'dark', 'red', 'black']),
    eye: pick(['content-eyes', 'dizzy-eyes', 'happy-eyes', 'heart-eyes', 'left-twitch-eyes', 'normal-eyes', 'simple-eyes', 'squint-eyes', 'wink']),
    withLashes: pick([false, false, true]),
    eyebrows: pick(['none', 'normal', 'serious', 'left-lowered', 'angry', 'concerned']),
    mouth: pick(['grin', 'lips', 'sad', 'serious', 'open', 'tongue']),
    lipColor: pick(['red', 'purple', 'pink', 'turquoise', 'green']),
    facialHair: pick(['none', 'none', 'stubble', 'medium-beard']),
    hair: pick(['none', 'afro', 'balding', 'bob', 'bun', 'buzz', 'long', 'pixie', 'short']),
    hairColor: pick(['blonde', 'orange', 'black', 'white', 'brown', 'blue', 'pink', 'green', 'red', 'purple']),
    clothing: pick(['shirt', 'dress-shirt', 'tank-top', 'v-neck', 'dress']),
    clothingColor: pick(clothingColors),
    accessory: pick(['none', 'none', 'round-glasses', 'tiny-glasses', 'shades']),
    hat: pick(['none', 'none', 'beanie', 'turban']),
    hatColor: pick(clothingColors),
    body: pick(['chest', 'breasts']),
    clothingGraphic: pick(['none', 'none', 'none', 'none', 'vue', 'nuxt', 'redwood', 'react', 'gatsby', 'graphql']),
    faceMask: pick([false, false, false, false, false, false, false, true]),
    faceMaskColor: pick(clothingColors),
  };
}
