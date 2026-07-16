import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ERRORS } from '@menu-capture/shared';
import { AppException } from './app.exception';
import { IS_PUBLIC_KEY } from './public.decorator';

// Mock 阶段鉴权：以 header x-shop-id 代替商家端 token（契约第五章）
@Injectable()
export class ShopIdGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<Request & { shopId?: string }>();
    const shopId = req.headers['x-shop-id'];
    if (typeof shopId !== 'string' || shopId.length === 0) {
      throw new AppException(ERRORS.MISSING_SHOP_ID);
    }
    req.shopId = shopId;
    return true;
  }
}
