import { ERRORS, Price, PRICE_TYPES, Bbox } from '@menu-capture/shared';
import { AppException } from './app.exception';

const fail = (field: string, reason: string): never => {
  throw new AppException(ERRORS.VALIDATION_FAILED, { field, reason });
};

export function requireString(v: unknown, field: string, maxLen = 500): string {
  if (typeof v !== 'string' || v.trim().length === 0 || v.length > maxLen) {
    fail(field, 'non_empty_string_required');
  }
  return v as string;
}

export function optionalString(v: unknown, field: string, maxLen = 2000): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length > maxLen) fail(field, 'string_expected');
  return v as string;
}

export function requireEnum<T extends string>(v: unknown, allowed: readonly T[], field: string): T {
  if (typeof v !== 'string' || !allowed.includes(v as T)) fail(field, `expect_one_of:${allowed.join('|')}`);
  return v as T;
}

export function optionalEnum<T extends string>(
  v: unknown,
  allowed: readonly T[],
  field: string,
): T | null {
  if (v === undefined || v === null) return null;
  return requireEnum(v, allowed, field);
}

export function requirePositiveInt(v: unknown, field: string, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > max) fail(field, 'positive_int_required');
  return v as number;
}

export function optionalBool(v: unknown, field: string): boolean | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'boolean') fail(field, 'boolean_expected');
  return v as boolean;
}

export function validatePrices(v: unknown, field = 'prices'): Price[] {
  if (!Array.isArray(v)) fail(field, 'array_expected');
  return (v as unknown[]).map((raw, i) => {
    const p = raw as Partial<Price>;
    const price_type = requireEnum(p.price_type ?? 'fixed', PRICE_TYPES, `${field}[${i}].price_type`);
    const currency = requireString(p.currency, `${field}[${i}].currency`, 3).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) fail(`${field}[${i}].currency`, 'iso4217_expected');
    const spec = typeof p.spec === 'string' && p.spec.length > 0 ? p.spec : 'regular';
    let amount: number | null = null;
    if (price_type === 'fixed') {
      if (typeof p.amount !== 'number' || !(p.amount >= 0)) fail(`${field}[${i}].amount`, 'amount_required_for_fixed');
      amount = p.amount as number;
    } else if (p.amount != null) {
      fail(`${field}[${i}].amount`, 'amount_must_be_null_for_market_or_ask');
    }
    return { amount, currency, spec, price_type };
  });
}

export function validateBbox(v: unknown, field = 'bbox'): Bbox | null {
  if (v === undefined || v === null) return null;
  const b = v as Partial<Bbox>;
  for (const k of ['x', 'y', 'w', 'h'] as const) {
    const n = b[k];
    if (typeof n !== 'number' || n < 0 || n > 1) fail(`${field}.${k}`, 'relative_coord_0_1_expected');
  }
  return { x: b.x!, y: b.y!, w: b.w!, h: b.h! };
}

export function validateTags(v: unknown, allowed: readonly string[], field = 'tags'): string[] | null {
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) fail(field, 'array_expected');
  for (const t of v as unknown[]) {
    if (typeof t !== 'string' || !allowed.includes(t)) fail(field, `expect_subset_of_dish_tags`);
  }
  return v as string[];
}
