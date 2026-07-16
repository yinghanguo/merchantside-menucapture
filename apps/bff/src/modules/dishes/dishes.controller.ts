import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import { ShopId } from '../../common/shop-id.decorator';
import { DishesService } from './dishes.service';

@Controller('v1/menus/:menuId/dishes')
export class DishesController {
  constructor(private readonly dishes: DishesService) {}

  @Patch(':dishId')
  patch(
    @ShopId() shopId: string,
    @Param('menuId') menuId: string,
    @Param('dishId') dishId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.dishes.patch(shopId, menuId, dishId, body);
  }

  @Post()
  add(
    @ShopId() shopId: string,
    @Param('menuId') menuId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.dishes.add(shopId, menuId, body);
  }
}
