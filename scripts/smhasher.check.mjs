import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { endianness } from 'node:os';

import { murmurHash3_32 } from 'js-murmurhash3';

function random32(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let value = Math.imul(seed ^ (seed >>> 15), seed | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return (value ^ (value >>> 14)) >>> 0;
    };
}

const oracle = process.argv[2];
assert.ok(oracle, 'Pass the compiled SMHasher oracle executable');
assert.equal(endianness(), 'LE', 'The C++ oracle requires a little-endian host');

const override = process.env.MURMUR_CORPUS_SEED;
const corpusSeed = override === undefined ? randomBytes(4).readUInt32LE() : Number(override);
assert.ok(override === undefined || /^\d+$/.test(override), 'Use a decimal corpus seed');
assert.ok(Number.isInteger(corpusSeed) && corpusSeed >= 0 && corpusSeed <= 0xffffffff);
console.log('MURMUR_CORPUS_SEED=' + corpusSeed);

const randomInput = random32(corpusSeed);
const randomSeed = random32(corpusSeed ^ 0x9e3779b9);
const encoder = new TextEncoder();
const unicode = ['é', 'e\u0301', '中', '😀', 'Ж', '\ud800a', '\udc00b'];
const buckets = ['ASCII', 'Unicode', 'whole byte view', 'offset byte view'];
const rows = [];
const frames = [];

for (const bucket of buckets) {
    for (let index = 0; index < 1024; index++) {
        const length = randomInput() % 257;
        let key;
        if (bucket === 'ASCII') {
            key = String.fromCharCode(...Array.from({ length }, () => randomInput() & 0x7f));
        } else if (bucket === 'Unicode') {
            key = 'a'.repeat(randomInput() % 8);
            for (let i = 0; i < length; i++) {
                key += unicode[randomInput() % unicode.length];
            }
        } else if (bucket === 'whole byte view') {
            key = Uint8Array.from({ length }, () => randomInput() & 0xff);
        } else {
            const start = 1 + (randomInput() % 7);
            const guard = 1 + (randomInput() % 7);
            const backing = Uint8Array.from({ length: start + length + guard }, () => randomInput() & 0xff);
            key = backing.subarray(start, start + length);
        }

        const seed = randomSeed();
        const bytes = typeof key === 'string' ? encoder.encode(key) : key;
        const header = Buffer.alloc(8);
        header.writeUInt32LE(bytes.length);
        header.writeUInt32LE(seed, 4);
        frames.push(header, bytes);
        rows.push({ key, seed, bucket, index });
    }
}

const run = spawnSync(oracle, { input: Buffer.concat(frames) });
if (run.error) throw run.error;
assert.equal(run.status, 0, run.stderr.toString());
assert.equal(run.stdout.length, rows.length * 4);

for (const [row, { key, seed, bucket, index }] of rows.entries()) {
    assert.equal(murmurHash3_32(key, seed), run.stdout.readUInt32LE(row * 4),
        bucket + ' case ' + index + ', Murmur seed ' + seed + ', corpus seed ' + corpusSeed);
}

console.log('Matched SMHasher MurmurHash3_x86_32 for ' + rows.length + ' cases (1,024 per bucket).');
