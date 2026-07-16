import type { FixtureName } from './enums';
import type { AlgoDish } from './types';
import jpPrint from './fixtures/jp_print.json';
import thBilingual from './fixtures/th_bilingual.json';
import handwritten from './fixtures/handwritten.json';

export const FIXTURES: Record<FixtureName, AlgoDish[]> = {
  jp_print: jpPrint as AlgoDish[],
  th_bilingual: thBilingual as AlgoDish[],
  handwritten: handwritten as AlgoDish[],
};

// 任务书第七章要求 seed 数据覆盖的典型解析问题，fixture 以 mock_case 自描述，测试据此断言全覆盖
export const REQUIRED_MOCK_CASES = [
  'name_split_across_lines',
  'price_misaligned',
  'not_a_dish',
  'multi_spec_price',
  'market_price',
  'dual_currency',
  'mixed_language',
  'handwritten_low_conf',
] as const;
