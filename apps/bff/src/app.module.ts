import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { ResponseInterceptor } from './common/response.interceptor';
import { ShopIdGuard } from './common/shop-id.guard';
import { DishesModule } from './modules/dishes/dishes.module';
import { MenusModule } from './modules/menus/menus.module';
import { PagesModule } from './modules/pages/pages.module';
import { ParseModule } from './modules/parse/parse.module';
import { ReviewModule } from './modules/review/review.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [PrismaModule, ReviewModule, MenusModule, PagesModule, DishesModule, ParseModule],
  providers: [
    { provide: APP_GUARD, useClass: ShopIdGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
