import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { AlgoParseRequest } from '@menu-capture/shared';
import { TaskService } from './task.service';

@Controller('algo/v1')
export class ParseController {
  constructor(private readonly tasks: TaskService) {}

  @Post('parse')
  parse(
    @Body() body: AlgoParseRequest,
    @Headers('x-mock-scenario') scenario?: string,
    @Headers('x-mock-fixture') fixture?: string,
  ) {
    return this.tasks.create(body, scenario, fixture);
  }

  @Get('tasks/:id')
  get(@Param('id') id: string) {
    return this.tasks.get(id);
  }
}
