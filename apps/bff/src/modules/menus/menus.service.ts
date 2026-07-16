import { Injectable } from '@nestjs/common';
import { ERRORS, SCENE_TAGS } from '@menu-capture/shared';
import { AppException } from '../../common/app.exception';
import { applyEvent, getOwnedMenu } from '../../common/menu-access';
import { requireEnum } from '../../common/validators';
import { dishToDto, menuToDto, pageToDto, taskToDto } from '../../mappers';
import { PrismaService } from '../../prisma/prisma.service';
import { ReviewService } from '../review/review.service';

@Injectable()
export class MenusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly review: ReviewService,
  ) {}

  async create(shopId: string, body: { scene_tag?: unknown }) {
    const sceneTag = requireEnum(body.scene_tag ?? 'regular', SCENE_TAGS, 'scene_tag');
    const menu = await this.prisma.menu.create({
      data: { shop_id: shopId, scene_tag: sceneTag },
    });
    return { menu_id: menu.menu_id };
  }

  async list(shopId: string, queryShopId?: string) {
    // Mock 鉴权下 query 的 shop_id 必须与 header 一致，防越权
    if (queryShopId && queryShopId !== shopId) {
      throw new AppException(ERRORS.FORBIDDEN);
    }
    const menus = await this.prisma.menu.findMany({
      where: { shop_id: shopId, deleted_at: null },
      orderBy: { updated_at: 'desc' },
      include: {
        _count: {
          select: {
            pages: { where: { deleted_at: null } },
            dishes: { where: { deleted_at: null } },
          },
        },
      },
    });
    return {
      menus: menus.map((m) => ({
        ...menuToDto(m),
        page_count: m._count.pages,
        dish_count: m._count.dishes,
      })),
      total: menus.length,
    };
  }

  // A1（契约新增，已确认）：菜单详情，含页、当前全部菜品（软删/标记项带标志返回，供客户端撤销栈）
  async detail(shopId: string, menuId: string) {
    const menu = await getOwnedMenu(this.prisma, shopId, menuId);
    const [pages, dishes, latestTask] = await Promise.all([
      this.prisma.menuPage.findMany({
        where: { menu_id: menuId, deleted_at: null },
        orderBy: { page_index: 'asc' },
      }),
      this.prisma.dishItem.findMany({
        where: { menu_id: menuId },
        orderBy: { sort_index: 'asc' },
      }),
      this.prisma.parseTask.findFirst({
        where: { menu_id: menuId },
        orderBy: { created_at: 'desc' },
      }),
    ]);
    return {
      ...menuToDto(menu),
      pages: pages.map(pageToDto),
      dishes: dishes.map(dishToDto),
      latest_task: latestTask ? taskToDto(latestTask) : null,
    };
  }

  async submit(shopId: string, menuId: string, body: { skip_unconfirmed?: unknown }) {
    const menu = await getOwnedMenu(this.prisma, shopId, menuId);
    const remaining = await this.prisma.dishItem.count({
      where: { menu_id: menuId, confirm_status: 'need_confirm', deleted_at: null },
    });
    // A10：need_confirm 未清零时需显式 skip_unconfirmed=true
    if (remaining > 0 && body.skip_unconfirmed !== true) {
      throw new AppException(ERRORS.NEED_CONFIRM_REMAINING, { remaining });
    }
    const updated = await applyEvent(this.prisma, menu, 'submit');
    this.review.schedule(menuId);
    return { menu_id: menuId, status: updated.status };
  }

  async remove(shopId: string, menuId: string) {
    const menu = await getOwnedMenu(this.prisma, shopId, menuId);
    // 任何状态可整单软删（契约第四章）
    await this.prisma.menu.update({
      where: { menu_id: menu.menu_id },
      data: { deleted_at: new Date() },
    });
    return { menu_id: menuId, deleted: true };
  }
}
