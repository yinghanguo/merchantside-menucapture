import type { MenuStatus } from './enums';

export const MENU_EVENTS = [
  'start_parse',
  'parse_done',
  'parse_failed',
  'edit',
  'submit',
  'review_pass',
  'review_reject',
] as const;
export type MenuEvent = (typeof MENU_EVENTS)[number];

// 契约第四章状态机 + decision-log A2（解析失败回 draft）/ A9（live 终态；rejected 编辑回 pending_confirm）。
// 软删不属状态机：任何状态可整单软删。
export const MENU_TRANSITIONS: Readonly<
  Record<MenuStatus, Partial<Record<MenuEvent, MenuStatus>>>
> = {
  draft: { start_parse: 'parsing', edit: 'draft' },
  parsing: { parse_done: 'pending_confirm', parse_failed: 'draft' },
  pending_confirm: { edit: 'pending_confirm', submit: 'reviewing' },
  reviewing: { review_pass: 'live', review_reject: 'rejected' },
  live: {},
  rejected: { edit: 'pending_confirm' },
};

export type TransitionResult =
  | { ok: true; next: MenuStatus }
  | { ok: false; from: MenuStatus; event: MenuEvent };

export function transition(from: MenuStatus, event: MenuEvent): TransitionResult {
  const next = MENU_TRANSITIONS[from]?.[event];
  if (next === undefined) return { ok: false, from, event };
  return { ok: true, next };
}
