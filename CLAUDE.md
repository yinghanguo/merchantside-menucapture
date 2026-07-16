# 项目：境外商家端 - 菜单智能录入

## 技术栈

- 客户端：React Native + TypeScript（Batch 2 起）
- 后端 BFF：Node.js（NestJS，TypeScript）
- 存储：PostgreSQL + 对象存储（Mock 阶段：SQLite + 本地目录，Prisma ORM）
- 接口风格：REST + JSON，蛇形字段命名
- Monorepo：npm workspaces（`packages/shared` + `apps/bff` + `apps/algo-mock`）

## 需求与契约

- 需求、数据模型、API 契约的唯一来源：docs/menu-capture-brief.md
- 经产品确认的契约补充与歧义裁决记录：docs/decision-log.md（A1–A11）
- 发现代码与契约矛盾时，以契约文件为准，并先报告而不是自行裁决
- 禁止自行更改 API 契约、数据模型结构与枚举值

## 代码规范

- Lint 配置：仓库根 eslint.config.mjs（typescript-eslint recommended + prettier 格式化，.prettierrc）
- 组件命名：PascalCase 组件 / camelCase hooks 与函数 / API 字段蛇形（在 api 层转换）
- 网络请求统一走 src/api/ 封装，禁止在组件内直接调用 fetch/axios（客户端，Batch 2 起）
- 公共组件库：N/A（独立 demo 仓库，无存量组件库）
- 共享类型、枚举、错误码、状态机的唯一代码化载体：packages/shared，BFF/算法Mock/客户端一律从此引用

## 文案与多语言

- 所有用户可见文案必须走 i18n key，禁止硬编码
- key 命名规则：menu_capture.<page>.<element>
- BFF 不产用户可见文案：错误响应返回错误码 + msg 字段携带 i18n key，由客户端渲染
- 首批语言：en / ja / th / zh-Hant

## 测试

- 业务逻辑单元测试：jest（ts-jest）
- 状态机流转与接口 e2e 必须覆盖（含非法流转用例）；e2e 在 apps/bff/test/
- 提交前 lint + typecheck + test 必须全部通过（根目录 `npm run lint / typecheck / test`）

## 禁止事项

- 不引入未经讨论的重型依赖
- 不修改 docs/ 下的需求文档
- 遇到任务书未覆盖的技术选型问题：先列出选项与建议，经确认后再实现，不要静默自选
