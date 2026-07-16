import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Response } from 'express';
import { ERRORS } from '@menu-capture/shared';
import { AppException } from './app.exception';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof AppException) {
      res.status(exception.err.http).json({
        code: exception.err.code,
        msg: exception.err.msgKey,
        data: exception.detail ?? null,
      });
      return;
    }

    if (exception instanceof NotFoundException) {
      res.status(404).json({ code: ERRORS.ROUTE_NOT_FOUND.code, msg: ERRORS.ROUTE_NOT_FOUND.msgKey, data: null });
      return;
    }
    if (exception instanceof BadRequestException) {
      res
        .status(400)
        .json({ code: ERRORS.VALIDATION_FAILED.code, msg: ERRORS.VALIDATION_FAILED.msgKey, data: null });
      return;
    }
    if (exception instanceof HttpException) {
      res.status(exception.getStatus()).json({
        code: exception.getStatus() * 100,
        msg: ERRORS.INTERNAL.msgKey,
        data: null,
      });
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res
      .status(500)
      .json({ code: ERRORS.INTERNAL.code, msg: ERRORS.INTERNAL.msgKey, data: null });
  }
}
