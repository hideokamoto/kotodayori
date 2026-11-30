import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  hexToBytes,
  hmacSha256,
  payloadToText,
  verifyHmacSha256,
} from '../src/index.js';

describe('hmac helpers', () => {
  it('verifies an HMAC-SHA256 signature from the same secret and rejects a different secret', async () => {
    const body = 'signed-body';
    const signature = await hmacSha256('secret', body);

    expect(await verifyHmacSha256('secret', body, signature)).toBe(true);
    expect(await verifyHmacSha256('other', body, signature)).toBe(false);
  });

  it('round-trips hex and returns null for a non-hex string', () => {
    const bytes = new Uint8Array([0, 255, 16]);
    expect(hexToBytes(bytesToHex(bytes))).toEqual(bytes);
    expect(hexToBytes('abc')).toBeNull();
    expect(hexToBytes('zz')).toBeNull();
  });

  it('round-trips base64 and returns null for invalid base64', () => {
    const bytes = new Uint8Array([1, 2, 3, 250]);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
    expect(bytesToBase64(new Uint8Array())).toBe('');
    expect(base64ToBytes('@@@@')).toBeNull();
  });

  it('encodes a payload larger than the argument-spread limit', () => {
    const small = new Uint8Array(32).fill(7);
    expect(bytesToBase64(small)).toBe(btoa(String.fromCharCode(...small)));

    const large = new Uint8Array(1_048_576);
    large[0] = 1;
    large[large.length - 1] = 2;
    const encoded = bytesToBase64(large);
    expect(encoded).toBe(Buffer.from(large).toString('base64'));
    const decoded = base64ToBytes(encoded);
    expect(decoded).not.toBeNull();
    expect(Buffer.compare(decoded!, large)).toBe(0);
  }, 1_000);

  it('decodes a byte payload as UTF-8 text and returns a string payload unchanged', () => {
    expect(payloadToText('already text')).toBe('already text');
    expect(payloadToText(new TextEncoder().encode('バイト'))).toBe('バイト');
  });
});
