export interface AppError {
  code: number;
  msgKey: string;
  http: number;
}

// BFF 不产用户可见文案：msg 携带 i18n key，由客户端渲染
export const ERRORS = {
  VALIDATION_FAILED: { code: 40000, msgKey: 'menu_capture.error.validation_failed', http: 400 },
  INVALID_TRANSITION: { code: 40001, msgKey: 'menu_capture.error.invalid_transition', http: 409 },
  PAGES_NOT_READY: { code: 40002, msgKey: 'menu_capture.error.pages_not_ready', http: 409 },
  NEED_CONFIRM_REMAINING: {
    code: 40003,
    msgKey: 'menu_capture.error.need_confirm_remaining',
    http: 409,
  },
  PAGE_LIMIT_EXCEEDED: { code: 40004, msgKey: 'menu_capture.error.page_limit_exceeded', http: 400 },
  INVALID_OP: { code: 40005, msgKey: 'menu_capture.error.invalid_op', http: 400 },
  EDIT_NOT_ALLOWED: { code: 40006, msgKey: 'menu_capture.error.edit_not_allowed', http: 409 },
  MISSING_SHOP_ID: { code: 40101, msgKey: 'menu_capture.error.missing_shop_id', http: 401 },
  INVALID_UPLOAD_TOKEN: {
    code: 40102,
    msgKey: 'menu_capture.error.invalid_upload_token',
    http: 401,
  },
  FORBIDDEN: { code: 40301, msgKey: 'menu_capture.error.forbidden', http: 403 },
  MENU_NOT_FOUND: { code: 40401, msgKey: 'menu_capture.error.menu_not_found', http: 404 },
  DISH_NOT_FOUND: { code: 40402, msgKey: 'menu_capture.error.dish_not_found', http: 404 },
  PAGE_NOT_FOUND: { code: 40403, msgKey: 'menu_capture.error.page_not_found', http: 404 },
  TASK_NOT_FOUND: { code: 40404, msgKey: 'menu_capture.error.task_not_found', http: 404 },
  ROUTE_NOT_FOUND: { code: 40400, msgKey: 'menu_capture.error.route_not_found', http: 404 },
  ALGO_UNAVAILABLE: { code: 50201, msgKey: 'menu_capture.error.algo_unavailable', http: 502 },
  INTERNAL: { code: 50000, msgKey: 'menu_capture.error.internal', http: 500 },
} as const satisfies Record<string, AppError>;
