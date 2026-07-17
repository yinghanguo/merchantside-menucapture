import type { ApiEnvelope } from '@menu-capture/shared';
import { API_BASE } from '../constants';

export class ApiError extends Error {
  constructor(
    readonly code: number,
    readonly msgKey: string,
    readonly detail?: unknown,
  ) {
    super(msgKey);
  }
}

// 会话由 store 注入，api 层不依赖 UI
let shopIdProvider: () => string = () => '';
export const setShopIdProvider = (fn: () => string): void => {
  shopIdProvider = fn;
};

export async function api<T>(
  path: string,
  opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        'content-type': 'application/json',
        'x-shop-id': shopIdProvider(),
        ...opts.headers,
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(0, 'menu_capture.error.network');
  }
  let json: ApiEnvelope<T>;
  try {
    json = (await res.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiError(0, 'menu_capture.error.network');
  }
  if (json.code !== 0) throw new ApiError(json.code, json.msg, json.data);
  return json.data as T;
}

// 模拟 presigned PUT（对象存储直传，不带业务鉴权头）
export async function putBinary(url: string, body: Blob | ArrayBuffer | Uint8Array): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      // RN 与 Node 的 BodyInit 类型定义冲突，运行时两端均接受二进制体
      body: body as unknown as BodyInit,
    });
  } catch {
    throw new ApiError(0, 'menu_capture.error.network');
  }
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as ApiEnvelope<unknown> | null;
    throw new ApiError(json?.code ?? res.status, json?.msg ?? 'menu_capture.error.network');
  }
}
