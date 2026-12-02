import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import {
  BLOCK_SIZE,
  attachmentKey,
  blockCount,
  decryptStream,
  encryptStream,
  encryptedLength,
} from './block-cipher';

const key = attachmentKey(randomBytes(32), 'file-1');

async function encrypt(plain: Buffer, chunkBlocks = 3): Promise<Buffer> {
  // Encrypted in independent slices, as upload chunks are.
  const total = blockCount(plain.length);
  const parts: Buffer[] = [];
  for (let first = 0; first < total; first += chunkBlocks) {
    const slice = plain.subarray(first * BLOCK_SIZE, (first + chunkBlocks) * BLOCK_SIZE);
    parts.push(
      await buffer(Readable.from([slice]).pipe(encryptStream(key, 'file-1', first, total))),
    );
  }
  return Buffer.concat(parts);
}

const decrypt = (sealed: Buffer, fileId = 'file-1') =>
  buffer(Readable.from([sealed]).pipe(decryptStream(key, fileId)));

describe('block cipher', () => {
  it.each([0, 1, BLOCK_SIZE, BLOCK_SIZE * 3, BLOCK_SIZE * 7 + 123])(
    'round-trips %i bytes with the predicted length',
    async (size) => {
      const plain = randomBytes(size);
      const sealed = await encrypt(plain);
      expect(sealed.length).toBe(encryptedLength(size));
      expect((await decrypt(sealed)).equals(plain)).toBe(true);
    },
  );

  it('detects truncation, reordering, tampering and a different file', async () => {
    const plain = randomBytes(BLOCK_SIZE * 4);
    const sealed = await encrypt(plain);
    const block = BLOCK_SIZE + 28;
    await expect(decrypt(sealed.subarray(0, block * 3))).rejects.toThrow(/danneggiato/);
    const swapped = Buffer.concat([
      sealed.subarray(block, block * 2),
      sealed.subarray(0, block),
      sealed.subarray(block * 2),
    ]);
    await expect(decrypt(swapped)).rejects.toThrow(/danneggiato/);
    const tampered = Buffer.from(sealed);
    tampered[100] = (tampered[100] ?? 0) ^ 1;
    await expect(decrypt(tampered)).rejects.toThrow(/danneggiato/);
    await expect(decrypt(sealed, 'file-2')).rejects.toThrow(/danneggiato/);
  });
});
