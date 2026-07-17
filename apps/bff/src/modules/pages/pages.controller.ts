import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ERRORS } from '@menu-capture/shared';
import { Public } from '../../common/public.decorator';
import { ShopId } from '../../common/shop-id.decorator';
import { PagesService, PresignBody } from './pages.service';
import { FileKind, StorageService } from './storage.service';

@Controller('v1/menus/:menuId/pages')
export class PagesController {
  constructor(private readonly pages: PagesService) {}

  @Post('presign')
  presign(@ShopId() shopId: string, @Param('menuId') menuId: string, @Body() body: PresignBody) {
    return this.pages.presign(shopId, menuId, body);
  }

  @Delete(':pageId')
  remove(
    @ShopId() shopId: string,
    @Param('menuId') menuId: string,
    @Param('pageId') pageId: string,
  ) {
    return this.pages.removePage(shopId, menuId, pageId);
  }

  @Post(':pageId/complete')
  complete(
    @ShopId() shopId: string,
    @Param('menuId') menuId: string,
    @Param('pageId') pageId: string,
  ) {
    return this.pages.complete(shopId, menuId, pageId);
  }
}

@Controller()
export class UploadController {
  constructor(private readonly pages: PagesService) {}

  @Public()
  @Put('v1/upload/:pageId')
  upload(@Param('pageId') pageId: string, @Query('token') token: string, @Req() req: Request) {
    return this.pages.receiveUpload(pageId, token, req);
  }
}

@Controller('v1/files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @Get(':kind/:pageId')
  getFile(@Param('kind') kind: string, @Param('pageId') pageId: string, @Res() res: Response) {
    if ((kind !== 'raw' && kind !== 'enhanced') || !this.storage.exists(kind as FileKind, pageId)) {
      res.status(404).json({ code: ERRORS.PAGE_NOT_FOUND.code, msg: ERRORS.PAGE_NOT_FOUND.msgKey, data: null });
      return;
    }
    res.sendFile(this.storage.filePath(kind as FileKind, pageId));
  }
}
