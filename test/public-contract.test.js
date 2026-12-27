import assert from 'node:assert/strict';
import test from 'node:test';

import { murmurHash3_32 } from 'js-murmurhash3';

test('matches the SMHasher Murmur3A verification code', () => {
    // Official x86_32 verification fixture: https://github.com/aappleby/smhasher
    // Hash progressively longer byte sequences, then hash the unsigned
    // 32-bit results in little-endian order.
    const key = Uint8Array.from({ length: 256 }, (_, index) => index);
    const results = new Uint8Array(256 * 4);
    const view = new DataView(results.buffer);
    for (let length = 0; length < key.length; length++) {
        const input = String.fromCharCode(...key.subarray(0, length));
        view.setUint32(length * 4, murmurHash3_32(input, 256 - length), true);
    }
    assert.equal(murmurHash3_32(String.fromCharCode(...results)), 0xb0f57ee3);
});

test('the package entry point exposes the documented seed behavior', () => {
    assert.equal(murmurHash3_32('hello'), 613153351);
    assert.equal(murmurHash3_32('hello', -1), murmurHash3_32('hello', 0xffffffff));
    assert.equal(murmurHash3_32('hello', 0x100000001), murmurHash3_32('hello', 1));
});
