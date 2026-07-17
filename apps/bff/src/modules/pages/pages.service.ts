import { Injectable } from '@nestjs/common';
import { createWriteStream } from 'fs';
import type { Request } from 'express';
import { ERRORS, MAX_MENU_PAGES, Quality } from '@menu-capture/shared';
import { AppException } from '../../common/app.exception';
import { envStr } from '../../common/env';
import { getOwnedMenu } from '../../common/menu-access';
import {
  requirePositiveInt,
  requireString,
} from '../../common/validators';
import { pageToDto } from '../../mappers';
import { PrismaService } from '../../prisma/prisma.service';
import { mockQuality } from './quality.mock';
import { StorageService } from './storage.service';

export interface PresignBody {
  page_index?: unknown;
  file_size?: unknown;
  md5?: unknown;
}

const MAX_FILE_SIZE = 20 * 1024 * 1024;

@Injectable()
export class PagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async presign(shopId: string, menuId: string, body: PresignBody) {
    const menu = await getOwnedMenu(this.prisma, shopId, menuId);
    // 页仅在 draft 阶段可增改；解析后页集合冻结（decision-log）
    if (menu.status !== 'draft') {
      throw new AppException(ERRORS.EDIT_NOT_ALLOWED, { status: menu.status });
    }
    const pageIndex = requirePositiveInt(body.page_index, 'page_index');
    if (pageIndex > MAX_MENU_PAGES) {
      throw new AppException(ERRORS.PAGE_LIMIT_EXCEEDED, { max: MAX_MENU_PAGES });
    }
    requirePositiveInt(body.file_size, 'file_size', MAX_FILE_SIZE);
    const md5 = requireString(body.md5, 'md5', 64);

    // 同 page_index 重新 presign 视为补拍替换：旧页软删（decision-log）
    await this.prisma.menuPage.updateMany({
      where: { menu_id: menuId, page_index: pageIndex, deleted_at: null },
      data: { deleted_at: new Date() },
    });

    const count = await this.prisma.menuPage.count({
      where: { menu_id: menuId, deleted_at: null },
    });
    if (count >= MAX_MENU_PAGES) {
      throw new AppException(ERRORS.PAGE_LIMIT_EXCEEDED, { max: MAX_MENU_PAGES });
    }

    const page = await this.prisma.menuPage.create({
      data: {
        menu_id: menuId,
        page_index: pageIndex,
        file_md5: md5,
        file_size: body.file_size as number,
        upload_status: 'pending',
      },
    });

    const token = this.storage.uploadToken(page.page_id);
    const base = envStr('PUBLIC_BASE_URL', '');
    return {
      page_id: page.page_id,
      upload_urls: [`${base}/v1/upload/${page.page_id}?token=${token}`],
    };
  }

  // 模拟 OSS presigned PUT：凭 token 而非 x-shop-id 鉴权
  async receiveUpload(pageId: string, token: string | undefined, req: Request) {
    if (!token || token !== this.storage.uploadToken(pageId)) {
      throw new AppException(ERRORS.INVALID_UPLOAD_TOKEN);
    }
    const page = await this.prisma.menuPage.findFirst({
      where: { page_id: pageId, deleted_at: null },
    });
    if (!page) throw new AppException(ERRORS.PAGE_NOT_FOUND);

    await this.prisma.menuPage.update({
      where: { page_id: pageId },
      data: { upload_status: 'uploading' },
    });
    await new Promise<void>((resolvePromise, reject) => {
      const ws = createWriteStream(this.storage.filePath('raw', pageId));
      req.pipe(ws);
      ws.on('finish', () => resolvePromise());
      ws.on('error', reject);
      req.on('error', reject);
    });
    await this.prisma.menuPage.update({
      where: { page_id: pageId },
      data: {
        upload_status: 'uploaded',
        raw_image_url: this.storage.fileUrlPath('raw', pageId),
      },
    });
    return { page_id: pageId, uploaded: true };
  }

  // B7（契约新增，已确认）：显式删除已 presign/上传的页；仅 draft 阶段允许
  async removePage(shopId: string, menuId: string, pageId: string) {
    const menu = await getOwnedMenu(this.prisma, shopId, menuId);
    if (menu.status !== 'draft') {
      throw new AppException(ERRORS.EDIT_NOT_ALLOWED, { status: menu.status });
    }
    const page = await this.prisma.menuPage.findFirst({
      where: { page_id: pageId, menu_id: menuId, deleted_at: null },
    });
    if (!page) throw new AppException(ERRORS.PAGE_NOT_FOUND);
    await this.prisma.menuPage.update({
      where: { page_id: pageId },
      data: { deleted_at: new Date() },
    });
    return { page_id: pageId, deleted: true };
  }

  async complete(shopId: string, menuId: string, pageId: string) {
    await getOwnedMenu(this.prisma, shopId, menuId);
    const page = await this.prisma.menuPage.findFirst({
      where: { page_id: pageId, menu_id: menuId, deleted_at: null },
    });
    if (!page) throw new AppException(ERRORS.PAGE_NOT_FOUND);
    if (page.upload_status !== 'uploaded' || !this.storage.exists('raw', pageId)) {
      throw new AppException(ERRORS.VALIDATION_FAILED, { reason: 'file_not_uploaded' });
    }

    const quality: Quality = mockQuality(page.file_md5, page.page_index);
    let enhancedUrl: string | null = null;
    if (quality.passed) {
      this.storage.makeEnhanced(pageId);
      enhancedUrl = this.storage.fileUrlPath('enhanced', pageId);
    }
    const updated = await this.prisma.menuPage.update({
      where: { page_id: pageId },
      data: { quality_json: JSON.stringify(quality), enhanced_image_url: enhancedUrl },
    });
    return pageToDto(updated);
  }
}
