import { Module } from '@nestjs/common';
import { ParseController } from './parse.controller';
import { TaskService } from './task.service';

@Module({
  controllers: [ParseController],
  providers: [TaskService],
})
export class AlgoAppModule {}
