# 商家端「菜单智能录入」实施任务书（For Claude Code）

**本文档用途**：将《境外商家端菜单智能录入与多源校验方案》中第四章（商家端功能设计）的 P0 范围，转化为可直接派发给 Claude Code 执行的工程任务。
**使用方式**：将本文件放入代码仓库根目录（如 docs/menu-capture-brief.md），按第八章的分批顺序逐批派发任务；首次启动使用第十一章的开场提示词。

## 一、背景速览（30秒）

境外餐饮商户菜单多为纸质、多语言（当地语/英/中混排）、含手写体。本项目让商户在商家端 App 内**拍照上传菜单 → 云端解析为结构化菜品 → 商户确认存疑项 → 提交审核生效**。解析算法（OCR/LLM）由算法团队以服务接口提供，**本任务书范围内一律使用 Mock 服务**；Claude Code 负责客户端与业务后端（BFF）层。

## 二、范围声明

**In Scope（本任务书）**

- 商家端客户端：菜单管理列表、拍摄/相册导入、图片质检与增强（降级方案见 M1）、上传与任务管理、解析结果确认与编辑页、提交与状态页。
- 业务后端（BFF）：菜单/菜品数据模型与存储、上传接口、解析任务编排（调用 Mock 算法服务）、提交审核状态机。
- Mock 算法服务：按第七章契约返回可配置的假数据。

**Out of Scope**

- 真实 OCR/LLM 解析（算法团队）、审核系统对接（复用平台现有能力，本期打桩）、C端展示、多源校验、门店翻译联动、套餐组品。

## 三、技术栈假设（⚠️ 派发前由研发确认/替换）

| 项 | 假设默认值 | 说明 |
|---|---|---|
| 客户端 | React Native（TypeScript） | 若实际为原生/Flutter，仅需替换本行，任务拆解不变 |
| 后端 BFF | Node.js（NestJS，TypeScript） | 或按团队现状替换为 Java/Spring |
| 存储 | PostgreSQL + 对象存储（图片） | Mock 阶段可用 SQLite + 本地目录 |
| 接口风格 | REST + JSON，蛇形字段 | 契约见第五章 |
| 多语言 | i18n key 机制，首批 en/ja/th/zh-Hant | 所有面向商户文案不得硬编码 |
| 状态管理 | 客户端本地任务队列须持久化 | 弱网/杀进程后可恢复 |

**给 Claude Code 的约定**：遇到本表未覆盖的技术选型问题，先在方案说明中列出选项与建议，经确认后再实现；不要静默自选。

## 四、核心数据模型

以下为逻辑模型，字段命名可按团队规范调整，但**结构与枚举值不得删减**。

```jsonc
// Menu 菜单（一家门店可有多份）
{
  "menu_id": "uuid",
  "shop_id": "string",
  "scene_tag": "regular | lunch | dinner | drinks",   // 场景标签
  "status": "draft | parsing | pending_confirm | reviewing | live | rejected",
  "source_pages": ["page_id"],
  "created_at": "ts", "updated_at": "ts", "live_at": "ts|null",
  "reject_reason": "string|null"
}

// MenuPage 菜单页（原始图片）
{
  "page_id": "uuid",
  "menu_id": "uuid",
  "page_index": 1,
  "raw_image_url": "string",
  "enhanced_image_url": "string|null",
  "quality": { "blur": 0.1, "brightness": 0.8, "skew_deg": 2.3, "passed": true },
  "upload_status": "pending | uploading | uploaded | failed"
}

// DishItem 菜品条目
{
  "dish_id": "uuid",
  "menu_id": "uuid",
  "page_id": "uuid",
  "bbox": { "x": 0.12, "y": 0.30, "w": 0.55, "h": 0.04 },   // 相对坐标 0~1
  "name_original": "トムヤムクン",
  "lang": "ja",                                     // ISO 639-1
  "name_zh": "冬阴功汤",
  "name_en": "Tom Yum Goong",
  "translation_source": "entity_db | mt | merchant_edit",
  "description": "string|null",
  "category": "string|null",                        // 菜单原生分组名
  "category_std": "soup",                           // 平台标准类目枚举
  "prices": [ { "amount": 500, "currency": "JPY", "spec": "regular", "price_type": "fixed | market | ask" } ],
  "tags": ["spicy_2", "vegetarian"],
  "confidence": { "overall": 0.92, "name": 0.95, "price": 0.88 },
  "confirm_status": "auto_pass | need_confirm | confirmed | merchant_added | marked_not_dish",
  "is_signature": false
}
```

**状态机（Menu.status）**：draft →(全部页上传完成+发起解析) parsing →(解析完成) pending_confirm →(商户提交) reviewing →(机审通过) live / (驳回) rejected → 可重新编辑回 pending_confirm。任何状态可整单删除（软删）。

## 五、API 契约（BFF ↔ 客户端）

统一响应包裹：`{ "code": 0, "msg": "ok", "data": {...} }`；鉴权沿用商家端现有 token 机制（Mock 阶段以 header x-shop-id 代替）。

| # | 方法 & 路径 | 用途 | 关键参数/返回 |
|---|---|---|---|
| 1 | POST /v1/menus | 创建菜单草稿 | in: shop_id, scene_tag → out: menu_id |
| 2 | POST /v1/menus/{id}/pages/presign | 获取分片上传凭证 | in: page_index, file_size, md5 → out: upload_url(s), page_id |
| 3 | POST /v1/menus/{id}/pages/{pageId}/complete | 单页上传完成回执 | out: quality 质检结果, enhanced_image_url |
| 4 | POST /v1/menus/{id}/parse | 发起解析（全部页就绪后） | out: task_id |
| 5 | GET /v1/menus/{id}/parse-result?task_id= | 轮询解析结果 | out: status(running/done/failed), progress, dishes[]（done时） |
| 6 | PATCH /v1/menus/{id}/dishes/{dishId} | 编辑单菜品（含确认/合并/拆分/标记非菜品） | in: 变更字段 + op(update/merge/split/not_dish) |
| 7 | POST /v1/menus/{id}/dishes | 手动新增菜品 | |
| 8 | POST /v1/menus/{id}/submit | 提交审核 | 校验：无 need_confirm 遗留或商户显式跳过 |
| 9 | GET /v1/menus?shop_id= | 菜单列表与状态 | |
| 10 | DELETE /v1/menus/{id} | 删除（软删） | |

**BFF ↔ 算法 Mock 服务契约**：POST /algo/v1/parse `{ menu_id, pages:[{page_id, image_url}] }` → 异步回调或轮询返回 dishes[]（结构同 DishItem 的算法子集：bbox/name_original/lang/prices/category/confidence）。Mock 需支持通过配置返回：正常结果 / 部分低置信 / 解析失败 / 超时，四种场景。

## 六、模块拆解与验收标准

### M1 拍摄与导入

- 功能：相机连拍（上限30页）、相册多选导入、PDF导入（逐页转图）、缩略图预览/删除/排序/补拍。
- 实时质检降级方案：P0 允许"拍后质检"（图片就绪后调质检接口/本地简单检测模糊与亮度），端上实时取景检测作为 M1.5 增强项。
- 自动增强：接入图像库做边缘裁切+透视矫正+增亮，提供"还原原图"开关。
- 验收（节选）：
  - 弱网断网时已拍图片不丢失，恢复后可继续；
  - 质检不通过的页有明确原因文案与"重拍"入口；
  - 30页上限有拦截提示；PDF 超过30页截断并提示。

### M2 上传与解析任务管理

- 分片上传、失败重试（指数退避，上限3次）、断点续传；整单进度聚合展示。
- 解析任务：发起→轮询（间隔3s，P0不做推送）→超时（>120s 转后台，列表页展示"解析中"，完成后站内消息提醒——消息通道打桩）。
- 验收：
  - 杀进程重启后，上传队列与解析中状态从本地持久化恢复；
  - Mock 返回"解析失败"时，展示失败原因并支持整单重试。

### M3 确认与编辑页（本项目体验核心，投入最多打磨）

- 布局：上图下表；点击菜品行 ↔ 图片 bbox 高亮双向联动；图片支持缩放平移。
- 置信度分层：need_confirm 条目置顶分组"请确认这 N 项"，其余默认折叠为"已自动通过 M 项"（可展开）。
- 编辑能力：改名/改译名/改价（金额+货币+规格）/改分类；**合并**（多选两行合成一条）；**拆分**（一行拆两条，弹出双表单）；**标记非菜品**（从列表移除但保留可撤销）；手动新增（可选关联 bbox 框选，P0 允许无 bbox）。
- 翻译：机翻译名带"自动翻译"角标；merchant_edit 后角标消失。
- 提交拦截：存在 need_confirm 未处理时弹确认框（"仍有N项未确认，跳过将按识别结果生效"），允许跳过。
- 验收（节选）：
  - 20条菜品列表滚动与 bbox 联动无明显卡顿（低端机 60fps 目标，最低不低于30）；
  - 合并/拆分/标记非菜品均可撤销（本地操作栈，提交前有效）；
  - 所有编辑实时保存草稿，退出再进不丢失。

### M4 菜单管理与状态

- 菜单列表：多菜单卡片（场景标签、状态、生效时间、页数、菜品数）；状态流转文案与驳回原因展示；重新编辑入口。
- 空态：从未上传时展示价值引导+示例（好/坏样例图）。
- 验收：状态机所有节点均有对应 UI 态，无"未知状态"兜底缺失。

### M5 BFF 与 Mock 算法服务

- 实现第五章全部接口 + 状态机校验（非法流转返回明确错误码）；
- Mock 服务四场景可配置；提供 seed 脚本生成 3 份样例菜单数据（日文印刷体/泰文双语/手写体，含低置信与价格错位案例）；
- 验收：接口层 e2e 测试覆盖状态机全部合法/非法流转。

### M6（P1，本批不实现，架构预留）

- 增量更新 diff、实时取景质检、招牌菜标记、"网友拍到的菜"建议流。要求：数据模型与状态机不为 P1 制造障碍即可。

## 七、Mock 数据要求

seed 数据须覆盖以下解析典型问题（用于确认页交互验证）：菜名被拆成两行、价格与菜名错位、非菜品文案混入（店名/口号）、多规格价格（S/M/L）、"时价"、双币标价、日文+中文注释混排、手写体低置信整块。每份样例 15–25 道菜。

## 八、分批执行计划（派发给 Claude Code 的顺序）

| 批次 | 内容 | 前置 |
|---|---|---|
| Batch 1 | 数据模型 + BFF 接口骨架 + Mock 算法服务 + seed 数据 | 技术栈确认 |
| Batch 2 | M1 拍摄导入 + M2 上传解析任务链路（对接 Batch 1） | Batch 1 |
| Batch 3 | M3 确认与编辑页 | Batch 1（可与2并行） |
| Batch 4 | M4 列表状态 + 全链路串联 + e2e 测试 + i18n 清理 | 2、3 |

每批派发模板：

> 请阅读 docs/menu-capture-brief.md 的第 \<N\> 章相关模块。
>
> 本批任务：\<Batch X 内容\>。
>
> 要求：
> 1. 先输出实现方案（文件结构、关键组件、与既有代码的集成点），待我确认后再写代码；
> 2. 遵守 CLAUDE.md 中的规范；契约以任务书第四、五章为准，发现矛盾先提出而不是自行裁决；
> 3. 完成后运行 lint 与测试，给出自测 checklist 勾选结果，对照任务书验收标准逐条说明。

## 九、CLAUDE.md 模板（放仓库根目录）

见仓库根 CLAUDE.md（已按确认后的技术选型填写占位符）。

## 十、质量门禁（每批合并前）

- lint / typecheck / 单测全绿；
- 对照第六章对应模块验收标准逐条自查并附说明；
- 状态机非法流转有测试用例；
- 无硬编码文案；无 console 遗留；
- 关键页面附运行截图或录屏（可用模拟器）。

## 十一、开场提示词（Kickoff Prompt，首次派发时使用）

你将负责实现大众点评境外商家端"菜单智能录入"功能。需求与工程契约见 docs/menu-capture-brief.md，全局规范见 CLAUDE.md，请先完整阅读这两个文件。

第一步不写业务代码：请输出——

1. 对任务书的理解复述（≤300字）与你发现的歧义/矛盾清单；
2. 第三章技术栈假设中需要我确认的项；
3. Batch 1（数据模型+BFF骨架+Mock算法服务+seed数据）的实现方案：目录结构、模块划分、接口实现顺序、测试策略。

我确认方案后，你再开始编码。之后按任务书第八章的批次推进，每批完成需通过第十章质量门禁。

*本任务书由产品方案 V1.0 派生；方案更新时须同步修订本文件并在变更记录中注明。*

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-07-16 | 首版，覆盖 P0 商家端范围 |
