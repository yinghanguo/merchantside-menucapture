import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { ShopId } from '../../common/shop-id.decorator';
import { ParseService } from './parse.service';

@Controller('v1/menus/:menuId')
export class ParseController {
  constructor(private readonly parse: ParseService) {}

  @Post('parse')
  start(
    @ShopId() shopId: string,
    @Param('menuId') menuId: string,
    @Body() _body: unknown,
    @Headers('x-mock-scenario') scenario?: string,
    @Headers('x-mock-fixture') fixture?: string,
  ) {
    return this.parse.start(shopId, menuId, { scenario, fixture });
  }

  @Get('parse-result')
  result(
    @ShopId() shopId: string,
    @Param('menuId') menuId: string,
    @Query('task_id') taskId?: string,
  ) {
    return this.parse.result(shopId, menuId, taskId);
  }
}
