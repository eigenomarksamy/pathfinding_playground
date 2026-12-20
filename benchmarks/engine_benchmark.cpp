// times the engine alone, apart from any drawing: each search on the largest generated map,
// from the runs' own compute times.
// usage: pathfinding_benchmark [--runs N]
#include "pathfinding/generate.hpp"
#include "pathfinding/grid.hpp"
#include "pathfinding/search.hpp"
#include "pathfinding/status.hpp"
#include "pathfinding/version.hpp"

#include <array>
#include <charconv>
#include <chrono>
#include <cstddef>
#include <cstdint>
#include <iostream>
#include <span>
#include <string_view>
#include <system_error>

namespace {

constexpr std::uint32_t default_runs = 20;
constexpr std::uint32_t max_runs = 100'000;

bool parse_runs(std::string_view text, std::uint32_t& out) {
    std::uint32_t value = 0;
    const char* const first = text.data();
    const char* const last = first + text.size();
    const auto [ptr, error] = std::from_chars(first, last, value);
    if (error != std::errc{} || ptr != last || value == 0 || value > max_runs) {
        return false;
    }
    out = value;
    return true;
}

// the map the tests call large: the largest grid, a quarter of it walls, some of it weighted.
constexpr pathfinding::Generation large_map{
    .extent = {.width = pathfinding::max_side, .height = pathfinding::max_side},
    .seed = 20261128,
    .wall_percent = 25,
    .weighted_percent = 15,
};

// times `runs` runs of one search from their own compute times, and prints its line.
bool time_search(const pathfinding::Grid& grid, const pathfinding::SearchOptions& options,
                 std::uint32_t runs) {
    pathfinding::SearchResult result;
    std::chrono::nanoseconds total{0};
    for (std::uint32_t i = 0; i < runs; ++i) {
        if (pathfinding::search(grid, options, result) != pathfinding::Status::ok) {
            std::cerr << "search failed\n";
            return false;
        }
        total += result.compute_time;
    }
    std::cout << "search " << pathfinding::to_string(options.algorithm)
              << (options.movement == pathfinding::Movement::four_way ? " 4-way" : " 8-way");
    if (options.algorithm == pathfinding::Algorithm::a_star) {
        std::cout << " " << pathfinding::to_string(options.heuristic);
    }
    std::cout << (options.record_trace ? " traced" : "") << " " << grid.width() << "x"
              << grid.height() << ": " << runs << " runs, " << (total.count() / runs)
              << " ns each, " << pathfinding::to_string(result.outcome) << ", cost "
              << result.path_cost << ", " << result.path_length << " steps, " << result.expanded
              << " expanded";
    if (options.record_trace) {
        std::cout << ", " << result.trace.size() << " events";
    }
    std::cout << '\n';
    return true;
}

bool time_searches(std::uint32_t runs) {
    using pathfinding::Algorithm;
    using pathfinding::Movement;

    pathfinding::Grid grid;
    if (pathfinding::generate(large_map, grid) != pathfinding::Status::ok) {
        std::cerr << "generate failed\n";
        return false;
    }
    constexpr std::array algorithms{Algorithm::bfs, Algorithm::dijkstra, Algorithm::a_star};
    // each search alone, then with its trace recorded, as the app asks for it.
    for (const Movement movement : {Movement::four_way, Movement::eight_way}) {
        for (const Algorithm algorithm : algorithms) {
            for (const bool traced : {false, true}) {
                const pathfinding::SearchOptions options{
                    .algorithm = algorithm,
                    .movement = movement,
                    .heuristic = pathfinding::default_heuristic(movement),
                    .record_trace = traced,
                };
                if (!time_search(grid, options, runs)) {
                    return false;
                }
            }
        }
    }
    return true;
}

int run(std::span<char*> args) {
    std::uint32_t runs = default_runs;
    if (args.size() == 3 && std::string_view(args[1]) == "--runs") {
        if (!parse_runs(args[2], runs)) {
            std::cerr << "--runs takes a whole number from 1 to " << max_runs << '\n';
            return 2;
        }
    } else if (args.size() != 1) {
        std::cerr << "usage: pathfinding_benchmark [--runs N]\n";
        return 2;
    }

    std::cout << "engine " << pathfinding::engine_version() << '\n';
    if (!time_searches(runs)) {
        return 1;
    }
    return 0;
}

} // namespace

int main(int argc, char** argv) {
    try {
        return run(std::span<char*>(argv, static_cast<std::size_t>(argc)));
    } catch (...) {
        // the streams and the searches' allocations can throw. there is nothing useful left
        // to report then.
        return 1;
    }
}
