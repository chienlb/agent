import { splitTextIntoChunks } from './text-chunker.js';

describe('splitTextIntoChunks', () => {
  it('creates bounded chunks with word-boundary overlap', () => {
    const chunks = splitTextIntoChunks(
      'alpha beta gamma delta epsilon zeta eta theta',
      20,
      6,
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => Array.from(chunk).length <= 20)).toBe(true);
    expect(chunks[1]).toContain(chunks[0]!.split(' ').at(-1)!);
  });

  it('preserves Unicode code points when splitting', () => {
    const chunks = splitTextIntoChunks('🙂'.repeat(2500), 1200, 100);

    expect(chunks.length).toBeGreaterThan(1);
    expect(
      chunks.some((chunk) =>
        Array.from(chunk).some((character) =>
          /^[\uD800-\uDBFF]$/u.test(character),
        ),
      ),
    ).toBe(false);
  });

  it('rejects invalid chunk settings', () => {
    expect(() => splitTextIntoChunks('text', 10, 10)).toThrow(RangeError);
  });
});
