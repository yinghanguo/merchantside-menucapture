/**
 * Batch 4 全链路串联 e2e：
 * 起真实 BFF + algo-mock 子进程，用客户端代码（api 层/上传器/轮询/菜品操作）
 * 走完 创建→上传→质检→解析→确认页操作(update/merge/split/not_dish/restore/新增)→提交→机审→live。
 */
import { execSync, spawn, type ChildProcess } from 'child_process';
import { mkdirSync } from 'fs';
import { join, resolve } from 'path';
import { memoryStorage } from './helpers';

jest.setTimeout(180_000);

const REPO = resolve(__dirname, '../../..');
const BFF_DIR = join(REPO, 'apps/bff');
const ALGO_DIR = join(REPO, 'apps/algo-mock');
const TMP = join(BFF_DIR, 'tmp');
const BFF_PORT = 4311;
const ALGO_PORT = 4312;
const BASE = `http://127.0.0.1:${BFF_PORT}`;

const SERVER_ENV = {
  ...process.env,
  DATABASE_URL: `file:${join(TMP, `fullchain-${process.pid}.db`)}`,
  STORAGE_DIR: join(TMP, `fullchain-storage-${process.pid}`),
  PORT: String(BFF_PORT),
  ALGO_PORT: String(ALGO_PORT),
  PUBLIC_BASE_URL: BASE,
  ALGO_BASE_URL: `http://127.0.0.1:${ALGO_PORT}`,
  REVIEW_DELAY_MS: '150',
  ALGO_MOCK_DELAY_MS: '150',
  PARSE_TIMEOUT_MS: '120000',
};

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitForHttp(url: string, timeoutMs = 40_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await fetch(url);
      return;
    } catch {
      if (Date.now() > deadline) throw new Error(`server not up: ${url}`);
      await sleep(400);
    }
  }
}

describe('full chain: client logic ↔ real BFF ↔ real algo-mock', () => {
  let bff: ChildProcess;
  let algo: ChildProcess;
  // 动态 import：需在设置 EXPO_PUBLIC_API_BASE 之后加载 api 层
  let apiClient: typeof import('../src/api/client');
  let menusApi: typeof import('../src/api/menus');
  let pagesApi: typeof import('../src/api/pages');
  let parseApi: typeof import('../src/api/parse');
  let dishesApi: typeof import('../src/api/dishes');
  let queueMod: typeof import('../src/stores/uploadQueue');
  let uploaderMod: typeof import('../src/upload/uploader');

  beforeAll(async () => {
    process.env.EXPO_PUBLIC_API_BASE = BASE;
    apiClient = await import('../src/api/client');
    menusApi = await import('../src/api/menus');
    pagesApi = await import('../src/api/pages');
    parseApi = await import('../src/api/parse');
    dishesApi = await import('../src/api/dishes');
    queueMod = await import('../src/stores/uploadQueue');
    uploaderMod = await import('../src/upload/uploader');

    mkdirSync(TMP, { recursive: true });
    execSync('npx prisma db push --skip-generate', {
      cwd: BFF_DIR,
      env: SERVER_ENV,
      stdio: 'ignore',
    });
    algo = spawn('npx', ['ts-node', 'src/main.ts'], { cwd: ALGO_DIR, env: SERVER_ENV, stdio: 'ignore' });
    bff = spawn('npx', ['ts-node', 'src/main.ts'], { cwd: BFF_DIR, env: SERVER_ENV, stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${ALGO_PORT}/algo/v1/tasks/ping`);
    await waitForHttp(`${BASE}/v1/menus`);
    apiClient.setShopIdProvider(() => 'shop_fullchain');
  });

  afterAll(() => {
    bff?.kill();
    algo?.kill();
  });

  it('draft → upload → parse → confirm ops → submit → live', async () => {
    // 1. 创建菜单
    const { menu_id } = await menusApi.createMenu('dinner');

    // 2. 客户端上传队列（真实 presign/PUT/complete）
    const store = queueMod.createUploadQueueStore(memoryStorage(), 'fullchain');
    store.getState().addPage(menu_id, 'mem://p1', 'camera');
    store.getState().addPage(menu_id, 'mem://p2', 'album');
    const summary = await uploaderMod.runQueue(
      {
        store,
        presign: pagesApi.presignPage,
        complete: pagesApi.completePage,
        fileSize: async () => PNG.length,
        putFile: async (url) => {
          const res = await fetch(url, {
            method: 'PUT',
            headers: { 'content-type': 'application/octet-stream' },
            body: PNG,
          });
          if (!res.ok) throw new Error(`put failed ${res.status}`);
        },
      },
      menu_id,
    );
    expect(summary).toEqual({ total: 2, ready: 2, quality_failed: 0, upload_failed: 0 });

    // 3. 解析（jp_print 固定样例）并轮询到 done
    const { task_id } = await parseApi.startParse(menu_id, { fixture: 'jp_print' });
    let result;
    for (let i = 0; i < 60; i++) {
      result = await parseApi.getParseResult(menu_id, task_id);
      if (result.status !== 'running') break;
      await sleep(200);
    }
    expect(result!.status).toBe('done');
    const dishes = result!.dishes!;
    expect(dishes).toHaveLength(20);
    const needConfirm = dishes.filter((d) => d.confirm_status === 'need_confirm');
    expect(needConfirm).toHaveLength(6);

    // 4. 确认页操作
    // 4a. update：改译名 → translation_source 变 merchant_edit（角标消失）
    const first = needConfirm[0];
    const updated = await dishesApi.patchDish(menu_id, first.dish_id, {
      op: 'update',
      name_zh: '商戶修正的譯名',
      confirm_status: 'confirmed',
    });
    expect(updated.translation_source).toBe('merchant_edit');
    expect(updated.confirm_status).toBe('confirmed');

    // 4b. merge：拆行的两道合并，被并行可 restore（撤销路径）
    const splitA = dishes.find((d) => d.name_original === '炙り明太子')!;
    const splitB = dishes.find((d) => d.name_original === 'チーズトースト')!;
    const merged = await dishesApi.patchDish<{ dish: unknown; merged: string[] }>(
      menu_id,
      splitA.dish_id,
      { op: 'merge', merge_with: [splitB.dish_id] },
    );
    expect(merged.merged).toEqual([splitB.dish_id]);
    const restoredB = await dishesApi.patchDish(menu_id, splitB.dish_id, { op: 'restore' });
    expect(restoredB.is_deleted).toBe(false);

    // 4c. split：一行拆两条
    const target = dishes.find((d) => d.name_original === '鶏の唐揚げ')!;
    const split = await dishesApi.patchDish<{ dishes: Array<{ dish_id: string }> }>(
      menu_id,
      target.dish_id,
      {
        op: 'split',
        split_into: [
          { name_original: '鶏の唐揚げ', prices: [{ amount: 580, currency: 'JPY', spec: 'S', price_type: 'fixed' }] },
          { name_original: '鶏の唐揚げ L', prices: [{ amount: 1180, currency: 'JPY', spec: 'L', price_type: 'fixed' }] },
        ],
      },
    );
    expect(split.dishes).toHaveLength(2);

    // 4d. not_dish：宣传语标记非菜品
    const notDish = dishes.find((d) => d.name_original.includes('ようこそ'))!;
    const marked = await dishesApi.patchDish(menu_id, notDish.dish_id, { op: 'not_dish' });
    expect(marked.confirm_status).toBe('marked_not_dish');

    // 4e. 手动新增（无 bbox / page_id，A4）
    const added = await dishesApi.addDish(menu_id, {
      name_original: '本日の裏メニュー',
      name_zh: '今日隐藏菜单',
      prices: [{ amount: 990, currency: 'JPY', spec: 'regular', price_type: 'fixed' }],
    });
    expect(added.confirm_status).toBe('merchant_added');
    expect(added.page_id).toBeNull();

    // 5. 提交：剩余 need_confirm 未清 → 40003；skip_unconfirmed 放行（A10）
    await expect(menusApi.submitMenu(menu_id, false)).rejects.toMatchObject({ code: 40003 });
    const submitted = await menusApi.submitMenu(menu_id, true);
    expect(submitted.status).toBe('reviewing');

    // 6. 机审通过 → live
    let detail;
    for (let i = 0; i < 40; i++) {
      detail = await menusApi.getMenu(menu_id);
      if (detail.status !== 'reviewing') break;
      await sleep(150);
    }
    expect(detail!.status).toBe('live');
    expect(detail!.live_at).not.toBeNull();

    // 7. 列表可见且计数正确
    const list = await menusApi.listMenus();
    const item = list.menus.find((m) => m.menu_id === menu_id)!;
    expect(item.page_count).toBe(2);
    expect(item.dish_count).toBeGreaterThanOrEqual(20); // 20 - 1(not_dish) + 1(split新增) + 1(手动新增)
  });
});
