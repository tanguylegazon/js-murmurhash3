# js-murmurhash3

Fast 32-bit MurmurHash3 hashing for ASCII strings.

## Overview

This project provides a small JavaScript implementation of the MurmurHash3 32-bit non-cryptographic hash function.
It is intended for fast hashing in modern JavaScript environments.

## Features

- 32-bit MurmurHash3 implementation for ASCII string input
- Native ECMAScript module export with no runtime dependencies

## Project Structure

- `murmurhash3.js`: source module that exports the hashing functions
- `murmurhash3.d.ts`: TypeScript declarations for the public API
- `test/murmurhash3.test.js`: automated tests for the public hashing API
- `package.json`: package metadata and project scripts

## Requirements

- A JavaScript runtime with ECMAScript module support
- Support for `Math.imul`

## Installation

This project can be used either from local source files or as a standard npm package.

### Package Manager

```bash
npm install js-murmurhash3
```

### Local Files

Copy murmurhash3.js into your project, then import it from your local source tree.

## Usage

Import the hashing function from the source that matches your installation method.

### npm Package

```javascript
import { murmurHash3_32 } from 'js-murmurhash3';

const hashFromString = murmurHash3_32('example-key', 12345);
```

### Local File Import

```javascript
import { murmurHash3_32 } from './murmurhash3.js';

const hashFromString = murmurHash3_32('example-key', 12345);
```

> *Note: `murmurHash3_32` is designed for ASCII strings. Non-ASCII code units are truncated to 8-bit values before hashing.*

## Testing

Run the automated test suite with:

```bash
npm test
```

## License

This project is licensed under the terms of the MIT License. See the [LICENSE](LICENSE) file for details.
