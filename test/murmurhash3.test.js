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

test('Unicode text is hashed as UTF-8', () => {
    const examples = [
        ['é', [0xc3, 0xa9], [269551495, 3989255945]],
        ['abc😀', [0x61, 0x62, 0x63, 0xf0, 0x9f, 0x98, 0x80], [3692932129, 1482545966]],
        ['abcd😀', [0x61, 0x62, 0x63, 0x64, 0xf0, 0x9f, 0x98, 0x80], [3823015945, 866648677]],
        ['abcd\ud800', [0x61, 0x62, 0x63, 0x64, 0xef, 0xbf, 0xbd], [1003156150, 968372595]],
        ['\udc00', [0xef, 0xbf, 0xbd], [3063719617, 245916445]],
    ];
    for (const [text, bytes, expected] of examples) {
        assert.equal(murmurHash3_32(text), expected[0]);
        assert.equal(murmurHash3_32(Uint8Array.from(bytes)), expected[0]);
        assert.equal(murmurHash3_32(text, 0xffffffff), expected[1]);
        assert.equal(murmurHash3_32(Uint8Array.from(bytes), 0xffffffff), expected[1]);
    }
});

test('byte views hash only their contents, including each tail length', () => {
    const guarded = Uint8Array.of(255, 97, 98, 99, 100, 101, 102, 103, 254);
    for (let length = 0; length <= 7; length++) {
        const view = guarded.subarray(1, 1 + length);
        const text = 'abcdefg'.slice(0, length);
        assert.equal(murmurHash3_32(view), murmurHash3_32(text));
        assert.equal(murmurHash3_32(view, 0xffffffff), murmurHash3_32(text, 0xffffffff));
    }
});

test('unsupported inputs and invalid views throw TypeError', () => {
    const detached = new Uint8Array(1);
    structuredClone(detached.buffer, { transfer: [detached.buffer] });
    const buffer = new ArrayBuffer(4, { maxByteLength: 8 });
    const outOfBounds = new Uint8Array(buffer, 1, 2);
    buffer.resize(1);

    for (const input of [null, {}, [], 123, new Uint16Array(1), new DataView(buffer), detached, outOfBounds]) {
        assert.throws(() => murmurHash3_32(input), TypeError);
    }
    assert.equal(murmurHash3_32(new Uint8Array(0)), 0);
});
