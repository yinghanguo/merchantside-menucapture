import { execSync } from 'child_process';
import { mkdirSync } from 'fs';
import { resolve } from 'path';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';

const BFF_ROOT = resolve(__dirname, '..');
const TMP = resolve(BFF_ROOT, 'tmp');

// 环境必须在应用模块加载前注入
mkdirSync(TMP, { recursive: true });
process.env.DATABASE_URL = `file:${resolve(TMP, `e2e-${process.pid}.db`)}`;
process.env.STORAGE_DIR = resolve(TMP, `e2e-storage-${process.pid}`);
process.env.PUBLIC_BASE_URL = '';
process.env.ALGO_MOCK_DELAY_MS = '150';
process.env.ALGO_MOCK_TIMEOUT_DONE_MS = '1500';
process.env.PARSE_TIMEOUT_MS = '300';
process.env.REVIEW_DELAY_MS = '120';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AlgoAppModule } from '../../algo-mock/src/app.module';

const SHOP = 'shop_e2e_a';
const SHOP_B = 'shop_e2e_b';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('BFF e2e (任务书 M5 验收)', () => {
  let bff: INestApplication;
  let algo: INestApplication;
  let prisma: PrismaService;

  const api = () => request(bff.getHttpServer());

  beforeAll(async () => {
    // 每次运行都是全新的临时库文件，无需 force-reset
    execSync('npx prisma db push --skip-generate', {
      cwd: BFF_ROOT,
      env: process.env,
      stdio: 'ignore',
    });
    algo = await NestFactory.create(AlgoAppModule, { logger: false });
    await algo.listen(0);
    const addr = algo.getHttpServer().address() as { port: number };
    process.env.ALGO_BASE_URL = `http://127.0.0.1:${addr.port}`;

    bff = await NestFactory.create(AppModule, { logger: false });
    await bff.init();
    prisma = bff.get(PrismaService);
  });

  afterAll(async () => {
    await bff?.close();
    await algo?.close();
  });

  // ---------- helpers ----------
  const createMenu = async (sceneTag = 'regular', shop = SHOP): Promise<string> => {
    const res = await api().post('/v1/menus').set('x-shop-id', shop).send({ scene_tag: sceneTag });
    expect(res.status).toBe(201);
    expect(res.body.code).toBe(0);
    return res.body.data.menu_id;
  };

  const addReadyPage = async (menuId: string, pageIndex: number, md5 = `md5-${pageIndex}`) => {
    const pre = await api()
      .post(`/v1/menus/${menuId}/pages/presign`)
      .set('x-shop-id', SHOP)
      .send({ page_index: pageIndex, file_size: PNG.length, md5 });
    expect(pre.body.code).toBe(0);
    const { page_id, upload_urls } = pre.body.data;
    const put = await api()
      .put(upload_urls[0])
      .set('Content-Type', 'application/octet-stream')
      .send(PNG);
    expect(put.body.code).toBe(0);
    const done = await api()
      .post(`/v1/menus/${menuId}/pages/${page_id}/complete`)
      .set('x-shop-id', SHOP)
      .send({});
    expect(done.body.code).toBe(0);
    return { pageId: page_id as string, quality: done.body.data.quality };
  };

  const startParse = async (menuId: string, scenario: string, fixture?: string) => {
    let req = api().post(`/v1/menus/${menuId}/parse`).set('x-shop-id', SHOP).set('x-mock-scenario', scenario);
    if (fixture) req = req.set('x-mock-fixture', fixture);
    const res = await req.send({});
    return res;
  };

  const pollParse = async (menuId: string, taskId: string, timeoutMs = 8000) => {
    const deadline = Date.now() + timeoutMs;
    let last;
    while (Date.now() < deadline) {
      const res = await api()
        .get(`/v1/menus/${menuId}/parse-result`)
        .query({ task_id: taskId })
        .set('x-shop-id', SHOP);
      last = res.body.data;
      if (last?.status === 'done' || last?.status === 'failed') return last;
      await sleep(60);
    }
    return last;
  };

  const detail = async (menuId: string, shop = SHOP) =>
    api().get(`/v1/menus/${menuId}`).set('x-shop-id', shop);

  const submit = async (menuId: string, body: Record<string, unknown> = {}) =>
    api().post(`/v1/menus/${menuId}/submit`).set('x-shop-id', SHOP).send(body);

  // ---------- 鉴权与路由 ----------
  it('missing x-shop-id → 40101', async () => {
    const res = await api().get('/v1/menus');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe(40101);
  });

  it('unknown route → 40400', async () => {
    const res = await api().get('/v1/nope').set('x-shop-id', SHOP);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe(40400);
  });

  it('invalid scene_tag → 40000', async () => {
    const res = await api().post('/v1/menus').set('x-shop-id', SHOP).send({ scene_tag: 'brunch' });
    expect(res.body.code).toBe(40000);
  });

  // ---------- 幸福路径全生命周期 ----------
  it('full lifecycle: draft → parsing → pending_confirm → reviewing → live', async () => {
    const menuId = await createMenu();

    // 非法流转：draft 直接提交
    expect((await submit(menuId)).body.code).toBe(40001);
    // 无页发起解析
    const noPages = await startParse(menuId, 'normal');
    expect(noPages.body.code).toBe(40002);

    const p1 = await addReadyPage(menuId, 1);
    await addReadyPage(menuId, 2);
    expect(p1.quality.passed).toBe(true);

    // 原图可访问（模拟对象存储读路径）
    const file = await api().get(`/v1/files/raw/${p1.pageId}`);
    expect(file.status).toBe(200);

    const parse = await startParse(menuId, 'normal', 'jp_print');
    expect(parse.body.code).toBe(0);
    const taskId = parse.body.data.task_id;

    // 非法流转：parsing 中重复解析 / 提交 / presign
    expect((await startParse(menuId, 'normal')).body.code).toBe(40001);
    expect((await submit(menuId)).body.code).toBe(40001);

    const result = await pollParse(menuId, taskId);
    expect(result.status).toBe('done');
    expect(result.dishes).toHaveLength(20);

    const d1 = (await detail(menuId)).body.data;
    expect(d1.status).toBe('pending_confirm');
    const needConfirm = d1.dishes.filter((d: { confirm_status: string }) => d.confirm_status === 'need_confirm');
    expect(needConfirm).toHaveLength(6);

    // pending_confirm 后页集合冻结
    const frozen = await api()
      .post(`/v1/menus/${menuId}/pages/presign`)
      .set('x-shop-id', SHOP)
      .send({ page_index: 3, file_size: 10, md5: 'x' });
    expect(frozen.body.code).toBe(40006);

    // A10：存在 need_confirm 且未显式跳过 → 40003
    const blocked = await submit(menuId);
    expect(blocked.body.code).toBe(40003);
    expect(blocked.body.data.remaining).toBe(6);

    // 逐条确认
    for (const d of needConfirm) {
      const res = await api()
        .patch(`/v1/menus/${menuId}/dishes/${d.dish_id}`)
        .set('x-shop-id', SHOP)
        .send({ op: 'update', confirm_status: 'confirmed' });
      expect(res.body.code).toBe(0);
      expect(res.body.data.confirm_status).toBe('confirmed');
    }

    // merge：主行吸收 + 被并软删可 restore
    const alive = d1.dishes.filter((d: { confirm_status: string }) => d.confirm_status === 'auto_pass');
    const [main, absorbed] = alive;
    const merged = await api()
      .patch(`/v1/menus/${menuId}/dishes/${main.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({ op: 'merge', merge_with: [absorbed.dish_id], name_zh: '合并后的菜' });
    expect(merged.body.code).toBe(0);
    expect(merged.body.data.merged).toEqual([absorbed.dish_id]);
    expect(merged.body.data.dish.translation_source).toBe('merchant_edit');

    let d2 = (await detail(menuId)).body.data;
    const absorbedRow = d2.dishes.find((d: { dish_id: string }) => d.dish_id === absorbed.dish_id);
    expect(absorbedRow.is_deleted).toBe(true);
    expect(absorbedRow.merged_into).toBe(main.dish_id);

    const restored = await api()
      .patch(`/v1/menus/${menuId}/dishes/${absorbed.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({ op: 'restore' });
    expect(restored.body.code).toBe(0);
    expect(restored.body.data.is_deleted).toBe(false);

    // split：一行拆两条
    const splitTarget = alive[2];
    const split = await api()
      .patch(`/v1/menus/${menuId}/dishes/${splitTarget.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({
        op: 'split',
        split_into: [
          { name_original: '拆分A', prices: [{ amount: 100, currency: 'JPY', spec: 'regular', price_type: 'fixed' }] },
          { name_original: '拆分B', prices: [{ amount: 200, currency: 'JPY', spec: 'regular', price_type: 'fixed' }] },
        ],
      });
    expect(split.body.code).toBe(0);
    expect(split.body.data.dishes).toHaveLength(2);

    // not_dish 可撤销
    const notDishTarget = alive[3];
    const marked = await api()
      .patch(`/v1/menus/${menuId}/dishes/${notDishTarget.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({ op: 'not_dish' });
    expect(marked.body.data.confirm_status).toBe('marked_not_dish');
    expect(marked.body.data.is_deleted).toBe(true);

    // A4：手动新增可无 page_id / bbox
    const added = await api()
      .post(`/v1/menus/${menuId}/dishes`)
      .set('x-shop-id', SHOP)
      .send({
        name_original: '本日限定丼',
        name_zh: '本日限定盖饭',
        prices: [{ amount: 980, currency: 'JPY', spec: 'regular', price_type: 'fixed' }],
      });
    expect(added.body.code).toBe(0);
    expect(added.body.data.confirm_status).toBe('merchant_added');
    expect(added.body.data.page_id).toBeNull();

    // 错误操作码
    const badOp = await api()
      .patch(`/v1/menus/${menuId}/dishes/${main.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({ op: 'explode' });
    expect(badOp.body.code).toBe(40005);
    const missingDish = await api()
      .patch(`/v1/menus/${menuId}/dishes/00000000-0000-0000-0000-000000000000`)
      .set('x-shop-id', SHOP)
      .send({ op: 'update' });
    expect(missingDish.body.code).toBe(40402);

    // 提交 → 机审 → live
    const ok = await submit(menuId);
    expect(ok.body.code).toBe(0);
    expect(ok.body.data.status).toBe('reviewing');

    // reviewing 中禁改
    const lockedEdit = await api()
      .patch(`/v1/menus/${menuId}/dishes/${main.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({ op: 'update', name_zh: 'x' });
    expect(lockedEdit.body.code).toBe(40006);

    await sleep(400);
    d2 = (await detail(menuId)).body.data;
    expect(d2.status).toBe('live');
    expect(d2.live_at).not.toBeNull();

    // A9：live 终态禁改，仅可软删
    const liveEdit = await api()
      .patch(`/v1/menus/${menuId}/dishes/${main.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({ op: 'update', name_zh: 'x' });
    expect(liveEdit.body.code).toBe(40006);

    const del = await api().delete(`/v1/menus/${menuId}`).set('x-shop-id', SHOP);
    expect(del.body.code).toBe(0);
    expect((await detail(menuId)).body.code).toBe(40401);

    const list = await api().get('/v1/menus').set('x-shop-id', SHOP);
    expect(
      list.body.data.menus.find((m: { menu_id: string }) => m.menu_id === menuId),
    ).toBeUndefined();
  });

  // ---------- 低置信 + 显式跳过 ----------
  it('low_conf: all need_confirm, skip_unconfirmed passes submit', async () => {
    const menuId = await createMenu('lunch');
    await addReadyPage(menuId, 1);
    const parse = await startParse(menuId, 'low_conf', 'handwritten');
    const result = await pollParse(menuId, parse.body.data.task_id);
    expect(result.status).toBe('done');
    expect(
      result.dishes.every((d: { confirm_status: string }) => d.confirm_status === 'need_confirm'),
    ).toBe(true);

    expect((await submit(menuId)).body.code).toBe(40003);
    const skipped = await submit(menuId, { skip_unconfirmed: true });
    expect(skipped.body.code).toBe(0);
    await sleep(400);
    expect((await detail(menuId)).body.data.status).toBe('live');
  });

  // ---------- 解析失败与整单重试（A2） ----------
  it('fail scenario: menu falls back to draft with error, retry succeeds', async () => {
    const menuId = await createMenu();
    await addReadyPage(menuId, 1);
    const parse = await startParse(menuId, 'fail');
    const result = await pollParse(menuId, parse.body.data.task_id);
    expect(result.status).toBe('failed');
    expect(result.error).toBe('UNREADABLE_IMAGE');

    const d = (await detail(menuId)).body.data;
    expect(d.status).toBe('draft');
    expect(d.last_parse_error).toBe('UNREADABLE_IMAGE');

    const retry = await startParse(menuId, 'normal', 'th_bilingual');
    expect(retry.body.code).toBe(0);
    const retryResult = await pollParse(menuId, retry.body.data.task_id);
    expect(retryResult.status).toBe('done');
    expect(retryResult.dishes.length).toBeGreaterThanOrEqual(15);
    expect((await detail(menuId)).body.data.status).toBe('pending_confirm');
  });

  // ---------- 超时转后台 + 站内消息打桩（M2） ----------
  it('timeout scenario: flips to background, completes with stub message', async () => {
    const menuId = await createMenu('dinner');
    await addReadyPage(menuId, 1);
    const parse = await startParse(menuId, 'timeout', 'jp_print');
    const taskId = parse.body.data.task_id;

    await sleep(450); // 超过 PARSE_TIMEOUT_MS=300
    const running = await api()
      .get(`/v1/menus/${menuId}/parse-result`)
      .query({ task_id: taskId })
      .set('x-shop-id', SHOP);
    expect(running.body.data.status).toBe('running');
    expect(running.body.data.background).toBe(true);

    const result = await pollParse(menuId, taskId);
    expect(result.status).toBe('done');
    expect(result.background).toBe(true);

    const msgs = await prisma.stubMessage.findMany({
      where: { shop_id: SHOP, type: 'menu_parse_done' },
    });
    expect(msgs.some((m) => JSON.parse(m.payload).menu_id === menuId)).toBe(true);
  });

  // ---------- 页就绪校验 ----------
  it('page guards: not uploaded / bad quality / page limit / replace / bad token', async () => {
    const menuId = await createMenu();

    // presign 未上传 → complete 40000；parse 40002
    const pre = await api()
      .post(`/v1/menus/${menuId}/pages/presign`)
      .set('x-shop-id', SHOP)
      .send({ page_index: 1, file_size: 100, md5: 'aa' });
    const pageId = pre.body.data.page_id;
    const completeEarly = await api()
      .post(`/v1/menus/${menuId}/pages/${pageId}/complete`)
      .set('x-shop-id', SHOP)
      .send({});
    expect(completeEarly.body.code).toBe(40000);
    expect((await startParse(menuId, 'normal')).body.code).toBe(40002);

    // 伪造 token → 40102
    const badToken = await api()
      .put(`/v1/upload/${pageId}?token=forged`)
      .set('Content-Type', 'application/octet-stream')
      .send(PNG);
    expect(badToken.body.code).toBe(40102);

    // 质检不通过（md5 以 bad 开头）→ parse 40002 quality_failed
    const bad = await addReadyPage(menuId, 1, 'bad-blurry');
    expect(bad.quality.passed).toBe(false);
    const notReady = await startParse(menuId, 'normal');
    expect(notReady.body.code).toBe(40002);
    expect(notReady.body.data.pages[0].reason).toBe('quality_failed');

    // 同 index 重新 presign 视为替换：页数不增
    await addReadyPage(menuId, 1, 'retaken');
    const list = await api().get('/v1/menus').set('x-shop-id', SHOP);
    const item = list.body.data.menus.find((m: { menu_id: string }) => m.menu_id === menuId);
    expect(item.page_count).toBe(1);

    // 30 页上限
    for (let i = 2; i <= 30; i++) {
      const r = await api()
        .post(`/v1/menus/${menuId}/pages/presign`)
        .set('x-shop-id', SHOP)
        .send({ page_index: i, file_size: 100, md5: `m${i}` });
      expect(r.body.code).toBe(0);
    }
    const over = await api()
      .post(`/v1/menus/${menuId}/pages/presign`)
      .set('x-shop-id', SHOP)
      .send({ page_index: 31, file_size: 100, md5: 'm31' });
    expect(over.body.code).toBe(40004);
  });

  // ---------- B7：显式删除页 ----------
  it('DELETE page: draft only, gone pages block parse', async () => {
    const menuId = await createMenu();
    const p = await addReadyPage(menuId, 1);

    const del = await api()
      .delete(`/v1/menus/${menuId}/pages/${p.pageId}`)
      .set('x-shop-id', SHOP);
    expect(del.body.code).toBe(0);
    expect(del.body.data.deleted).toBe(true);

    // 已删页不可重复删；无页不可解析
    const again = await api()
      .delete(`/v1/menus/${menuId}/pages/${p.pageId}`)
      .set('x-shop-id', SHOP);
    expect(again.body.code).toBe(40403);
    expect((await startParse(menuId, 'normal')).body.code).toBe(40002);

    // 解析完成后（pending_confirm）页集合冻结，禁删
    const p2 = await addReadyPage(menuId, 1);
    const parse = await startParse(menuId, 'normal', 'jp_print');
    await pollParse(menuId, parse.body.data.task_id);
    const frozen = await api()
      .delete(`/v1/menus/${menuId}/pages/${p2.pageId}`)
      .set('x-shop-id', SHOP);
    expect(frozen.body.code).toBe(40006);
  });

  // ---------- 跨店越权 ----------
  it('cross-shop access → 40301', async () => {
    const menuId = await createMenu('regular', SHOP);
    expect((await detail(menuId, SHOP_B)).body.code).toBe(40301);
    const listOther = await api()
      .get('/v1/menus')
      .query({ shop_id: SHOP })
      .set('x-shop-id', SHOP_B);
    expect(listOther.body.code).toBe(40301);
    const task = await api()
      .get(`/v1/menus/${menuId}/parse-result`)
      .query({ task_id: 'whatever' })
      .set('x-shop-id', SHOP);
    expect(task.body.code).toBe(40404);
  });

  // ---------- 驳回与重新编辑（A9） ----------
  it('reject flow: REJECT trigger → rejected → edit back to pending_confirm → live', async () => {
    const menuId = await createMenu();
    await addReadyPage(menuId, 1);
    const parse = await startParse(menuId, 'normal', 'th_bilingual');
    const result = await pollParse(menuId, parse.body.data.task_id);
    expect(result.status).toBe('done');

    const target = result.dishes[0];
    await api()
      .patch(`/v1/menus/${menuId}/dishes/${target.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({ op: 'update', name_zh: 'REJECT违禁词菜名' });

    await submit(menuId, { skip_unconfirmed: true });
    await sleep(400);
    let d = (await detail(menuId)).body.data;
    expect(d.status).toBe('rejected');
    expect(d.reject_reason).toBe('menu_capture.reject.forbidden_content_mock');

    // rejected 上编辑即回 pending_confirm
    const fix = await api()
      .patch(`/v1/menus/${menuId}/dishes/${target.dish_id}`)
      .set('x-shop-id', SHOP)
      .send({ op: 'update', name_zh: '合规菜名' });
    expect(fix.body.code).toBe(0);
    d = (await detail(menuId)).body.data;
    expect(d.status).toBe('pending_confirm');

    await submit(menuId, { skip_unconfirmed: true });
    await sleep(400);
    expect((await detail(menuId)).body.data.status).toBe('live');
  });
});
