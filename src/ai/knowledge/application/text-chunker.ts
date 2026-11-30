const DEFAULT_CHUNK_SIZE = 1200;
const DEFAULT_OVERLAP = 200;

export function splitTextIntoChunks(
  content: string,
  chunkSize = DEFAULT_CHUNK_SIZE,
  overlap = DEFAULT_OVERLAP,
): string[] {
  if (
    !Number.isInteger(chunkSize) ||
    !Number.isInteger(overlap) ||
    chunkSize < 1 ||
    overlap < 0 ||
    overlap >= chunkSize
  ) {
    throw new RangeError('Chunk size must be positive and overlap smaller');
  }

  const characters = Array.from(
    content.normalize('NFKC').replace(/\s+/gu, ' ').trim(),
  );
  const chunks: string[] = [];
  let start = 0;

  while (start < characters.length) {
    let end = Math.min(start + chunkSize, characters.length);
    if (end < characters.length) {
      const boundary = characters.lastIndexOf(' ', end);
      if (boundary > start + chunkSize * 0.6) {
        end = boundary;
      }
    }

    const chunk = characters.slice(start, end).join('').trim();
    if (chunk) chunks.push(chunk);
    if (end >= characters.length) break;

    let nextStart = Math.max(start + 1, end - overlap);
    while (nextStart > start && characters[nextStart - 1] !== ' ') {
      nextStart -= 1;
    }
    if (nextStart <= start) nextStart = end;
    while (nextStart < characters.length && characters[nextStart] === ' ') {
      nextStart += 1;
    }
    start = nextStart;
  }

  return chunks;
}
