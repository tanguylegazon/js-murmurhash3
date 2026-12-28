let encoder;

const typedArray = Object.getPrototypeOf(Uint8Array.prototype);
const getTypedName = Object.getOwnPropertyDescriptor(typedArray, Symbol.toStringTag).get;
const getTypedLength = Object.getOwnPropertyDescriptor(typedArray, 'length').get;
const typedAt = typedArray.at;

function utf8(text) {
    encoder ??= new TextEncoder();
    return encoder.encode(text);
}

function checkedSize(bytes) {
    if (getTypedName.call(bytes) !== 'Uint8Array') {
        throw new TypeError('Expected string or Uint8Array');
    }

    const length = getTypedLength.call(bytes);
    if (length === 0) {
        typedAt.call(bytes, 0); // Distinguish an empty view from a detached or out-of-bounds view.
    }
    return length;
}

function mix(word) {
    const k = Math.imul(word, 0xcc9e2d51);
    return Math.imul((k << 15) | (k >>> 17), 0x1b873593);
}

function block(hash, word) {
    hash ^= mix(word);
    return (Math.imul((hash << 13) | (hash >>> 19), 5) + 0xe6546b64) | 0;
}

function finish(hash, tail, length) {
    if (tail !== 0) {
        hash ^= mix(tail);
    }
    hash ^= length;
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 0xc2b2ae35);
    return (hash ^ (hash >>> 16)) >>> 0;
}

function indexed(bytes, hash, length, total = length) {
    const end = length - (length % 4);
    let i = 0;

    for (; i < end; i += 4) {
        const word = bytes[i] |
            (bytes[i + 1] << 8) |
            (bytes[i + 2] << 16) |
            (bytes[i + 3] << 24);
        hash = block(hash, word);
    }

    let tail = 0;
    switch (length - i) {
        case 3:
            tail |= bytes[i + 2] << 16;
            // falls through
        case 2:
            tail |= bytes[i + 1] << 8;
            // falls through
        case 1:
            tail |= bytes[i];
    }
    return finish(hash, tail, total);
}

function suffix(text, start, hash) {
    const bytes = utf8(start === 0 ? text : text.slice(start));
    return indexed(bytes, hash, bytes.length, start + bytes.length);
}

export function murmurHash3_32(key, seed = 0) {
    if (typeof key !== 'string') {
        return indexed(key, seed | 0, checkedSize(key));
    }

    const length = key.length;
    const end = length - (length % 4);
    let hash = seed | 0;
    let i = 0;

    for (; i < end; i += 4) {
        const a = key.charCodeAt(i);
        const b = key.charCodeAt(i + 1);
        const c = key.charCodeAt(i + 2);
        const d = key.charCodeAt(i + 3);

        if ((a | b | c | d) > 127) {
            return suffix(key, i, hash);
        }
        hash = block(hash, a | (b << 8) | (c << 16) | (d << 24));
    }

    if (i === length) {
        return finish(hash, 0, length);
    }

    const a = key.charCodeAt(i);
    const b = key.charCodeAt(i + 1) | 0;
    const c = key.charCodeAt(i + 2) | 0;

    if ((a | b | c) > 127) {
        return suffix(key, i, hash);
    }
    return finish(hash, a | (b << 8) | (c << 16), length);
}

