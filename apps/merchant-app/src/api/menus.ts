import type { MenuDetailDto, MenuListItemDto, SceneTag } from '@menu-capture/shared';
import { api } from './client';

export const createMenu = (scene_tag: SceneTag) =>
  api<{ menu_id: string }>('/v1/menus', { method: 'POST', body: { scene_tag } });

export const listMenus = () => api<{ menus: MenuListItemDto[]; total: number }>('/v1/menus');

export const getMenu = (menuId: string) => api<MenuDetailDto>(`/v1/menus/${menuId}`);

export const submitMenu = (menuId: string, skipUnconfirmed = false) =>
  api<{ menu_id: string; status: string }>(`/v1/menus/${menuId}/submit`, {
    method: 'POST',
    body: { skip_unconfirmed: skipUnconfirmed },
  });
