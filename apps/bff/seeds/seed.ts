import { mkdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { PrismaClient } from '@prisma/client';
import {
  AlgoDish,
  CONFIDENCE_AUTO_PASS_THRESHOLD,
  FIXTURES,
  FixtureName,
  MenuStatus,
  SceneTag,
} from '@menu-capture/shared';
import { loadDotEnv } from '../src/common/env';
import { mockQuality } from '../src/modules/pages/quality.mock';

loadDotEnv(resolve(__dirname, '..'));
const prisma = new PrismaClient();

// 1x1 透明 PNG，作为样例菜单页的占位图
const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const storageRoot = resolve(
  resolve(__dirname, '..'),
  process.env.STORAGE_DIR ?? './storage',
);

interface SeedSpec {
  shopId: string;
  sceneTag: SceneTag;
  fixture: FixtureName;
  status: MenuStatus;
  label: string;
}

const SPECS: SeedSpec[] = [
  {
    shopId: 'shop_demo_tokyo',
    sceneTag: 'regular',
    fixture: 'jp_print',
    status: 'pending_confirm',
    label: '日文印刷体（待确认，含拆行/价格错位/时价/非菜品混入）',
  },
  {
    shopId: 'shop_demo_bangkok',
    sceneTag: 'dinner',
    fixture: 'th_bilingual',
    status: 'live',
    label: '泰英双语（已生效，含双币/多规格）',
  },
  {
    shopId: 'shop_demo_tokyo',
    sceneTag: 'lunch',
    fixture: 'handwritten',
    status: 'pending_confirm',
    label: '手写体（待确认，整块低置信）',
  },
];

function writePlaceholder(pageId: string): void {
  for (const kind of ['raw', 'enhanced'] as const) {
    mkdirSync(join(storageRoot, kind), { recursive: true });
    writeFileSync(join(storageRoot, kind, `${pageId}.bin`), PLACEHOLDER_PNG);
  }
}

async function seedMenu(spec: SeedSpec): Promise<string> {
  const dishes: AlgoDish[] = FIXTURES[spec.fixture];
  const pageCount = Math.max(...dishes.map((d) => d.page_index ?? 1));

  const menu = await prisma.menu.create({
    data: {
      shop_id: spec.shopId,
      scene_tag: spec.sceneTag,
      status: spec.status,
      live_at: spec.status === 'live' ? new Date() : null,
    },
  });

  const pageIds: string[] = [];
  for (let i = 1; i <= pageCount; i++) {
    const md5 = `seed-${spec.fixture}-${i}`;
    const page = await prisma.menuPage.create({
      data: {
        menu_id: menu.menu_id,
        page_index: i,
        upload_status: 'uploaded',
        file_md5: md5,
        file_size: PLACEHOLDER_PNG.length,
        quality_json: JSON.stringify(mockQuality(md5, i)),
      },
    });
    writePlaceholder(page.page_id);
    await prisma.menuPage.update({
      where: { page_id: page.page_id },
      data: {
        raw_image_url: `/v1/files/raw/${page.page_id}`,
        enhanced_image_url: `/v1/files/enhanced/${page.page_id}`,
      },
    });
    pageIds.push(page.page_id);
  }

  const task = await prisma.parseTask.create({
    data: { menu_id: menu.menu_id, status: 'done', progress: 100, finished_at: new Date() },
  });
  void task;

  for (let i = 0; i < dishes.length; i++) {
    const d = dishes[i];
    const auto = d.confidence.overall >= CONFIDENCE_AUTO_PASS_THRESHOLD;
    // live 菜单不允许残留 need_confirm：视为商户已确认
    const confirm = spec.status === 'live' ? (auto ? 'auto_pass' : 'confirmed') : auto ? 'auto_pass' : 'need_confirm';
    await prisma.dishItem.create({
      data: {
        menu_id: menu.menu_id,
        page_id: pageIds[Math.min((d.page_index ?? 1) - 1, pageIds.length - 1)],
        bbox_json: JSON.stringify(d.bbox),
        name_original: d.name_original,
        lang: d.lang,
        name_zh: d.name_zh,
        name_en: d.name_en,
        translation_source: d.translation_source,
        description: d.description ?? null,
        category: d.category ?? null,
        category_std: d.category_std ?? null,
        prices_json: JSON.stringify(d.prices),
        tags_json: JSON.stringify(d.tags ?? []),
        confidence_json: JSON.stringify(d.confidence),
        confirm_status: confirm,
        sort_index: i,
      },
    });
  }
  return menu.menu_id;
}

async function main(): Promise<void> {
  // seed 可重复执行：清空业务表
  await prisma.dishItem.deleteMany();
  await prisma.parseTask.deleteMany();
  await prisma.menuPage.deleteMany();
  await prisma.menu.deleteMany();
  await prisma.stubMessage.deleteMany();

  console.log('Seeding 3 sample menus (任务书 M5)...\n');
  for (const spec of SPECS) {
    const menuId = await seedMenu(spec);
    console.log(`  [${spec.shopId}] menu_id=${menuId}`);
    console.log(`    ${spec.label} → status=${spec.status}\n`);
  }
  const dishCount = await prisma.dishItem.count();
  const needConfirm = await prisma.dishItem.count({ where: { confirm_status: 'need_confirm' } });
  console.log(`Done. dishes=${dishCount} (need_confirm=${needConfirm})`);
  console.log('Try: curl -H "x-shop-id: shop_demo_tokyo" http://localhost:4000/v1/menus');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
