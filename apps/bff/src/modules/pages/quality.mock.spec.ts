import { mockQuality } from './quality.mock';

describe('mockQuality', () => {
  it('is deterministic for same md5 + page index', () => {
    expect(mockQuality('abc123', 1)).toEqual(mockQuality('abc123', 1));
  });

  it('varies across inputs but always passes for normal md5', () => {
    const a = mockQuality('abc123', 1);
    const b = mockQuality('abc123', 2);
    expect(a.passed).toBe(true);
    expect(b.passed).toBe(true);
    expect(a).not.toEqual(b);
    expect(a.blur).toBeLessThan(0.5);
    expect(a.brightness).toBeGreaterThanOrEqual(0.5);
  });

  it('fails when md5 starts with "bad" (test/demo hook)', () => {
    expect(mockQuality('bad-md5', 3).passed).toBe(false);
  });
});
