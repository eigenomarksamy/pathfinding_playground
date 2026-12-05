#include "pathfinding/trace.hpp"

#include <cstdint>
#include <span>
#include <string_view>

namespace pathfinding {

namespace {

constexpr std::uint64_t fnv_offset = 14695981039346656037ULL;
constexpr std::uint64_t fnv_prime = 1099511628211ULL;

} // namespace

std::uint64_t fingerprint(std::span<const TraceEvent> trace) noexcept {
    std::uint64_t hash = fnv_offset;
    for (const TraceEvent event : trace) {
        // little-endian, so the hash doesn't depend on the platform's byte order.
        for (std::uint32_t shift = 0; shift < 32; shift += 8) {
            hash ^= (event >> shift) & 0xFFU;
            hash *= fnv_prime;
        }
    }
    return hash;
}

std::string_view to_string(EventKind kind) noexcept {
    switch (kind) {
    case EventKind::opened:
        return "opened";
    case EventKind::expanded:
        return "expanded";
    }
    return "unknown";
}

} // namespace pathfinding
