// 产品确认（2026-07-17）：相机连拍上限 10 页；整单/相册/PDF 仍受契约 MAX_MENU_PAGES=30 约束
export const CAMERA_CAPTURE_LIMIT = 10;

export const AUTO_RETRY_LIMIT = 3; // M2：失败自动重试上限
export const POLL_INTERVAL_MS = 3000; // M2：解析轮询间隔
export const PARSE_TIMEOUT_MS = 120_000; // M2：超时转后台阈值（与 BFF 对齐）

export const API_BASE = process.env.EXPO_PUBLIC_API_BASE ?? 'http://localhost:4000';

// seed 提供的演示商户（Mock 鉴权 x-shop-id）
export const DEMO_SHOPS = ['shop_demo_tokyo', 'shop_demo_bangkok', 'shop_demo_osaka'] as const;
