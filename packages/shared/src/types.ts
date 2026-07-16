import type {
  AlgoScenario,
  ConfirmStatus,
  MenuStatus,
  ParseTaskStatus,
  PriceType,
  SceneTag,
  TranslationSource,
  UploadStatus,
} from './enums';

export interface Bbox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Quality {
  blur: number;
  brightness: number;
  skew_deg: number;
  passed: boolean;
}

export interface Price {
  amount: number | null; // market/ask 时为 null
  currency: string; // ISO 4217
  spec: string;
  price_type: PriceType;
}

export interface Confidence {
  overall: number;
  name: number;
  price: number;
}

export interface MenuDto {
  menu_id: string;
  shop_id: string;
  scene_tag: SceneTag;
  status: MenuStatus;
  created_at: string;
  updated_at: string;
  live_at: string | null;
  reject_reason: string | null;
  last_parse_error: string | null;
}

export interface MenuListItemDto extends MenuDto {
  page_count: number;
  dish_count: number;
}

export interface MenuPageDto {
  page_id: string;
  menu_id: string;
  page_index: number;
  raw_image_url: string | null;
  enhanced_image_url: string | null;
  quality: Quality | null;
  upload_status: UploadStatus;
}

export interface DishItemDto {
  dish_id: string;
  menu_id: string;
  page_id: string | null; // A4：merchant_added 可空
  bbox: Bbox | null;
  name_original: string;
  lang: string | null;
  name_zh: string | null;
  name_en: string | null;
  translation_source: TranslationSource | null;
  description: string | null;
  category: string | null;
  category_std: string | null;
  prices: Price[];
  tags: string[];
  confidence: Confidence | null;
  confirm_status: ConfirmStatus;
  is_signature: boolean;
  sort_index: number;
  is_deleted: boolean; // 软删/标记非菜品后仍随详情返回，供客户端撤销栈使用
  merged_into: string | null;
}

export interface ParseTaskDto {
  task_id: string;
  menu_id: string;
  status: ParseTaskStatus;
  progress: number;
  background: boolean;
  error: string | null;
}

export interface MenuDetailDto extends MenuDto {
  pages: MenuPageDto[];
  dishes: DishItemDto[];
  latest_task: ParseTaskDto | null;
}

// ---- BFF ↔ 算法服务契约 ----

export interface AlgoParsePage {
  page_id: string;
  image_url: string;
}

export interface AlgoParseRequest {
  menu_id: string;
  pages: AlgoParsePage[];
}

// DishItem 的算法子集 + A5 确认的译名字段
export interface AlgoDish {
  bbox: Bbox;
  name_original: string;
  lang: string;
  name_zh: string | null;
  name_en: string | null;
  translation_source: Exclude<TranslationSource, 'merchant_edit'>;
  description?: string | null;
  category?: string | null;
  category_std?: string | null;
  prices: Price[];
  tags?: string[];
  confidence: Confidence;
  page_index?: number; // fixture 提示：落在第几页（1-based）
  mock_case?: string; // fixture 自描述用，algo-mock 返回前剥离
}

export interface AlgoDishOut extends Omit<AlgoDish, 'page_index' | 'mock_case'> {
  page_id: string;
}

export interface AlgoTaskResult {
  task_id: string;
  status: ParseTaskStatus;
  progress: number;
  dishes?: AlgoDishOut[];
  error?: string;
  scenario: AlgoScenario;
}

// 统一响应包裹
export interface ApiEnvelope<T> {
  code: number;
  msg: string;
  data: T | null;
}
