// The upstream MurmurHash3.cpp and MurmurHash3.h declare themselves public domain.
// This harness uses little-endian uint32 input frames: length, seed, then bytes.
#include "MurmurHash3.h"

#include <cstdint>
#include <cstdio>
#include <vector>

int main() {
    std::uint32_t length, seed;
    while (std::fread(&length, sizeof(length), 1, stdin) == 1) {
        if (std::fread(&seed, sizeof(seed), 1, stdin) != 1) {
            return 1;
        }

        // Provide aligned, initialized storage even for the empty input.
        std::vector<std::uint32_t> storage(1 + length / 4);
        if (std::fread(storage.data(), 1, length, stdin) != length) {
            return 1;
        }

        std::uint32_t hash;
        MurmurHash3_x86_32(storage.data(), static_cast<int>(length), seed, &hash);
        if (std::fwrite(&hash, sizeof(hash), 1, stdout) != 1) {
            return 1;
        }
    }
    return std::ferror(stdin) || std::fflush(stdout) != 0;
}
