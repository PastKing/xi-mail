import KvConst from '../const/kv-const';
import BizError from '../error/biz-error';

const styles = ['orbit', 'beam', 'wave', 'ring'];

export async function readLoadingStyle(env) {
  const saved = await env?.kv?.get?.(KvConst.LOADING_STYLE);
  return styles.includes(saved) ? saved : 'orbit';
}

export async function saveLoadingStyle(env, style) {
  if (!styles.includes(style)) throw BizError.translated('loadingStyleInvalid', 400);
  if (typeof env?.kv?.put !== 'function') throw BizError.translated('loadingStyleUnavailable', 503);
  await env.kv.put(KvConst.LOADING_STYLE, style);
}
