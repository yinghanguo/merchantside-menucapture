import type { Menu } from '@prisma/client';
import { ERRORS, MenuEvent, MenuStatus, transition } from '@menu-capture/shared';
import type { PrismaService } from '../prisma/prisma.service';
import { AppException } from './app.exception';

export async function getOwnedMenu(
  prisma: PrismaService,
  shopId: string,
  menuId: string,
): Promise<Menu> {
  const menu = await prisma.menu.findFirst({ where: { menu_id: menuId, deleted_at: null } });
  if (!menu) throw new AppException(ERRORS.MENU_NOT_FOUND);
  if (menu.shop_id !== shopId) throw new AppException(ERRORS.FORBIDDEN);
  return menu;
}

// 状态机唯一执行入口：非法流转统一抛 40001，合法且状态变化时落库
export async function applyEvent(
  prisma: PrismaService,
  menu: Menu,
  event: MenuEvent,
  extra: Partial<{ live_at: Date; reject_reason: string | null; last_parse_error: string | null }> = {},
): Promise<Menu> {
  const r = transition(menu.status as MenuStatus, event);
  if (!r.ok) {
    throw new AppException(ERRORS.INVALID_TRANSITION, { from: menu.status, event });
  }
  if (r.next === menu.status && Object.keys(extra).length === 0) return menu;
  return prisma.menu.update({
    where: { menu_id: menu.menu_id },
    data: { status: r.next, ...extra },
  });
}

// 菜品编辑的状态闸门：仅 pending_confirm / rejected（编辑即回 pending_confirm）/ draft 可动
export async function ensureEditable(
  prisma: PrismaService,
  shopId: string,
  menuId: string,
): Promise<Menu> {
  const menu = await getOwnedMenu(prisma, shopId, menuId);
  const r = transition(menu.status as MenuStatus, 'edit');
  if (!r.ok) {
    throw new AppException(ERRORS.EDIT_NOT_ALLOWED, { status: menu.status });
  }
  if (r.next !== menu.status) {
    return prisma.menu.update({ where: { menu_id: menu.menu_id }, data: { status: r.next } });
  }
  return menu;
}
