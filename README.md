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

Strings are encoded as UTF-8.
An unpaired surrogate encodes as U+FFFD. Text is used as supplied, without Unicode normalization.
For a `Uint8Array`, only the bytes in the view are hashed, including when it starts at a nonzero offset.
Unsupported input types and detached or out-of-bounds views throw `TypeError`.

> [!WARNING]
> MurmurHash3 is not a cryptographic hash function. Do not use it to store passwords, sign data or verify data authenticity.

## Development

```sh
git clone https://github.com/tanguylegazon/js-murmurhash3.git
cd js-murmurhash3
npm test
```

The test suite checks reference vectors, seed behavior, Unicode encoding and byte views.
The primary Quality lane (pinned in [`.node-version`](.node-version)) also compares 4,096 pseudorandom inputs with
[SMHasher’s original C++ MurmurHash3_x86_32](https://github.com/aappleby/smhasher/blob/07bb4de10a63e8cc2e1724865454eba635742383/src/MurmurHash3.cpp).
Set `MURMUR_CORPUS_SEED` to the uint32 value printed by that check to replay its corpus.

A JavaScript runtime supporting ECMAScript modules, `Math.imul()`, typed array `at()` and
`TextEncoder` for non-ASCII strings is required.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
