#include "pathfinding/search.hpp"

#include "pathfinding/trace.hpp"

#include <algorithm>
#include <chrono>
#include <compare>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <queue>
#include <string_view>
#include <utility>
#include <vector>

namespace pathfinding {

namespace {

constexpr std::uint64_t unreached = std::numeric_limits<std::uint64_t>::max();
constexpr std::size_t no_parent = std::numeric_limits<std::size_t>::max();

// a frontier entry. the lowest f is taken first, then the lowest h, so among equal estimates the
// cell nearer the goal goes first, then the one pushed first. `order` is unique, so the order is
// total, and every standard library's heap takes the same entry.
struct Entry {
    std::uint64_t f = 0;
    std::uint64_t h = 0;
    std::uint64_t order = 0;
    std::size_t cell = 0;

    friend auto operator<=>(const Entry&, const Entry&) = default;
};

// a run's working state, one slot per cell, by the cell's index, and its trace.
struct Book {
    Book(std::size_t cells, bool record)
        : cost(cells, unreached), parent(cells, no_parent), recording(record) {}

    std::vector<std::uint64_t> cost; // the cheapest known cost from the start
    std::vector<std::size_t> parent; // the cell that cost came through
    std::uint32_t expanded = 0;
    bool recording = false;
    Trace trace;

    void open(std::size_t cell) {
        if (recording) {
            trace.push_back(pack_event(EventKind::opened, cell));
        }
    }

    void expand(std::size_t cell) {
        ++expanded;
        if (recording) {
            trace.push_back(pack_event(EventKind::expanded, cell));
        }
    }
};

bool cancelled(const SearchOptions& options) {
    return options.cancel && options.cancel();
}

std::uint64_t distance(std::int32_t a, std::int32_t b) noexcept {
    return a < b ? static_cast<std::uint64_t>(b - a) : static_cast<std::uint64_t>(a - b);
}

// BFS: cells in the order they were first seen, so the path has the fewest steps. its cost is
// whatever those steps cost.
Outcome breadth_first(const Grid& grid, const SearchOptions& options, Book& book) {
    const std::size_t start = grid.index(grid.start());
    const std::size_t goal = grid.index(grid.goal());
    std::vector<std::size_t> queue;
    queue.reserve(grid.cell_count());
    book.cost[start] = 0;
    queue.push_back(start);
    book.open(start);
    for (std::size_t head = 0; head < queue.size(); ++head) {
        if (cancelled(options)) {
            return Outcome::cancelled;
        }
        const std::size_t cell = queue[head];
        book.expand(cell);
        if (cell == goal) {
            return Outcome::found;
        }
        for (const Step& step : grid.neighbors(grid.coord(cell), options.movement)) {
            const std::size_t to = grid.index(step.to);
            if (book.cost[to] != unreached) {
                continue; // seen
            }
            book.cost[to] = book.cost[cell] + step.cost;
            book.parent[to] = cell;
            queue.push_back(to);
            book.open(to);
        }
    }
    return Outcome::unreachable;
}

// Dijkstra and A*: the cell with the lowest cost plus estimate first, Dijkstra's estimate being
// zero. a settled cell is never reopened, and a stale entry is skipped without counting.
Outcome best_first(const Grid& grid, const SearchOptions& options, Book& book) {
    const bool guided = options.algorithm == Algorithm::a_star;
    const Coord goal_at = grid.goal();
    const auto h = [&](std::size_t cell) {
        return guided ? estimate(options.heuristic, grid.coord(cell), goal_at) : 0;
    };
    const std::size_t start = grid.index(grid.start());
    const std::size_t goal = grid.index(goal_at);
    std::vector<std::uint8_t> settled(grid.cell_count(), 0);
    std::priority_queue<Entry, std::vector<Entry>, std::greater<>> frontier;
    std::uint64_t order = 0;

    book.cost[start] = 0;
    frontier.push({.f = h(start), .h = h(start), .order = order++, .cell = start});
    book.open(start);
    while (!frontier.empty()) {
        const Entry top = frontier.top();
        frontier.pop();
        if (settled[top.cell] != 0) {
            continue; // stale: the cell was settled through a cheaper entry
        }
        if (cancelled(options)) {
            return Outcome::cancelled;
        }
        settled[top.cell] = 1;
        book.expand(top.cell);
        if (top.cell == goal) {
            return Outcome::found;
        }
        for (const Step& step : grid.neighbors(grid.coord(top.cell), options.movement)) {
            const std::size_t to = grid.index(step.to);
            const std::uint64_t cost = book.cost[top.cell] + step.cost;
            if (settled[to] != 0 || cost >= book.cost[to]) {
                continue;
            }
            book.cost[to] = cost;
            book.parent[to] = top.cell;
            const std::uint64_t estimate_left = h(to);
            frontier.push(
                {.f = cost + estimate_left, .h = estimate_left, .order = order++, .cell = to});
            book.open(to);
        }
    }
    return Outcome::unreachable;
}

} // namespace

bool is_admissible(Heuristic heuristic, Movement movement) noexcept {
    return heuristic == Heuristic::octile || movement == Movement::four_way;
}

Heuristic default_heuristic(Movement movement) noexcept {
    return movement == Movement::four_way ? Heuristic::manhattan : Heuristic::octile;
}

std::uint64_t estimate(Heuristic heuristic, Coord from, Coord to) noexcept {
    const std::uint64_t dx = distance(from.x, to.x);
    const std::uint64_t dy = distance(from.y, to.y);
    if (heuristic == Heuristic::manhattan) {
        return (dx + dy) * straight_step_cost;
    }
    const std::uint64_t diagonals = std::min(dx, dy);
    const std::uint64_t straights = std::max(dx, dy) - diagonals;
    return (diagonals * diagonal_step_cost) + (straights * straight_step_cost);
}

bool is_valid(const SearchOptions& options) noexcept {
    return options.algorithm <= Algorithm::a_star && options.movement <= Movement::eight_way &&
           options.heuristic <= Heuristic::octile;
}

Status search(const Grid& grid, const SearchOptions& options, SearchResult& out) {
    if (!is_valid(options)) {
        return Status::invalid_option;
    }
    const auto began = std::chrono::steady_clock::now();
    Book book(grid.cell_count(), options.record_trace);
    SearchResult result;
    result.outcome = options.algorithm == Algorithm::bfs ? breadth_first(grid, options, book)
                                                         : best_first(grid, options, book);
    result.expanded = book.expanded;
    if (result.outcome == Outcome::found) {
        const std::size_t goal = grid.index(grid.goal());
        result.path_cost = book.cost[goal];
        for (std::size_t cell = goal; cell != no_parent; cell = book.parent[cell]) {
            result.path.push_back(grid.coord(cell));
        }
        std::ranges::reverse(result.path);
        result.path_length = static_cast<std::uint32_t>(result.path.size() - 1);
    }
    result.trace = std::move(book.trace);
    result.compute_time = std::chrono::duration_cast<std::chrono::nanoseconds>(
        std::chrono::steady_clock::now() - began);
    out = std::move(result);
    return Status::ok;
}

std::string_view to_string(Algorithm algorithm) noexcept {
    switch (algorithm) {
    case Algorithm::bfs:
        return "bfs";
    case Algorithm::dijkstra:
        return "dijkstra";
    case Algorithm::a_star:
        return "a_star";
    }
    return "unknown";
}

std::string_view to_string(Heuristic heuristic) noexcept {
    switch (heuristic) {
    case Heuristic::manhattan:
        return "manhattan";
    case Heuristic::octile:
        return "octile";
    }
    return "unknown";
}

std::string_view to_string(Outcome outcome) noexcept {
    switch (outcome) {
    case Outcome::found:
        return "found";
    case Outcome::unreachable:
        return "unreachable";
    case Outcome::cancelled:
        return "cancelled";
    }
    return "unknown";
}

} // namespace pathfinding
