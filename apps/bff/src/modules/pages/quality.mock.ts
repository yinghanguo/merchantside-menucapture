import { createHash } from 'crypto';
import type { Quality } from '@menu-capture/shared';

const round2 = (n: number): number => Math.round(n * 100) / 100;

// Mock 质检：由 md5 派生确定性数值；md5 以 "bad" 开头强制不通过（decision-log 约定，供测试/演示）
export function mockQuality(md5: string | null, pageIndex: number): Quality {
  if (md5?.startsWith('bad')) {
    return { blur: 0.92, brightness: 0.35, skew_deg: 11.2, passed: false };
  }
  const h = createHash('sha256').update(`${md5 ?? ''}:${pageIndex}`).digest();
  const unit = (i: number): number => h[i] / 255;
  return {
    blur: round2(unit(0) * 0.4),
    brightness: round2(0.5 + unit(1) * 0.4),
    skew_deg: round2(unit(2) * 8),
    passed: true,
  };
}
