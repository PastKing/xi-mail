import KvConst from '../const/kv-const';
import BizError from '../error/biz-error';
import emailUtils from '../utils/email-utils';

const webhookPattern = /^https:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const fromModes = ['show', 'hide', 'only-name'];
const defaults = { enabled: false, webhook: '', secret: '', fromMode: 'show', showRecipient: true, includePreview: false, includeCode: false };

async function load(c) {
  return { ...defaults, ...await c.env.kv.get(KvConst.FEISHU_BOT, { type: 'json' }) };
}

export async function feishuSettings(c) {
  const { enabled, webhook, secret, fromMode, showRecipient, includePreview, includeCode } = await load(c);
  return { enabled, configured: webhookPattern.test(webhook), hasSecret: Boolean(secret), fromMode, showRecipient, includePreview, includeCode };
}

export async function saveFeishuSettings(c, input) {
  if (!input || typeof input.enabled !== 'boolean' || typeof input.includePreview !== 'boolean' ||
      typeof input.webhook !== 'string' || typeof input.secret !== 'string') {
    throw new BizError('飞书机器人配置无效', 400);
  }
  const saved = await load(c);
  const webhook = input.webhook.trim() || saved.webhook;
  const secret = input.secret.trim() || saved.secret;
  const { fromMode = saved.fromMode, showRecipient = saved.showRecipient, includeCode = saved.includeCode } = input;
  if (!fromModes.includes(fromMode) || typeof showRecipient !== 'boolean' || typeof includeCode !== 'boolean') {
    throw new BizError('飞书推送内容设置无效', 400);
  }
  if ((webhook || input.enabled) && !webhookPattern.test(webhook)) throw new BizError('请输入飞书自定义机器人的 HTTPS Webhook 地址', 400);
  if (secret.length > 256 || /[\x00-\x1f\x7f]/.test(secret)) throw new BizError('飞书签名密钥格式无效', 400);
  await c.env.kv.put(KvConst.FEISHU_BOT, JSON.stringify({
    enabled: input.enabled, webhook, secret, fromMode, showRecipient, includePreview: input.includePreview, includeCode,
  }));
}

async function signature(timestamp, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(timestamp + '\n' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const result = await crypto.subtle.sign('HMAC', key, new Uint8Array());
  return btoa(String.fromCharCode(...new Uint8Array(result)));
}

function shortText(value, limit) {
  const characters = Array.from(String(value ?? '').slice(0, (limit + 1) * 2));
  const clipped = characters.length > limit;
  const text = characters.slice(0, clipped ? limit - 1 : limit).join('').trimEnd();
  return text.replace(/</g, '＜') + (clipped ? '…' : '');
}

function plainText(content) {
  return { tag: 'plain_text', content };
}

function textBlock(content) {
  return { tag: 'div', text: plainText(content) };
}

function cleanPreview(text) {
  return text
    .replace(/\[\[https?:\/\/[^\]\s]+\]\(https?:\/\/[^\s)]*\)\]/gi, '')
    .replace(/!?\[([^\]\n]*)\]\((?:https?:\/\/|mailto:)[^\s)]*\)/gi, (_, label) => {
      return /^https?:\/\//i.test(label) ? '' : label;
    })
    .split('\n')
    .map(line => line.trim())
    .filter(line => !/^(?:https?:\/\/\S+|unsubscribe|退订|取消订阅)[.!。]?$/i.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function notifyFeishu(c, email) {
  try {
    const { webhook, secret, enabled, fromMode, showRecipient, includePreview, includeCode } = await load(c);
    if (!enabled || !webhookPattern.test(webhook)) return;

    const subject = shortText(email.subject?.replace(/\s+/g, ' ').trim() || '（无主题）', 160);
    const details = [];
    const senderName = shortText(email.name?.replace(/\s+/g, ' ').trim(), 256);
    if (fromMode === 'show' && email.sendEmail) {
      const address = shortText(email.sendEmail, 320);
      details.push('发件人：' + (senderName && senderName !== address ? senderName + ' · ' : '') + address);
    } else if (fromMode !== 'hide' && senderName) {
      details.push('发件人：' + senderName);
    }
    if (showRecipient && email.toEmail) details.push('收件人：' + shortText(email.toEmail, 512));

    const elements = details.length ? [textBlock(details.join('\n'))] : [];
    if (includePreview) {
      const preview = cleanPreview(emailUtils.formatText(email.text?.slice(0, 8192))) ||
        cleanPreview(emailUtils.htmlToText(email.content?.slice(0, 8192)));
      if (preview) {
        if (elements.length) elements.push({ tag: 'hr' });
        elements.push(textBlock(shortText(preview, 600)));
      }
    }
    if (includeCode && typeof email.code === 'string' && /^[A-Za-z0-9]{4,12}$/.test(email.code)) {
      elements.push(textBlock('验证码：' + email.code));
    }

    const body = {
      msg_type: 'interactive',
      card: { header: { template: 'blue', title: plainText(subject) }, elements },
    };
    if (secret) {
      body.timestamp = String(Math.floor(Date.now() / 1000));
      body.sign = await signature(body.timestamp, secret);
    }
    const response = await fetch(webhook, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => null);
    const code = result?.code ?? result?.StatusCode;
    if (!response.ok || (code !== 0 && code !== '0')) {
      console.error('飞书邮件推送失败', { status: response.status, code: typeof code === 'number' ? code : undefined });
    }
  } catch {
    console.error('飞书邮件推送请求异常');
  }
}
