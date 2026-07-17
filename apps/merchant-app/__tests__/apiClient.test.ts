import { api, ApiError, putBinary, setShopIdProvider } from '../src/api/client';

const mockFetch = (impl: (url: string, init?: RequestInit) => Promise<Response>) => {
  (globalThis as { fetch: unknown }).fetch = jest.fn(impl);
  return globalThis.fetch as jest.Mock;
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('api client', () => {
  it('unwraps envelope and injects x-shop-id header', async () => {
    setShopIdProvider(() => 'shop_x');
    const f = mockFetch(async () => jsonResponse({ code: 0, msg: 'ok', data: { menu_id: 'm1' } }));
    const data = await api<{ menu_id: string }>('/v1/menus', { method: 'POST', body: {} });
    expect(data.menu_id).toBe('m1');
    const [, init] = f.mock.calls[0];
    expect((init.headers as Record<string, string>)['x-shop-id']).toBe('shop_x');
  });

  it('maps BFF error envelope to ApiError with msgKey (i18n key 透传)', async () => {
    mockFetch(async () =>
      jsonResponse(
        { code: 40003, msg: 'menu_capture.error.need_confirm_remaining', data: { remaining: 6 } },
        409,
      ),
    );
    await expect(api('/v1/menus/x/submit', { method: 'POST' })).rejects.toMatchObject({
      code: 40003,
      msgKey: 'menu_capture.error.need_confirm_remaining',
      detail: { remaining: 6 },
    });
  });

  it('maps network failure to network error key', async () => {
    mockFetch(async () => {
      throw new Error('offline');
    });
    await expect(api('/v1/menus')).rejects.toMatchObject({
      code: 0,
      msgKey: 'menu_capture.error.network',
    });
  });

  it('putBinary succeeds on 2xx and throws ApiError otherwise', async () => {
    mockFetch(async () => jsonResponse({ code: 0, msg: 'ok', data: null }));
    await expect(putBinary('http://x/upload', new Uint8Array([1]))).resolves.toBeUndefined();

    mockFetch(async () =>
      jsonResponse({ code: 40102, msg: 'menu_capture.error.invalid_upload_token', data: null }, 401),
    );
    await expect(putBinary('http://x/upload', new Uint8Array([1]))).rejects.toEqual(
      expect.any(ApiError),
    );
  });
});
