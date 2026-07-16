import { FIXTURES, REQUIRED_MOCK_CASES } from '../src/fixtures';
import { CATEGORY_STD, DISH_TAGS, PRICE_TYPES, TRANSLATION_SOURCES } from '../src/enums';

describe('mock fixtures (任务书第七章)', () => {
  it('every fixture has 15–25 dishes', () => {
    for (const [name, dishes] of Object.entries(FIXTURES)) {
      expect({ name, count: dishes.length }).toEqual({
        name,
        count: expect.any(Number),
      });
      expect(dishes.length).toBeGreaterThanOrEqual(15);
      expect(dishes.length).toBeLessThanOrEqual(25);
    }
  });

  it('all required mock cases are covered across fixtures', () => {
    const covered = new Set(
      Object.values(FIXTURES)
        .flat()
        .map((d) => d.mock_case),
    );
    for (const required of REQUIRED_MOCK_CASES) {
      expect(covered).toContain(required);
    }
  });

  it('fixture dishes conform to enum contract', () => {
    for (const dishes of Object.values(FIXTURES)) {
      for (const d of dishes) {
        expect(TRANSLATION_SOURCES).toContain(d.translation_source);
        if (d.category_std != null) {
          expect(CATEGORY_STD).toContain(d.category_std);
        }
        for (const t of d.tags ?? []) {
          expect(DISH_TAGS).toContain(t);
        }
        for (const p of d.prices) {
          expect(PRICE_TYPES).toContain(p.price_type);
          if (p.price_type === 'fixed') {
            expect(typeof p.amount).toBe('number');
          } else {
            expect(p.amount).toBeNull();
          }
          expect(p.currency).toMatch(/^[A-Z]{3}$/);
        }
        expect(d.confidence.overall).toBeGreaterThan(0);
        expect(d.confidence.overall).toBeLessThanOrEqual(1);
        expect(d.bbox.x).toBeGreaterThanOrEqual(0);
        expect(d.bbox.y + d.bbox.h).toBeLessThanOrEqual(1);
      }
    }
  });

  it('handwritten fixture is entirely low-confidence (below auto-pass threshold)', () => {
    for (const d of FIXTURES.handwritten) {
      expect(d.confidence.overall).toBeLessThan(0.85);
    }
  });
});
