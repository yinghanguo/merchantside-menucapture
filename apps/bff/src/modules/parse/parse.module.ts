import { Module } from '@nestjs/common';
import { ReviewModule } from '../review/review.module';
import { AlgoClient } from './algo.client';
import { ParseController } from './parse.controller';
import { ParseService } from './parse.service';

@Module({
  imports: [ReviewModule],
  controllers: [ParseController],
  providers: [ParseService, AlgoClient],
})
export class ParseModule {}
