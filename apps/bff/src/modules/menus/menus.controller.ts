import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ShopId } from '../../common/shop-id.decorator';
import { MenusService } from './menus.service';

@Controller('v1/menus')
export class MenusController {
  constructor(private readonly menus: MenusService) {}

  @Post()
  create(@ShopId() shopId: string, @Body() body: { scene_tag?: unknown }) {
    return this.menus.create(shopId, body);
  }

  @Get()
  list(@ShopId() shopId: string, @Query('shop_id') queryShopId?: string) {
    return this.menus.list(shopId, queryShopId);
  }

  @Get(':menuId')
  detail(@ShopId() shopId: string, @Param('menuId') menuId: string) {
    return this.menus.detail(shopId, menuId);
  }

  @Post(':menuId/submit')
  submit(
    @ShopId() shopId: string,
    @Param('menuId') menuId: string,
    @Body() body: { skip_unconfirmed?: unknown },
  ) {
    return this.menus.submit(shopId, menuId, body);
  }

  @Delete(':menuId')
  remove(@ShopId() shopId: string, @Param('menuId') menuId: string) {
    return this.menus.remove(shopId, menuId);
  }
}
