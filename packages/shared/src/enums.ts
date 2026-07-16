export const MENU_STATUSES = [
  'draft',
  'parsing',
  'pending_confirm',
  'reviewing',
  'live',
  'rejected',
] as const;
export type MenuStatus = (typeof MENU_STATUSES)[number];

export const SCENE_TAGS = ['regular', 'lunch', 'dinner', 'drinks'] as const;
export type SceneTag = (typeof SCENE_TAGS)[number];

export const UPLOAD_STATUSES = ['pending', 'uploading', 'uploaded', 'failed'] as const;
export type UploadStatus = (typeof UPLOAD_STATUSES)[number];

export const CONFIRM_STATUSES = [
  'auto_pass',
  'need_confirm',
  'confirmed',
  'merchant_added',
  'marked_not_dish',
] as const;
export type ConfirmStatus = (typeof CONFIRM_STATUSES)[number];

export const TRANSLATION_SOURCES = ['entity_db', 'mt', 'merchant_edit'] as const;
export type TranslationSource = (typeof TRANSLATION_SOURCES)[number];

export const PRICE_TYPES = ['fixed', 'market', 'ask'] as const;
export type PriceType = (typeof PRICE_TYPES)[number];

// A6：平台标准类目枚举（产品确认版，后续增补需过契约变更）
export const CATEGORY_STD = [
  'appetizer',
  'soup',
  'salad',
  'main',
  'noodle_rice',
  'grill',
  'hotpot',
  'sushi_sashimi',
  'dessert',
  'drink',
  'alcohol',
  'set_menu',
  'side',
  'other',
] as const;
export type CategoryStd = (typeof CATEGORY_STD)[number];

// A6：菜品标签枚举
export const DISH_TAGS = [
  'spicy_0',
  'spicy_1',
  'spicy_2',
  'spicy_3',
  'vegetarian',
  'vegan',
  'halal',
  'seasonal',
  'contains_pork',
  'contains_beef',
  'raw',
] as const;
export type DishTag = (typeof DISH_TAGS)[number];

export const DISH_OPS = ['update', 'merge', 'split', 'not_dish', 'restore'] as const;
export type DishOp = (typeof DISH_OPS)[number];

export const PARSE_TASK_STATUSES = ['running', 'done', 'failed'] as const;
export type ParseTaskStatus = (typeof PARSE_TASK_STATUSES)[number];

export const ALGO_SCENARIOS = ['normal', 'low_conf', 'fail', 'timeout'] as const;
export type AlgoScenario = (typeof ALGO_SCENARIOS)[number];

export const FIXTURE_NAMES = ['jp_print', 'th_bilingual', 'handwritten'] as const;
export type FixtureName = (typeof FIXTURE_NAMES)[number];

// 置信度分档：overall 达到阈值 → auto_pass，否则 need_confirm
export const CONFIDENCE_AUTO_PASS_THRESHOLD = 0.85;

export const MAX_MENU_PAGES = 30;
