import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { Transform, type TransformCallback } from 'node:stream';

/**
 * Streaming encryption for attachments of private diary entries: the file is cut into 64 KiB
 * blocks, each sealed with AES-256-GCM under a random IV. The additional data binds every block
 * to its file, its position and whether it is the last one, so blocks cannot be reordered,
 * swapped between files, or cut off at the end without detection.
 *
 * Layout of each block: [IV 12 bytes][ciphertext][tag 16 bytes].
 */
export const BLOCK_SIZE = 64 * 1024;
const IV_BYTES = 12;
const TAG_BYTES = 16;
export const BLOCK_OVERHEAD = IV_BYTES + TAG_BYTES;

/** Number of blocks for a plaintext size (an empty file still has one, empty, last block). */
export function blockCount(size: number): number {
  return Math.max(1, Math.ceil(size / BLOCK_SIZE));
}

export function encryptedLength(size: number): number {
  return size + blockCount(size) * BLOCK_OVERHEAD;
}

/** A key per attachment, derived from the vault key: one leaked file key exposes one file. */
export function attachmentKey(dek: Buffer, fileId: string): Buffer {
  return Buffer.from(hkdfSync('sha256', dek, Buffer.from(fileId, 'utf8'), 'qg:attachment:v1', 32));
}

function aad(fileId: string, index: number, last: boolean): Buffer {
  return Buffer.from(`qg:attachment:${fileId}:${String(index)}:${last ? '1' : '0'}`, 'utf8');
}

export function sealBlock(
  key: Buffer,
  fileId: string,
  index: number,
  last: boolean,
  plain: Buffer,
): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad(fileId, index, last));
  return Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

export function openBlock(
  key: Buffer,
  fileId: string,
  index: number,
  last: boolean,
  sealed: Buffer,
): Buffer {
  if (sealed.length < BLOCK_OVERHEAD) throw new Error('Encrypted block too short');
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, IV_BYTES));
  decipher.setAAD(aad(fileId, index, last));
  decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
  return Buffer.concat([
    decipher.update(sealed.subarray(IV_BYTES, sealed.length - TAG_BYTES)),
    decipher.final(),
  ]);
}

/**
 * Encrypts a slice of the plaintext that starts at block `firstBlock` (upload chunks are a
 * whole number of blocks, so each chunk is encrypted on its own). `totalBlocks` tells which
 * block is the last of the file.
 */
export function encryptStream(
  key: Buffer,
  fileId: string,
  firstBlock: number,
  totalBlocks: number,
): Transform {
  let pending = Buffer.alloc(0);
  let index = firstBlock;
  const emit = (stream: Transform, block: Buffer) => {
    stream.push(sealBlock(key, fileId, index, index === totalBlocks - 1, block));
    index += 1;
  };
  return new Transform({
    transform(chunk: Buffer, _encoding, callback: TransformCallback) {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= BLOCK_SIZE) {
        emit(this, pending.subarray(0, BLOCK_SIZE));
        pending = pending.subarray(BLOCK_SIZE);
      }
      callback();
    },
    flush(callback: TransformCallback) {
      // A partial block (or the empty block of an empty file) can only be the last one.
      if (pending.length > 0 || index === firstBlock) {
        if (index !== totalBlocks - 1) {
          callback(new Error('A partial block that is not the last one'));
          return;
        }
        emit(this, pending);
      }
      callback();
    },
  });
}

/** Decrypts a whole encrypted file; fails if it was truncated, reordered or tampered with. */
export function decryptStream(key: Buffer, fileId: string): Transform {
  const sealedSize = BLOCK_SIZE + BLOCK_OVERHEAD;
  let buffer = Buffer.alloc(0);
  let held: Buffer | null = null;
  let index = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback: TransformCallback) {
      buffer = Buffer.concat([buffer, chunk]);
      try {
        while (buffer.length >= sealedSize) {
          // A full block is only known not to be the last once another one follows it.
          if (held) {
            this.push(openBlock(key, fileId, index, false, held));
            index += 1;
          }
          held = buffer.subarray(0, sealedSize);
          buffer = buffer.subarray(sealedSize);
        }
        callback();
      } catch {
        callback(new Error('Allegato cifrato danneggiato o manomesso.'));
      }
    },
    flush(callback: TransformCallback) {
      try {
        if (buffer.length > 0) {
          if (held) {
            this.push(openBlock(key, fileId, index, false, held));
            index += 1;
          }
          this.push(openBlock(key, fileId, index, true, buffer));
        } else if (held) {
          this.push(openBlock(key, fileId, index, true, held));
        } else {
          throw new Error('empty');
        }
        callback();
      } catch {
        callback(new Error('Allegato cifrato danneggiato o manomesso.'));
      }
    },
  });
}
