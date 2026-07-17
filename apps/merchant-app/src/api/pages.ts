import type { MenuPageDto } from '@menu-capture/shared';
import { api } from './client';

export const presignPage = (menuId: string, pageIndex: number, fileSize: number, md5: string) =>
  api<{ page_id: string; upload_urls: string[] }>(`/v1/menus/${menuId}/pages/presign`, {
    method: 'POST',
    body: { page_index: pageIndex, file_size: fileSize, md5 },
  });

export const completePage = (menuId: string, pageId: string) =>
  api<MenuPageDto>(`/v1/menus/${menuId}/pages/${pageId}/complete`, { method: 'POST', body: {} });

// B7 契约新增
export const deletePage = (menuId: string, pageId: string) =>
  api<{ page_id: string; deleted: boolean }>(`/v1/menus/${menuId}/pages/${pageId}`, {
    method: 'DELETE',
  });
