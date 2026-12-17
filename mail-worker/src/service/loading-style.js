import KvConst from '../const/kv-const';
import BizError from '../error/biz-error';
import { normalizeColorTheme } from '../const/color-themes';

const styles = ['orbit', 'beam', 'wave', 'ring'];

export async function readLoadingStyle(env) {
  const saved = await env?.kv?.get?.(KvConst.LOADING_STYLE);
  return styles.includes(saved) ? saved : 'orbit';
}

async function readTheme(env) {
  const settings = await env?.kv?.get?.(KvConst.SETTING, { type: 'json' });
  return normalizeColorTheme(settings?.colorTheme);
}

export async function readInitialAppearance(env) {
  const [loader, color] = await Promise.all([
    readLoadingStyle(env).catch(() => 'orbit'),
    readTheme(env).catch(() => 'indigo'),
  ]);
  const custom = color.startsWith('#');
  return {loader, theme: custom ? 'custom' : color, customColor: custom ? color : null};
}

export async function saveLoadingStyle(env, style) {
  if (!styles.includes(style)) throw BizError.translated('loadingStyleInvalid', 400);
  if (typeof env?.kv?.put !== 'function') throw BizError.translated('loadingStyleUnavailable', 503);
  await env.kv.put(KvConst.LOADING_STYLE, style);
}
