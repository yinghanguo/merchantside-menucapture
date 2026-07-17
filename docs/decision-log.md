# 契约歧义裁决与技术选型记录（Batch 1，产品已确认 2026-07-17）

任务书（docs/menu-capture-brief.md）为契约唯一来源；下列条目为经产品确认的**补充与放宽**，代码实现以本文件+任务书为准。

## 歧义裁决（A1–A11）

| # | 裁决 |
|---|---|
| A1 | **契约新增** `GET /v1/menus/{id}`：返回菜单+页+当前菜品全量（含被软删/标记非菜品的条目及标志位，供客户端撤销栈使用），另带最近解析任务摘要与 `last_parse_error` |
| A2 | 解析失败不新增状态枚举：菜单回落 `draft`，失败原因记于解析任务及菜单 `last_parse_error` 字段；重试即再次 POST parse |
| A3 | 菜品操作语义：`merge` 主行吸收（body 带 `merge_with:[dish_ids]`），被并行软删并记 `merged_into`；`split` body 带两份表单，原行更新+新建一行并返回；`not_dish` 软删可恢复；**契约新增 `op=restore`** 支持撤销落库。merge/split 的撤销由客户端以逆操作（restore/update）实现，BFF 不存历史 |
| A4 | `DishItem.page_id` 与 `bbox` 对 `merchant_added`（手动新增）条目放宽为可空；其余结构与枚举值不变 |
| A5 | Mock 算法服务连同 `name_zh` / `name_en` / `translation_source`（entity_db/mt）一起返回，翻译属算法链路 |
| A6 | `category_std` 与 `tags` 枚举由 packages/shared 定义（标准类目 14 项、tags 含辣度 spicy_0–3/素食/清真等），见 src/enums.ts |
| A7 | Batch 1 按契约由 BFF 在 complete 时返回质检结果与增强图（Mock 实现）；客户端本地增强留 Batch 2 决策 |
| A8 | BFF ↔ 算法服务采用轮询（BFF 轮询 algo-mock 的 task 接口），不做回调 |
| A9 | P0 中 `live` 为终态（仅可软删）；`rejected` 上任何一次编辑即流转回 `pending_confirm` |
| A10 | 提交跳过未确认项：`POST /submit` body `skip_unconfirmed: true`；缺省 false 时如有 need_confirm 返回错误码 40003 |
| A11 | 独立仓库 `menu-capture/`，任务书与 CLAUDE.md 落盘于此 |

## 技术选型（经确认）

- 存储：SQLite 文件 + Prisma（schema 可无缝迁 PostgreSQL）；SQLite 无 Json/枚举列类型，JSON 字段序列化存 TEXT（`*_json` 列），映射层统一转换
- Monorepo：npm workspaces（本机无 pnpm，经产品确认方案时约定"不引全局工具"，故用 npm 原生 workspaces，结构不变）
- algo-mock：与 BFF 同用 NestJS
- 对象存储 Mock：BFF 本地目录 + 模拟 presigned PUT 端点（presign 返回指向 BFF 自身的带 token 上传 URL）
- BFF→算法 HTTP：Node 原生 fetch，无额外依赖

## Batch 2 决策（产品已确认 2026-07-17，B1–B8）

| # | 裁决 |
|---|---|
| B1 | 客户端 Expo SDK 52 + expo-router；PDF 等原生能力经 `expo run:ios` prebuild，其余功能 Expo Go/Web 可用 |
| B2 | PDF 逐页转图用 react-native-pdf-thumbnail（原生），web/Expo Go 优雅降级提示 |
| B3 | 状态持久化 zustand + AsyncStorage（storage 以适配器注入，测试用内存实现） |
| B4 | i18n：i18next + react-i18next，key 前缀 menu_capture.*，BFF msgKey 直译命中 |
| B5 | 页排序 P0 用上/下移按钮；拖拽排序留 M1.5；仅整单未开始上传前可调序 |
| B6 | 增强图维持服务端生成；客户端就绪后可切换「增强图/原图」预览 |
| B7 | **契约新增** `DELETE /v1/menus/{id}/pages/{pageId}`：仅 draft 可删；已 e2e 覆盖 |
| B8 | Mock 阶段单 PUT 视为分片=1，断点续传粒度为页级 |
| B9 | **相机连拍上限 ≤10 页**（产品更新）：客户端常量 CAMERA_CAPTURE_LIMIT=10，仅约束 source=camera；相册/PDF/整单仍按契约 30 页上限 |
| B10 | BFF 开启 CORS（Mock 阶段，供 Expo Web 预览直连）；生产网关不受此影响 |
| B11 | 客户端页级状态机：captured→presigned→uploading→uploaded→checking→ready / quality_failed / upload_failed（重试回 captured）；杀进程恢复时进行中状态回退 captured 重跑（同 index presign 替换保证幂等） |
| B12 | 演示辅助：web/无相机环境提供「模拟拍摄」按钮生成菜单样式占位图；解析场景选择器仅演示用 |

## Batch 3/4 实现约定（用户授权免确认一次性交付，2026-07-17）

- **撤销栈（M3）**：合并/拆分/非菜品/新增支持撤销，实现为客户端本地逆操作栈（restore/update 反向调用），提交后清空；仅当前会话内有效（退出页面丢栈，但数据本身已实时落库）。undo 后 confirm_status 统一置 confirmed（API 限制不可回置 need_confirm，见 A3）
- **merge 不改主行字段**：合并只吸收被并行，主行内容不动——使撤销 = 逐一 restore，无需服务端历史
- **图文联动（M3）**：bbox 相对坐标 × stretch 图像做百分比定位；行↔框双向选中，列表滚动尽力而为（scrollToIndex + failed 兜底）；缩放平移原生端靠 ScrollView，P0 web 不做
- **审核中自动刷新**：确认页在 reviewing 态每 2s 轮询，机审结果自动上屏
- **M4 未知状态兜底**：StatusChip 对未知枚举显示原文灰底
- **全链路串联 e2e（Batch 4）**：apps/merchant-app/__tests__/fullchain.integration.test.ts 起真实 BFF+algo-mock 子进程，用客户端 api/上传器代码走 创建→上传→解析→五种菜品操作→提交→live 全程

## Batch 1 实现约定（契约未覆盖处，均为 Mock 阶段行为）

- **补拍/替换页**：对同一 `page_index` 再次 presign 视为替换，旧页软删（契约无独立"删除页"接口；客户端删除页的 UX 留 Batch 2，若需要将提请契约新增）
- **页上传前置校验**：POST parse 要求全部非删除页 `upload_status=uploaded` 且质检 `passed=true`，否则 40002 附明细
- **Mock 质检**：由上传时的 md5 派生确定性数值；md5 以 `bad` 开头强制质检不通过（供测试/演示）
- **Mock 场景通道**：客户端/测试对 POST parse 附 header `x-mock-scenario`（normal/low_conf/fail/timeout）与 `x-mock-fixture`（jp_print/th_bilingual/handwritten），BFF 透传给 algo-mock；缺省 normal + 按 menu_id 散列选 fixture
- **机审打桩**：提交后延迟 `REVIEW_DELAY_MS`(默认3000ms) 自动裁决；任一菜品名含 `REJECT` 触发驳回（驳回原因 msgKey：menu_capture.reject.forbidden_content_mock），否则通过
- **超时转后台**：解析超过 `PARSE_TIMEOUT_MS`(默认120s) 标记 background，完成后写入 StubMessage 表（站内消息通道打桩）
- **置信度分档阈值**：overall ≥ 0.85 → auto_pass，否则 need_confirm（shared 常量 CONFIDENCE_AUTO_PASS_THRESHOLD）
- **鉴权**：Mock 阶段以 header `x-shop-id` 代替 token；跨店访问返回 40301
