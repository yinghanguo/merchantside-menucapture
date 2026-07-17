# 境外商家端「菜单智能录入」— P0 全四批已交付

Batch 1（数据模型+BFF+Mock算法+seed）→ Batch 2（M1 拍摄导入 + M2 上传解析）→ Batch 3（M3 确认与编辑页）→ Batch 4（M4 列表状态 + 全链路串联 e2e + i18n）。

任务书见 [docs/menu-capture-brief.md](docs/menu-capture-brief.md)，契约裁决记录见 [docs/decision-log.md](docs/decision-log.md)，工程规范见 [CLAUDE.md](CLAUDE.md)。

## 结构

```
packages/shared     契约的唯一代码化载体：枚举/类型/错误码/状态机/Mock fixtures
apps/bff            NestJS 业务后端：菜单/页/菜品/解析编排/机审打桩（SQLite + Prisma + 本地对象存储 Mock）
apps/algo-mock      算法 Mock 服务：四场景（normal/low_conf/fail/timeout）× 三 fixture（日文印刷/泰英双语/手写）
apps/merchant-app   RN 商家端（Expo 52 + expo-router）：拍摄导入/上传队列/解析轮询/确认与编辑页/菜单列表
```

商家端 Web 预览：`npm run web -w @menu-capture/merchant-app`（:8081，需 BFF 与 algo-mock 已启动）；
真机/模拟器：`npx expo run:ios`（PDF 导入等原生能力需 dev build）。

## 快速开始

```bash
npm install                 # 会自动 prisma generate
npm run seed                # 建表 + 灌入 3 份样例菜单（任务书 M5）
npm run dev:algo            # :4100 算法 Mock
npm run dev:bff             # :4000 BFF

# 体验
curl -H "x-shop-id: shop_demo_tokyo" http://localhost:4000/v1/menus
```

全链路（拍摄→解析→确认→提交→生效）示例见 `docs/decision-log.md` 的 Mock 场景说明；解析场景可用 header 控制：

```bash
# 发起解析时指定场景与样例
curl -X POST -H "x-shop-id: <shop>" -H "x-mock-scenario: low_conf" -H "x-mock-fixture: handwritten" \
  http://localhost:4000/v1/menus/<menu_id>/parse
```

## 质量门禁

```bash
npm run lint
npm run typecheck
npm test                    # shared/algo-mock 单测 + bff 单测与接口 e2e（状态机全部合法/非法流转）
```
