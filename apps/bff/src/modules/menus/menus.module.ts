import { Module } from '@nestjs/common';
import { ReviewModule } from '../review/review.module';
import { MenusController } from './menus.controller';
import { MenusService } from './menus.service';

@Module({
  imports: [ReviewModule],
  controllers: [MenusController],
  providers: [MenusService],
})
export class MenusModule {}
