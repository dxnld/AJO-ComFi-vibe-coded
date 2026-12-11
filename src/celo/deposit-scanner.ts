export interface BlockChunk {
  fromBlock: number;
  toBlock: number;
}

export const DEFAULT_MAX_LOG_RANGE = 4000;
export const INITIAL_LOOKBACK_BLOCKS = 500;

export function computeScanChunks(
  lastBlock: number | null,
  confirmedBlock: number,
  maxRange = DEFAULT_MAX_LOG_RANGE,
  maxChunks = 25,
): BlockChunk[] {
  if (!Number.isFinite(confirmedBlock) || confirmedBlock <= 0) {
    return [];
  }

  const safeRange = Math.max(1, Math.floor(maxRange));
  const safeMaxChunks = Math.max(1, Math.floor(maxChunks));
  const start =
    lastBlock !== null && Number.isFinite(lastBlock) && lastBlock >= 0
      ? Math.floor(lastBlock) + 1
      : Math.max(0, Math.floor(confirmedBlock) - INITIAL_LOOKBACK_BLOCKS);

  if (start > confirmedBlock) {
    return [];
  }

  const chunks: BlockChunk[] = [];
  let cursor = start;
  while (cursor <= confirmedBlock && chunks.length < safeMaxChunks) {
    const end = Math.min(confirmedBlock, cursor + safeRange - 1);
    chunks.push({ fromBlock: cursor, toBlock: end });
    cursor = end + 1;
  }

  return chunks;
}

export function batchItems<T>(items: T[], batchSize = 50): T[][] {
  if (!items.length) return [];
  const size = Math.max(1, Math.floor(batchSize));
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}
