import assert from 'node:assert/strict';
import test from 'node:test';

import { murmurHash3_32 } from '../murmurhash3.js';

const vectors = [
    {key: '', seed: 0, expected: 0},
    {key: '', seed: 12345, expected: 1011272156},
    {key: 'a', seed: 0, expected: 1009084850},
    {key: 'ab', seed: 0, expected: 2613040991},
    {key: 'abc', seed: 0, expected: 3017643002},
    {key: 'abcd', seed: 0, expected: 1139631978},
    {key: 'abcde', seed: 0, expected: 3902511862},
    {key: 'abcdefg', seed: 0, expected: 2285673222},
    {key: 'hello', seed: 0, expected: 613153351},
    {key: 'hello', seed: 12345, expected: 1321914039},
    {key: 'The quick brown fox jumps over the lazy dog', seed: 0, expected: 776992547},
    {key: 'The quick brown fox jumps over the lazy dog', seed: 12345, expected: 236611617},
];

test('murmurHash3_32 matches the reference vectors', async (t) => {
    for (const {key, seed, expected} of vectors) {
        await t.test(`hash(${JSON.stringify(key)}, ${seed})`, () => {
            assert.equal(murmurHash3_32(key, seed), expected);
        });
    }
});

test('murmurHash3_32 is deterministic for the same key and seed', () => {
    const key = 'deterministic-key';
    const seed = 12345;

    assert.equal(murmurHash3_32(key, seed), murmurHash3_32(key, seed));
});

test('murmurHash3_32 changes when the seed changes', () => {
    const key = 'seed-sensitive';

    assert.notEqual(murmurHash3_32(key, 0), murmurHash3_32(key, 1));
});

test('non-ASCII code units are truncated to 8-bit values before hashing', () => {
    const euro = '\u20AC';
    const euroLowByte = String.fromCharCode(euro.charCodeAt(0) & 0xff);
    assert.equal(murmurHash3_32(euro), murmurHash3_32(euroLowByte));

    const smile = '\uD83D\uDE00';
    const smileLowBytes = String.fromCharCode(
        smile.charCodeAt(0) & 0xff,
        smile.charCodeAt(1) & 0xff
    );
    assert.equal(murmurHash3_32(smile), murmurHash3_32(smileLowBytes));
});
