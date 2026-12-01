import BizError from '../error/biz-error';

export async function readJsonBody(c) {
  let body;
  try {
    body = await c.req.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new BizError('请求内容无效', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BizError('请求内容无效', 400);
  return body;
}
