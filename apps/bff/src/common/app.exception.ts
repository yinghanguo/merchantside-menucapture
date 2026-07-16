import type { AppError } from '@menu-capture/shared';

export class AppException extends Error {
  constructor(
    public readonly err: AppError,
    public readonly detail?: unknown,
  ) {
    super(err.msgKey);
  }
}
