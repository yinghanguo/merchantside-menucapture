import { createUploadQueueStore } from '../src/stores/uploadQueue';
import { backoffMs } from '../src/upload/backoff';
import { processEntry, runQueue, UploaderDeps } from '../src/upload/uploader';
import { memoryStorage } from './helpers';

const MENU = 'menu-1';

const makeDeps = (
  store: ReturnType<typeof createUploadQueueStore>,
  overrides: Partial<UploaderDeps> = {},
): UploaderDeps & { calls: Record<string, number> } => {
  const calls: Record<string, number> = { presign: 0, put: 0, complete: 0 };
  return {
    calls,
    store,
    presign: async (_m, pageIndex) => {
      calls.presign++;
      return { page_id: `srv-${pageIndex}`, upload_urls: [`http://x/upload/${pageIndex}`] };
    },
    putFile: async () => {
      calls.put++;
    },
    complete: async () => {
      calls.complete++;
      return {
        quality: { passed: true, blur: 0.1, brightness: 0.8, skew_deg: 1 },
        enhanced_image_url: '/v1/files/enhanced/x',
      };
    },
    fileSize: async () => 1234,
    sleep: async () => undefined, // 测试不真等退避
    ...overrides,
  };
};

describe('uploader', () => {
  it('backoff is exponential: 1s, 2s, 4s', () => {
    expect([backoffMs(1), backoffMs(2), backoffMs(3)]).toEqual([1000, 2000, 4000]);
  });

  it('happy path drives entry to ready with enhanced url', async () => {
    const store = createUploadQueueStore(memoryStorage(), `t-${Math.random()}`);
    const { entry } = store.getState().addPage(MENU, 'u1', 'camera') as {
      ok: true;
      entry: { local_id: string };
    };
    const deps = makeDeps(store);
    const result = await processEntry(deps, entry.local_id);
    expect(result.status).toBe('ready');
    expect(result.enhanced_url).toBe('/v1/files/enhanced/x');
    expect(deps.calls).toEqual({ presign: 1, put: 1, complete: 1 });
  });

  it('quality fail lands in quality_failed without retry (需人工重拍)', async () => {
    const store = createUploadQueueStore(memoryStorage(), `t-${Math.random()}`);
    const { entry } = store.getState().addPage(MENU, 'u1', 'camera') as {
      ok: true;
      entry: { local_id: string };
    };
    const deps = makeDeps(store, {
      complete: async () => ({
        quality: { passed: false, blur: 0.9, brightness: 0.3, skew_deg: 10 },
        enhanced_image_url: null,
      }),
    });
    const result = await processEntry(deps, entry.local_id);
    expect(result.status).toBe('quality_failed');
    expect(deps.calls.presign).toBe(1); // 质检失败不自动重试
  });

  it('transient failures retry with backoff then succeed', async () => {
    const store = createUploadQueueStore(memoryStorage(), `t-${Math.random()}`);
    const { entry } = store.getState().addPage(MENU, 'u1', 'camera') as {
      ok: true;
      entry: { local_id: string };
    };
    let putAttempts = 0;
    const slept: number[] = [];
    const deps = makeDeps(store, {
      putFile: async () => {
        putAttempts++;
        if (putAttempts < 3) throw new Error('network');
      },
      sleep: async (ms) => {
        slept.push(ms);
      },
    });
    const result = await processEntry(deps, entry.local_id);
    expect(result.status).toBe('ready');
    expect(result.attempts).toBe(2);
    expect(slept).toEqual([1000, 2000]); // 指数退避
  });

  it('gives up after 3 attempts and stays upload_failed (M2 上限3次)', async () => {
    const store = createUploadQueueStore(memoryStorage(), `t-${Math.random()}`);
    const { entry } = store.getState().addPage(MENU, 'u1', 'camera') as {
      ok: true;
      entry: { local_id: string };
    };
    const deps = makeDeps(store, {
      putFile: async () => {
        throw new Error('network');
      },
    });
    const result = await processEntry(deps, entry.local_id);
    expect(result.status).toBe('upload_failed');
    expect(result.attempts).toBe(3);
    expect(deps.calls.presign).toBe(3);
  });

  it('runQueue aggregates per-page outcomes (整单进度聚合)', async () => {
    const store = createUploadQueueStore(memoryStorage(), `t-${Math.random()}`);
    store.getState().addPage(MENU, 'good', 'camera');
    store.getState().addPage(MENU, 'blurry', 'camera');
    const deps = makeDeps(store, {
      complete: async (_m, pageId) => ({
        quality: {
          passed: pageId !== 'srv-2', // 第二页质检不通过
          blur: 0.5,
          brightness: 0.5,
          skew_deg: 1,
        },
        enhanced_image_url: null,
      }),
    });
    const summary = await runQueue(deps, MENU);
    expect(summary).toEqual({ total: 2, ready: 1, quality_failed: 1, upload_failed: 0 });
  });
});
