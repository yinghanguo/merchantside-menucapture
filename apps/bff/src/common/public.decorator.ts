import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'is_public';
// 标记跳过 x-shop-id 鉴权的端点（模拟 OSS 的上传/取图 URL，凭 token 校验）
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
