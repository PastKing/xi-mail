import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useServerStore } from '@/store/server.js';
import { useUserStore } from '@/store/user.js';
import { avatarHash, avatarLook, preferredAvatar, randomAvatar } from '@/utils/avatar.js';

const CHANGE_EVENT = 'xi-mail:avatar-change';
const recentLooks = new Map();

export function useAvatarPreference() {
  const serverStore = useServerStore();
  const userStore = useUserStore();
  const owner = computed(() => {
    const { displayId, userId, email } = userStore.user;
    return `${serverStore.activeServerId || 'local'}:${displayId || userId || email || 'guest'}`;
  });
  const variant = ref('');
  const key = computed(() => `xi-mail:avatar:${avatarHash(owner.value).toString(36)}`);
  const avatar = computed(() => preferredAvatar(owner.value, variant.value));
  const original = computed(() => preferredAvatar(owner.value, ''));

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

  function generate(current) {
    const recent = [avatarLook(current), ...(recentLooks.get(key.value) || [])].slice(0, 12);
    recentLooks.set(key.value, recent);
    return randomAvatar(current, recent);
  }

  function save(value) {
    variant.value = JSON.stringify(value);
    try { localStorage.setItem(key.value, variant.value); } catch {}
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { key: key.value, value: variant.value } }));
  }

  onBeforeUnmount(() => {
    window.removeEventListener(CHANGE_EVENT, syncVariant);
    window.removeEventListener('storage', syncStorage);
  });

  return { avatar, original, generate, save, owner };
}
