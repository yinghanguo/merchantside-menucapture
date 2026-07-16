import type { DishItem, Menu, MenuPage, ParseTask } from '@prisma/client';
import type {
  Bbox,
  Confidence,
  ConfirmStatus,
  DishItemDto,
  MenuDto,
  MenuPageDto,
  MenuStatus,
  ParseTaskDto,
  ParseTaskStatus,
  Price,
  Quality,
  SceneTag,
  TranslationSource,
  UploadStatus,
} from '@menu-capture/shared';

const parseJson = <T>(s: string | null): T | null => (s == null ? null : (JSON.parse(s) as T));

const iso = (d: Date | null): string | null => (d == null ? null : d.toISOString());

export function menuToDto(m: Menu): MenuDto {
  return {
    menu_id: m.menu_id,
    shop_id: m.shop_id,
    scene_tag: m.scene_tag as SceneTag,
    status: m.status as MenuStatus,
    created_at: m.created_at.toISOString(),
    updated_at: m.updated_at.toISOString(),
    live_at: iso(m.live_at),
    reject_reason: m.reject_reason,
    last_parse_error: m.last_parse_error,
  };
}

export function pageToDto(p: MenuPage): MenuPageDto {
  return {
    page_id: p.page_id,
    menu_id: p.menu_id,
    page_index: p.page_index,
    raw_image_url: p.raw_image_url,
    enhanced_image_url: p.enhanced_image_url,
    quality: parseJson<Quality>(p.quality_json),
    upload_status: p.upload_status as UploadStatus,
  };
}

export function dishToDto(d: DishItem): DishItemDto {
  return {
    dish_id: d.dish_id,
    menu_id: d.menu_id,
    page_id: d.page_id,
    bbox: parseJson<Bbox>(d.bbox_json),
    name_original: d.name_original,
    lang: d.lang,
    name_zh: d.name_zh,
    name_en: d.name_en,
    translation_source: d.translation_source as TranslationSource | null,
    description: d.description,
    category: d.category,
    category_std: d.category_std,
    prices: parseJson<Price[]>(d.prices_json) ?? [],
    tags: parseJson<string[]>(d.tags_json) ?? [],
    confidence: parseJson<Confidence>(d.confidence_json),
    confirm_status: d.confirm_status as ConfirmStatus,
    is_signature: d.is_signature,
    sort_index: d.sort_index,
    is_deleted: d.deleted_at != null,
    merged_into: d.merged_into,
  };
}

export function taskToDto(t: ParseTask): ParseTaskDto {
  return {
    task_id: t.task_id,
    menu_id: t.menu_id,
    status: t.status as ParseTaskStatus,
    progress: t.progress,
    background: t.background,
    error: t.error,
  };
}
