#ifndef PATHFINDING_SEARCH_HPP
#define PATHFINDING_SEARCH_HPP

#include "pathfinding/grid.hpp"
#include "pathfinding/status.hpp"
#include "pathfinding/trace.hpp"

#include <chrono>
#include <cstdint>
#include <functional>
#include <string_view>
#include <vector>

// the searches on the grid: BFS, Dijkstra and A*, with A*'s heuristics, and each run's path and
// metrics. every search uses the grid's neighbors and step costs, so their results compare.
// docs/architecture.md, under "the search", states the rules this file implements.
namespace pathfinding {

// the values are stable, since M9 hands them to the app.
enum class Algorithm : std::uint8_t {
    bfs = 0,      // fewest steps, blind to their costs
    dijkstra = 1, // minimum cost
    a_star = 2,   // minimum cost wherever its heuristic is admissible, guided toward the goal
};

// A*'s estimates of the cost left to the goal, in the grid's step costs at weight min_weight.
enum class Heuristic : std::uint8_t {
    manhattan = 0, // straight steps only: admissible under 4-way movement, not under 8-way
    octile = 1,    // diagonal steps where they shorten the way: admissible under either
};

// true when `heuristic` never overestimates under `movement`, so A* finds the minimum cost.
[[nodiscard]] bool is_admissible(Heuristic heuristic, Movement movement) noexcept;

// the tightest admissible heuristic for the movement: manhattan for 4-way, octile for 8-way.
[[nodiscard]] Heuristic default_heuristic(Movement movement) noexcept;

// the heuristic's estimate of the cost from `from` to `to`.
[[nodiscard]] std::uint64_t estimate(Heuristic heuristic, Coord from, Coord to) noexcept;

// polled once before each expansion: returning true stops the run, which reports cancelled.
using CancelCheck = std::function<bool()>;

struct SearchOptions {
    Algorithm algorithm = Algorithm::a_star;
    Movement movement = Movement::four_way;
    Heuristic heuristic = Heuristic::manhattan; // A*'s alone, and ignored by the others
    // record the run's trace in SearchResult::trace. its time counts in the compute time.
    bool record_trace = false;
    // empty: the run is never cancelled. the braces let a designated initializer leave it out
    // under GCC 12's -Wmissing-field-initializers, which clang-tidy can't know.
    CancelCheck cancel{}; // NOLINT(readability-redundant-member-init)
};

// true when the algorithm, the movement and the heuristic are each one their enum defines.
[[nodiscard]] bool is_valid(const SearchOptions& options) noexcept;

// how a run ended. the values are stable, since M9 hands them to the app.
enum class Outcome : std::uint8_t {
    found = 0,       // a path from the start to the goal
    unreachable = 1, // every cell the start reaches was expanded, and the goal isn't one
    cancelled = 2,   // the cancel check stopped the run
};

// a run's path, metrics and trace. only `compute_time` differs between two runs of the same
// search.
struct SearchResult {
    Outcome outcome = Outcome::unreachable;
    std::vector<Coord> path;       // the start to the goal, both included, when found, else empty
    std::uint64_t path_cost = 0;   // the path's step costs summed, whichever algorithm chose it
    std::uint32_t path_length = 0; // the path's steps, one fewer than its cells
    std::uint32_t expanded = 0;    // the cells taken off the frontier and settled, the goal too
    std::chrono::nanoseconds compute_time{0}; // the search's own time, apart from any drawing
    // the run's events in order, when SearchOptions::record_trace asked for them, else empty: an
    // opened event for each cell put on the frontier, the start first, and an expanded event
    // for each cell settled, so the expanded events number `expanded`. a stale frontier entry
    // makes none, and a found run's last event expands the goal.
    Trace trace;
};

// searches `grid` from its start to its goal. `out` is left unchanged unless the status is ok:
// invalid_option for an algorithm, movement or heuristic outside its enum. a grid holds no
// weight below min_weight, so no search ever sees a negative or zero weight.
[[nodiscard]] Status search(const Grid& grid, const SearchOptions& options, SearchResult& out);

// the names, as the enums spell them.
[[nodiscard]] std::string_view to_string(Algorithm algorithm) noexcept;
[[nodiscard]] std::string_view to_string(Heuristic heuristic) noexcept;
[[nodiscard]] std::string_view to_string(Outcome outcome) noexcept;

} // namespace pathfinding

#endif // PATHFINDING_SEARCH_HPP
