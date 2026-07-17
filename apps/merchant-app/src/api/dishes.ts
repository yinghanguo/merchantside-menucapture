import type { DishItemDto } from '@menu-capture/shared';
import { api } from './client';

export interface MergeResult {
  dish: DishItemDto;
  merged: string[];
}

export interface SplitResult {
  dishes: [DishItemDto, DishItemDto];
}

export const patchDish = <T = DishItemDto>(
  menuId: string,
  dishId: string,
  body: Record<string, unknown>,
) => api<T>(`/v1/menus/${menuId}/dishes/${dishId}`, { method: 'PATCH', body });

export const addDish = (menuId: string, body: Record<string, unknown>) =>
  api<DishItemDto>(`/v1/menus/${menuId}/dishes`, { method: 'POST', body });
