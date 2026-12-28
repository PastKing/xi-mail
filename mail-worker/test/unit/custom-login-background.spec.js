import {afterEach, describe, expect, it, vi} from 'vitest';
import app from '../../src/hono/webs';
import settingService from '../../src/service/setting-service';
import r2Service from '../../src/service/r2-service';

const key = 'static/background/abc.png';
const get = path => app.request('https://mail.example' + path, {}, {});
afterEach(() => vi.restoreAllMocks());

describe('custom login background', () => {
  it('serves the configured image, never a supplied attachment key', async () => {
    vi.spyOn(settingService, 'query').mockResolvedValue({background:key,loginTemplate:'custom'});
    const read = vi.spyOn(r2Service,'toObjResp').mockResolvedValue(new Response(new Uint8Array([137,80,78,71]), {headers:{'Content-Type':'image/png'}}));
    const response = await get('/setting/loginBackground?key=attachments/private.png');
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(read.mock.calls[0][1]).toBe(key);
  });
  it.each([{background:'attachments/private.png',loginTemplate:'custom'}, {background:key,loginTemplate:'minimal'}])('rejects nonpublic backgrounds: %s', async setting => {
    vi.spyOn(settingService,'query').mockResolvedValue(setting);
    const read = vi.spyOn(r2Service,'toObjResp');
    expect((await get('/setting/loginBackground')).status).toBe(404);
    expect(read).not.toHaveBeenCalled();
  });
  it('rejects an object served as non-image', async () => {
    vi.spyOn(settingService,'query').mockResolvedValue({background:key,loginTemplate:'custom'});
    vi.spyOn(r2Service,'toObjResp').mockResolvedValue(new Response('bad', {headers:{'Content-Type':'application/octet-stream'}}));
    expect((await get('/setting/loginBackground')).status).toBe(404);
  });
  it('rejects malformed or unsupported upload input before storage access', async () => {
    const query = vi.spyOn(settingService,'query');
    await expect(settingService.setBackground({}, {background:'data:image/svg+xml;base64,AAAA'})).rejects.toMatchObject({code:400});
    await expect(settingService.setBackground({}, {background:'data:image/png;base64,A'})).rejects.toMatchObject({code:400});
    expect(query).not.toHaveBeenCalled();
  });
  it('requires authentication for upload and deletion', async () => {
    const upload = vi.spyOn(settingService, 'setBackground');
    const remove = vi.spyOn(settingService, 'deleteBackground');
    for (const [method, path] of [['PUT','setBackground'], ['DELETE','deleteBackground']]) {
      const response = await app.request('https://mail.example/setting/' + path, {method}, {});
      expect(await response.json()).toMatchObject({code:401});
    }
    expect(upload).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
  it('rejects oversized data before reading storage', async () => {
    const query = vi.spyOn(settingService, 'query');
    const oversized = 'data:image/png;base64,' + 'AAAA'.repeat(Math.ceil(10 * 1024 * 1024 / 3));
    await expect(settingService.setBackground({}, {background:oversized})).rejects.toMatchObject({code:400});
    expect(query).not.toHaveBeenCalled();
  });
  it('rejects a MIME mismatch without uploading or deleting objects', async () => {
    vi.spyOn(settingService, 'query').mockResolvedValue({background:key});
    const put = vi.spyOn(r2Service, 'putObj');
    const remove = vi.spyOn(r2Service, 'delete');
    await expect(settingService.setBackground({}, {background:'data:image/png;base64,AAAA'})).rejects.toMatchObject({code:400});
    expect(put).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
  it('preserves the old background when the replacement upload fails', async () => {
    vi.spyOn(settingService, 'query').mockResolvedValue({background:key});
    vi.spyOn(r2Service, 'putObj').mockRejectedValue(new Error('storage unavailable'));
    const remove = vi.spyOn(r2Service, 'delete');
    const refresh = vi.spyOn(settingService, 'refresh');
    await expect(settingService.setBackground({env:{}}, {background:'data:image/png;base64,iVBORw0KGgo='})).rejects.toThrow('storage unavailable');
    expect(remove).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
