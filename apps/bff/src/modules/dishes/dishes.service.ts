import { Injectable } from '@nestjs/common';
import type { DishItem } from '@prisma/client';
import { CATEGORY_STD, DISH_OPS, DISH_TAGS, DishOp, ERRORS } from '@menu-capture/shared';
import { AppException } from '../../common/app.exception';
import { ensureEditable } from '../../common/menu-access';
import {
  optionalBool,
  optionalEnum,
  optionalString,
  requireString,
  validateBbox,
  validatePrices,
  validateTags,
} from '../../common/validators';
import { dishToDto } from '../../mappers';
import { PrismaService } from '../../prisma/prisma.service';

type DishBody = Record<string, unknown>;

// 编辑白名单字段（列名与 schema 对齐，可同时用于 update 与 create）
interface DishFieldData {
  name_original?: string;
  name_zh?: string | null;
  name_en?: string | null;
  description?: string | null;
  category?: string | null;
  lang?: string | null;
  category_std?: string | null;
  prices_json?: string;
  tags_json?: string;
  bbox_json?: string | null;
  is_signature?: boolean;
  translation_source?: string;
  confirm_status?: string;
}

@Injectable()
export class DishesService {
  constructor(private readonly prisma: PrismaService) {}

  async patch(shopId: string, menuId: string, dishId: string, body: DishBody) {
    await ensureEditable(this.prisma, shopId, menuId);
    const op = (body.op ?? 'update') as DishOp;
    if (!DISH_OPS.includes(op)) {
      throw new AppException(ERRORS.INVALID_OP, { op: body.op });
    }
    const dish = await this.getDish(menuId, dishId);

    switch (op) {
      case 'update':
        return this.update(dish, body);
      case 'merge':
        return this.merge(dish, body);
      case 'split':
        return this.split(dish, body);
      case 'not_dish':
        return this.markNotDish(dish);
      case 'restore':
        return this.restore(dish);
    }
  }

  async add(shopId: string, menuId: string, body: DishBody) {
    await ensureEditable(this.prisma, shopId, menuId);
    const data = this.buildUpdateData(body, 'add');
    if (data.name_original == null) {
      throw new AppException(ERRORS.VALIDATION_FAILED, { field: 'name_original', reason: 'required' });
    }
    // A4：手动新增允许无 page_id / bbox
    if (body.page_id != null) {
      const page = await this.prisma.menuPage.findFirst({
        where: { page_id: body.page_id as string, menu_id: menuId, deleted_at: null },
      });
      if (!page) throw new AppException(ERRORS.PAGE_NOT_FOUND);
    }
    const max = await this.prisma.dishItem.aggregate({
      where: { menu_id: menuId },
      _max: { sort_index: true },
    });
    const created = await this.prisma.dishItem.create({
      data: {
        ...data,
        name_original: data.name_original as string,
        menu_id: menuId,
        page_id: (body.page_id as string | undefined) ?? null,
        confirm_status: 'merchant_added',
        sort_index: (max._max.sort_index ?? -1) + 1,
      },
    });
    return dishToDto(created);
  }

  private async getDish(menuId: string, dishId: string): Promise<DishItem> {
    const dish = await this.prisma.dishItem.findFirst({
      where: { dish_id: dishId, menu_id: menuId },
    });
    if (!dish) throw new AppException(ERRORS.DISH_NOT_FOUND);
    return dish;
  }

  private requireAlive(dish: DishItem): void {
    if (dish.deleted_at != null) {
      throw new AppException(ERRORS.INVALID_OP, { reason: 'dish_deleted', dish_id: dish.dish_id });
    }
  }

  // 编辑字段白名单 + 枚举校验；译名被改动时 translation_source → merchant_edit
  private buildUpdateData(body: DishBody, mode: 'update' | 'add'): DishFieldData {
    const data: DishFieldData = {};
    if (body.name_original !== undefined) {
      data.name_original = requireString(body.name_original, 'name_original');
    }
    for (const f of ['name_zh', 'name_en', 'description', 'category', 'lang'] as const) {
      if (body[f] !== undefined) data[f] = optionalString(body[f], f);
    }
    if (body.category_std !== undefined) {
      data.category_std = optionalEnum(body.category_std, CATEGORY_STD, 'category_std');
    }
    if (body.prices !== undefined) {
      data.prices_json = JSON.stringify(validatePrices(body.prices));
    }
    if (body.tags !== undefined) {
      data.tags_json = JSON.stringify(validateTags(body.tags, DISH_TAGS) ?? []);
    }
    if (body.bbox !== undefined) {
      const bbox = validateBbox(body.bbox);
      data.bbox_json = bbox ? JSON.stringify(bbox) : null;
    }
    if (body.is_signature !== undefined) {
      data.is_signature = optionalBool(body.is_signature, 'is_signature') ?? false;
    }
    if (body.name_zh !== undefined || body.name_en !== undefined) {
      data.translation_source = 'merchant_edit';
    }
    if (mode === 'update' && body.confirm_status !== undefined) {
      // 商户只能把条目置为 confirmed；其余状态由系统流转
      if (body.confirm_status !== 'confirmed') {
        throw new AppException(ERRORS.VALIDATION_FAILED, {
          field: 'confirm_status',
          reason: 'only_confirmed_allowed',
        });
      }
      data.confirm_status = 'confirmed';
    }
    return data;
  }

  private async update(dish: DishItem, body: DishBody) {
    this.requireAlive(dish);
    const data = this.buildUpdateData(body, 'update');
    const updated = await this.prisma.dishItem.update({
      where: { dish_id: dish.dish_id },
      data,
    });
    return dishToDto(updated);
  }

  // A3：merge 主行吸收，被并行软删并记 merged_into；主行置 confirmed
  private async merge(dish: DishItem, body: DishBody) {
    this.requireAlive(dish);
    const mergeWith = body.merge_with;
    if (!Array.isArray(mergeWith) || mergeWith.length === 0) {
      throw new AppException(ERRORS.VALIDATION_FAILED, { field: 'merge_with', reason: 'non_empty_array_required' });
    }
    const ids = mergeWith.map((v, i) => requireString(v, `merge_with[${i}]`));
    if (ids.includes(dish.dish_id)) {
      throw new AppException(ERRORS.VALIDATION_FAILED, { field: 'merge_with', reason: 'cannot_merge_self' });
    }
    const others = await this.prisma.dishItem.findMany({
      where: { dish_id: { in: ids }, menu_id: dish.menu_id, deleted_at: null },
    });
    if (others.length !== ids.length) {
      throw new AppException(ERRORS.DISH_NOT_FOUND, { field: 'merge_with' });
    }
    const data = this.buildUpdateData(body, 'update');
    const [updated] = await this.prisma.$transaction([
      this.prisma.dishItem.update({
        where: { dish_id: dish.dish_id },
        data: { ...data, confirm_status: 'confirmed' },
      }),
      this.prisma.dishItem.updateMany({
        where: { dish_id: { in: ids } },
        data: { deleted_at: new Date(), merged_into: dish.dish_id },
      }),
    ]);
    return { dish: dishToDto(updated), merged: ids };
  }

  // A3：split 原行更新为第一份，新建第二份并返回两条
  private async split(dish: DishItem, body: DishBody) {
    this.requireAlive(dish);
    const splitInto = body.split_into;
    if (!Array.isArray(splitInto) || splitInto.length !== 2) {
      throw new AppException(ERRORS.VALIDATION_FAILED, { field: 'split_into', reason: 'exactly_two_required' });
    }
    const [firstData, secondData] = (splitInto as DishBody[]).map((part) =>
      this.buildUpdateData(part, 'add'),
    );
    if (firstData.name_original == null || secondData.name_original == null) {
      throw new AppException(ERRORS.VALIDATION_FAILED, {
        field: 'split_into[].name_original',
        reason: 'required',
      });
    }
    const [updated, created] = await this.prisma.$transaction([
      this.prisma.dishItem.update({
        where: { dish_id: dish.dish_id },
        data: { ...firstData, confirm_status: 'confirmed' },
      }),
      this.prisma.dishItem.create({
        data: {
          lang: dish.lang,
          category: dish.category,
          ...secondData,
          name_original: secondData.name_original as string,
          menu_id: dish.menu_id,
          page_id: dish.page_id,
          confirm_status: 'confirmed',
          sort_index: dish.sort_index + 1,
        },
      }),
    ]);
    return { dishes: [dishToDto(updated), dishToDto(created)] };
  }

  // 标记非菜品：软删但可撤销（M3）
  private async markNotDish(dish: DishItem) {
    this.requireAlive(dish);
    const updated = await this.prisma.dishItem.update({
      where: { dish_id: dish.dish_id },
      data: { confirm_status: 'marked_not_dish', deleted_at: new Date() },
    });
    return dishToDto(updated);
  }

  // A3：restore 撤销 not_dish / merge 的软删
  private async restore(dish: DishItem) {
    if (dish.deleted_at == null) {
      throw new AppException(ERRORS.INVALID_OP, { reason: 'dish_not_deleted' });
    }
    const updated = await this.prisma.dishItem.update({
      where: { dish_id: dish.dish_id },
      data: { deleted_at: null, merged_into: null, confirm_status: 'confirmed' },
    });
    return dishToDto(updated);
  }
}
