import zh from './zh';
import {normalizeLanguageCode} from '../const/translation-languages';

// Keep dynamic values out of the translation provider. Only catalog templates
// participate in language-pack generation.
const prefix = 'apiError_';
export const apiErrorSources = Object.fromEntries(Object.entries(zh)
  .filter(([, value]) => typeof value === 'string')
  .map(([key, text]) => [prefix + key, text.replace(/\{\{(\w+)\}\}/g, '{$1}')]));
const keysByMessage = new Map(Object.entries(zh).filter(([, value]) => typeof value === 'string')
  .map(([key, value]) => [value, key]));

export async function localizedError(c, error) {
  const key = error.translationKey || keysByMessage.get(error.message);
  const requested = (c.req.header('accept-language') || '').split(',')
    .map(value => value.split(';', 1)[0].trim()).filter(Boolean);
  if (!key || !requested.length) return error.message;
  try {
    const config = await c.env.kv.get('translation:config', {type:'json'});
    const enabled = Array.isArray(config?.languages) ? config.languages : [];
    const language = requested.map(value => {
      const locale = normalizeLanguageCode(value);
      if (!locale || locale === 'zh') return null;
      return enabled.find(id => id.toLowerCase() === locale.toLowerCase())
        || enabled.find(id => id.toLowerCase() === locale.split('-')[0].toLowerCase())
        || null;
    }).find(Boolean);
    if (!language) return error.message;
    const pack = await c.env.kv.get('translation:pack:' + language, {type:'json'});
    const id = prefix + key;
    if (!pack?.messages?.[id] || pack.sources?.[id] !== apiErrorSources[id]) return error.message;
    return pack.messages[id].replace(/\{(\w+)\}/g, (_, name) => String(error.translationValues?.[name] ?? ''));
  } catch {
    return error.message;
  }
}
