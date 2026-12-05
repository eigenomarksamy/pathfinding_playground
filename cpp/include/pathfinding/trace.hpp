#ifndef PATHFINDING_TRACE_HPP
#define PATHFINDING_TRACE_HPP

#include "pathfinding/grid.hpp"

#include <cstddef>
#include <cstdint>
#include <span>
#include <string_view>
#include <vector>

// a search's trace: the events it made, in order, so a renderer can replay the search without
// reading its internals. docs/architecture.md, under "the trace", states what it records.
namespace pathfinding {

// what happened to a cell. the values are stable, since the trace crosses to the app as they are.
enum class EventKind : std::uint8_t {
    opened = 0,   // the cell entered the frontier, or was put back on it at a lower cost
    expanded = 1, // the cell was taken off the frontier and settled
};

// one event, packed into 32 bits: its kind in the top 8 and its cell's index in the low 24. a
// grid has at most max_side * max_side cells, so every index fits.
using TraceEvent = std::uint32_t;

inline constexpr std::uint32_t trace_cell_bits = 24;
inline constexpr std::uint32_t trace_cell_mask = (std::uint32_t{1} << trace_cell_bits) - 1;
static_assert(static_cast<std::uint64_t>(max_side) * max_side <= trace_cell_mask + 1ULL);

[[nodiscard]] constexpr TraceEvent pack_event(EventKind kind, std::size_t cell) noexcept {
    return (static_cast<std::uint32_t>(kind) << trace_cell_bits) |
           (static_cast<std::uint32_t>(cell) & trace_cell_mask);
}

[[nodiscard]] constexpr EventKind event_kind(TraceEvent event) noexcept {
    return static_cast<EventKind>(event >> trace_cell_bits);
}

[[nodiscard]] constexpr std::size_t event_cell(TraceEvent event) noexcept {
    return event & trace_cell_mask;
}

using Trace = std::vector<TraceEvent>;

// a 64-bit FNV-1a hash of the events, each as four little-endian bytes, the same on every
// platform and build. the tests pin it, and the app's tests compute it alike.
[[nodiscard]] std::uint64_t fingerprint(std::span<const TraceEvent> trace) noexcept;

// the kind's name, as the enum spells it.
[[nodiscard]] std::string_view to_string(EventKind kind) noexcept;

} // namespace pathfinding

#endif // PATHFINDING_TRACE_HPP
