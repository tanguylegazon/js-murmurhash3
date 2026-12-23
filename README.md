# js-murmurhash3

**Fast, predictable 32-bit hashing for JavaScript.**

An implementation of MurmurHash3 for ASCII strings, suitable for hash-based data structures, Bloom filters,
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
```

### `murmurHash3_32(key, seed = 0)`

| Parameter | Type | Description |
| --- | --- | --- |
| `key` | `string` | ASCII string to hash. |
| `seed` | `number` | Optional seed, converted to an unsigned 32-bit integer. Defaults to `0`. |

Returns an unsigned 32-bit integer (`0` to `4294967295`).

> [!NOTE]
> Non-ASCII UTF-16 code units are truncated to their lowest eight bits. This implementation does not encode Unicode
> strings as UTF-8 before hashing.

> [!WARNING]
> MurmurHash3 is not a cryptographic hash function. Do not use it to store passwords, sign data or verify data authenticity.

## Development

```sh
git clone https://github.com/tanguylegazon/js-murmurhash3.git
cd js-murmurhash3
npm test
```

The test suite checks reference vectors, deterministic results, seed behavior and non-ASCII input handling.
A JavaScript runtime supporting ECMAScript modules and `Math.imul()` is required.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
