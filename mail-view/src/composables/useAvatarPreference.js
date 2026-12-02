import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useServerStore } from '@/store/server.js';
import { useUserStore } from '@/store/user.js';
import { avatarHash, EXAMPLE_AVATAR_VARIANT } from '@/utils/avatar.js';

const CHANGE_EVENT = 'xi-mail:avatar-change';

export function useAvatarPreference() {
  const serverStore = useServerStore();
  const userStore = useUserStore();
  const owner = computed(() => {
    const { displayId, userId, email } = userStore.user;
    return `${serverStore.activeServerId || 'local'}:${displayId || userId || email || 'guest'}`;
  });
  const variant = ref('');
  const key = computed(() => `xi-mail:avatar:${avatarHash(owner.value).toString(36)}`);
  const seed = computed(() => `${owner.value}:${variant.value}`);

  const readVariant = () => {
    try { variant.value = localStorage.getItem(key.value) || ''; }
    catch { variant.value = ''; }
  };
  const syncVariant = event => {
    if (event.detail?.key === key.value) variant.value = event.detail.value || '';
  };
  const syncStorage = event => {
    if (event.key === key.value) variant.value = event.newValue || '';
  };

  watch(key, readVariant, { immediate: true });
  window.addEventListener(CHANGE_EVENT, syncVariant);
  window.addEventListener('storage', syncStorage);

  function shuffle() {
    const bytes = crypto.getRandomValues(new Uint32Array(2));
    variant.value = variant.value !== EXAMPLE_AVATAR_VARIANT && bytes[0] % 8 === 0
      ? EXAMPLE_AVATAR_VARIANT
      : [...bytes].map(value => value.toString(36)).join('-');
    try { localStorage.setItem(key.value, variant.value); } catch {}
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { key: key.value, value: variant.value } }));
  }

  onBeforeUnmount(() => {
    window.removeEventListener(CHANGE_EVENT, syncVariant);
    window.removeEventListener('storage', syncStorage);
  });

  return { seed, shuffle };
}
