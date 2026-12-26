export const EXAMPLE_AVATAR_VARIANT = 'beanheads-example';

const clothingColors = ['white', 'blue', 'black', 'green', 'red', 'pink'];
const backgrounds = ['#e6eee9', '#e6eaf4', '#eee6f2', '#f5eadb', '#e0eef0', '#f4e4e4'];
const garments = ['shirt', 'dress-shirt', 'tank-top', 'v-neck', 'dress'];
export const skinColors = {
  light: ['#fdd2b2', '#f3ab98'], yellow: ['#fbe8b3', '#edd494'], brown: ['#d8985d', '#c6854e'],
  dark: ['#a56941', '#8d5638'], red: ['#cc734c', '#b56241'], black: ['#754437', '#6b3d34'],
};
export const avatarOptions = {
  background: [...backgrounds, '#d7e8fc', '#c8e7dd', '#ffdf9e', '#ffcfdf', 'transparent'],
  mask: [false, true],
  skin: Object.keys(skinColors),
  hair: ['none', 'afro', 'balding', 'bob', 'bun', 'buzz', 'long', 'pixie', 'short'],
  hairColor: ['blonde', 'orange', 'black', 'white', 'brown', 'blue', 'pink', 'green', 'red', 'purple'],
  eye: ['content-eyes', 'dizzy-eyes', 'happy-eyes', 'heart-eyes', 'left-twitch-eyes', 'normal-eyes', 'simple-eyes', 'squint-eyes', 'wink'],
  withLashes: [false, true],
  eyebrows: ['none', 'normal', 'serious', 'left-lowered', 'angry', 'concerned'],
  mouth: ['grin', 'lips', 'sad', 'serious', 'open', 'tongue'],
  lipColor: ['red', 'purple', 'pink', 'turquoise', 'green'],
  facialHair: ['none', 'stubble', 'medium-beard'],
  body: ['chest', 'breasts'],
  clothing: [...garments, 'none', 'naked'],
  braStraps: [false, true],
  clothingColor: clothingColors,
  clothingGraphic: ['none', 'vue', 'nuxt', 'redwood', 'react', 'gatsby', 'graphql'],
  accessory: ['none', 'round-glasses', 'tiny-glasses', 'shades'],
  hat: ['none', 'beanie', 'turban'],
  hatColor: clothingColors,
  faceMask: [false, true],
  faceMaskColor: clothingColors,
};
const exampleAvatar = {
  mask: false,
  braStraps: true,
  background: '#eee6f2',
  skin: 'light',
  body: 'breasts',
  eye: 'left-twitch-eyes',
  eyebrows: 'none',
  mouth: 'grin',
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
  faceMask: false,
  faceMaskColor: 'black',
};

export function avatarHash(seed) {
  let hash = 2166136261;
  for (const char of String(seed)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return hash >>> 0;
}

export function createAvatar(seed, expanded = false) {
  if (seed.endsWith(`:${EXAMPLE_AVATAR_VARIANT}`)) return exampleAvatar;

  let state = avatarHash(seed) || 1;
  const pick = values => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return values[(state >>> 0) % values.length];
  };

  return {
    background: pick(expanded ? avatarOptions.background : backgrounds),
    skin: pick(['light', 'light', 'light', 'light', 'yellow', 'yellow', 'brown', 'brown', 'brown', 'dark', 'red', 'black']),
    eye: pick(avatarOptions.eye),
    withLashes: pick([false, false, true]),
    eyebrows: pick(avatarOptions.eyebrows),
    mouth: pick(avatarOptions.mouth),
    lipColor: pick(avatarOptions.lipColor),
    facialHair: pick(['none', 'none', 'stubble', 'medium-beard']),
    hair: pick(avatarOptions.hair),
    hairColor: pick(avatarOptions.hairColor),
    clothing: pick(expanded ? [...garments, 'none'] : garments),
    clothingColor: pick(clothingColors),
    accessory: pick(['none', 'none', 'round-glasses', 'tiny-glasses', 'shades']),
    hat: pick(['none', 'none', 'beanie', 'turban']),
    hatColor: pick(clothingColors),
    body: pick(avatarOptions.body),
    clothingGraphic: pick(['none', 'none', 'none', 'none', 'vue', 'nuxt', 'redwood', 'react', 'gatsby', 'graphql']),
    faceMask: expanded ? pick([false, false, false, true]) : pick([false, false, false, false, false, false, false, true]),
    faceMaskColor: pick(clothingColors),
    mask: expanded && pick([false, false, false, true]),
    braStraps: !expanded || pick(avatarOptions.braStraps),
  };
}

// Existing seeds and the original example keep their appearance after an upgrade.
export function preferredAvatar(owner, variant) {
  if (!variant.startsWith('{')) return createAvatar(`${owner}:${variant}`);
  const fallback = createAvatar(owner + ':');
  try {
    const saved = JSON.parse(variant);
    for (const [key, options] of Object.entries(avatarOptions)) {
      if (options.includes(saved[key])) fallback[key] = saved[key];
    }
  } catch { /* Ignore a damaged local preference. */ }
  return fallback;
}

const silhouette = avatar => avatar.hat === 'none' ? avatar.hair : avatar.hat;
export function avatarLook(avatar) {
  const color = avatar.hat !== 'none' ? avatar.hatColor : avatar.hair === 'none' ? avatar.skin : avatar.hairColor;
  return silhouette(avatar) + ':' + color;
}

export function randomAvatar(current, recent = []) {
  const entropy = crypto.getRandomValues(new Uint32Array(2)).join('-');
  for (let i = 0; i < 32; i++) {
    // Keep old seeds stable. Only new shuffles draw from the expanded choices.
    const candidate = createAvatar(entropy + ':' + i, true);
    if (silhouette(candidate) !== silhouette(current) && !recent.includes(avatarLook(candidate))) return candidate;
  }
  // A bounded fallback even if the random source or history is unusual.
  const hair = avatarOptions.hair.find(style => style !== silhouette(current));
  return { ...createAvatar(entropy), hair, hat: 'none' };
}
