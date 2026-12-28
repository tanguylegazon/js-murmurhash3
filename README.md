# js-murmurhash3

**Fast, predictable 32-bit hashing for JavaScript.**

An implementation of MurmurHash3 x86_32 for UTF-8 strings and byte arrays, suitable for hash-based data structures, Bloom filters,
and deterministic bucketing.

## Installation

```sh
npm install js-murmurhash3
```

The package provides an ECMAScript module and TypeScript declarations. For direct use, you can also copy
[`murmurhash3.js`](murmurhash3.js) into your project and import it locally.

## Usage

```js
import { murmurHash3_32 } from 'js-murmurhash3';

murmurHash3_32('hello');        // 613153351
murmurHash3_32('hello', 12345); // 1321914039
murmurHash3_32(Uint8Array.of(104, 101, 108, 108, 111)); // 613153351
```

### `murmurHash3_32(key, seed = 0)`

| Parameter | Type | Description |
| --- | --- | --- |
| `key` | `string \| Uint8Array` | Text encoded as UTF-8, or bytes from the supplied view. |
| `seed` | `number` | Optional seed, converted to an unsigned 32-bit integer. Defaults to `0`. |

Returns an unsigned 32-bit integer (`0` to `4294967295`).

Strings use [WHATWG UTF-8 encoding](https://encoding.spec.whatwg.org/#interface-textencoder).
An unpaired surrogate encodes as U+FFFD. Text is used as supplied, without Unicode normalization.
For a `Uint8Array`, only the bytes in the view are hashed, including when it starts at a nonzero offset.
Unsupported input types and detached or out-of-bounds views throw `TypeError`.

> [!WARNING]
> MurmurHash3 is not a cryptographic hash function. Do not use it to store passwords, sign data or verify data authenticity.

## Migrating from v1

ASCII hashes and the seed behavior are unchanged. In v1, each non-ASCII UTF-16 code unit was truncated
to its low eight bits. In v2, strings are encoded as UTF-8, so non-ASCII keys can hash differently.
If you persist hashes of non-ASCII strings, recompute them from the original keys when migrating.
To reproduce legacy hashes with v2, pass the low bytes explicitly.

```js
const legacyBytes = Uint8Array.from({ length: key.length }, (_, i) => key.charCodeAt(i) & 0xff);
murmurHash3_32(legacyBytes, seed);
```

## Development

```sh
git clone https://github.com/tanguylegazon/js-murmurhash3.git
cd js-murmurhash3
npm test
```

The test suite checks reference vectors, seed behavior, Unicode encoding and byte views.
The Node.js 26 Quality lane also compares 4,096 pseudorandom inputs with
[SMHasher’s original C++ MurmurHash3_x86_32](https://github.com/aappleby/smhasher/blob/07bb4de10a63e8cc2e1724865454eba635742383/src/MurmurHash3.cpp).
Set `MURMUR_CORPUS_SEED` to the uint32 value printed by that check to replay its corpus.

A JavaScript runtime supporting ECMAScript modules, `Math.imul()`, typed array `at()` and
`TextEncoder` for non-ASCII strings is required.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
