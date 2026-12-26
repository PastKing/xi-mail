import {avatarOptions, createAvatar, EXAMPLE_AVATAR_VARIANT, randomAvatar, avatarLook} from './avatar.js';

// Defaults omitted by the Beanheads Vue playground's Example code generator.
const defaults = {
  background:'transparent', mask:false, skin:'light', body:'chest', braStraps:true,
  eye:'normal-eyes', withLashes:false, eyebrows:'none', mouth:'grin', lipColor:'red',
  facialHair:'none', hair:'none', hairColor:'blonde', clothing:'none',
  clothingColor:'white', clothingGraphic:'none', accessory:'none', hat:'none',
  hatColor:'white', faceMask:false, faceMaskColor:'white',
};

const presets = [
  {...defaults, skin:'red', eye:'happy-eyes', withLashes:true, eyebrows:'normal', mouth:'tongue', lipColor:'purple',
    hair:'bob', hairColor:'orange', clothing:'dress', clothingColor:'red', clothingGraphic:'react', faceMaskColor:'blue'},
  {...defaults, body:'breasts', eye:'left-twitch-eyes', withLashes:true, eyebrows:'serious',
    mouth:'serious', lipColor:'purple', facialHair:'medium-beard', hair:'long', hairColor:'purple',
    clothing:'dress', clothingColor:'red', clothingGraphic:'nuxt', hatColor:'pink', faceMask:true},
  {...defaults, mask:true, skin:'brown', body:'breasts', hat:'turban', hatColor:'red', clothing:'shirt',
    clothingColor:'green', mouth:'lips', lipColor:'turquoise', hair:'balding', hairColor:'blue', clothingGraphic:'vue'},
  createAvatar(':' + EXAMPLE_AVATAR_VARIANT),
];

export function avatarExamples(current, includePresets = true) {
  const examples = includePresets ? [...presets] : [];
  const recent = [current, ...examples].map(avatarLook);
  while (examples.length < 12) {
    const next = randomAvatar(examples.at(-1) || current, recent);
    examples.push(next);
    recent.push(avatarLook(next));
  }
  return examples;
}
