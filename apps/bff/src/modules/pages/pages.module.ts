import { Module } from '@nestjs/common';
import { FilesController, PagesController, UploadController } from './pages.controller';
import { PagesService } from './pages.service';
import { StorageService } from './storage.service';

@Module({
  controllers: [PagesController, UploadController, FilesController],
  providers: [PagesService, StorageService],
  exports: [StorageService],
})
export class PagesModule {}
