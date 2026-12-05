// times the engine alone, apart from any drawing: one fill of the largest probe frame per
// iteration, then each search on the largest generated map, from the runs' own compute times.
// the searches run once per 100 iterations, and at least once.
// usage: pathfinding_benchmark [--iterations N]
#include "pathfinding/generate.hpp"
#include "pathfinding/grid.hpp"
#include "pathfinding/probe.hpp"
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
#include <vector>

namespace {

constexpr std::uint32_t default_iterations = 2000;
constexpr std::uint32_t max_iterations = 10'000'000;
constexpr std::uint32_t iterations_per_search = 100;

bool parse_iterations(std::string_view text, std::uint32_t& out) {
    std::uint32_t value = 0;
    const char* const first = text.data();
    const char* const last = first + text.size();
    const auto [ptr, error] = std::from_chars(first, last, value);
    if (error != std::errc{} || ptr != last || value == 0 || value > max_iterations) {
        return false;
    }
    out = value;
    return true;
}

bool time_probe(std::uint32_t iterations) {
    namespace probe = pathfinding::probe;

    const probe::Extent extent{.width = probe::max_side, .height = probe::max_side};
    std::vector<std::uint8_t> cells(probe::cell_count(extent));
    std::uint64_t checksum = 0;

    const auto start = std::chrono::steady_clock::now();
    for (std::uint32_t i = 0; i < iterations; ++i) {
        if (probe::fill_bands(extent, i, cells) != probe::Status::ok) {
            std::cerr << "fill_bands failed\n";
            return false;
        }
        checksum += cells.front(); // keeps the fill from being optimized away
    }
    const auto elapsed = std::chrono::steady_clock::now() - start;

    const auto total_ns = std::chrono::duration_cast<std::chrono::nanoseconds>(elapsed).count();
    std::cout << "probe::fill_bands " << extent.width << "x" << extent.height << ": " << iterations
              << " iterations, " << (total_ns / iterations) << " ns each (checksum " << checksum
              << ")\n";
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

bool time_searches(std::uint32_t iterations) {
    using pathfinding::Algorithm;
    using pathfinding::Movement;

    pathfinding::Grid grid;
    if (pathfinding::generate(large_map, grid) != pathfinding::Status::ok) {
        std::cerr << "generate failed\n";
        return false;
    }
    const std::uint32_t runs = (iterations + iterations_per_search - 1) / iterations_per_search;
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
    std::uint32_t iterations = default_iterations;
    if (args.size() == 3 && std::string_view(args[1]) == "--iterations") {
        if (!parse_iterations(args[2], iterations)) {
            std::cerr << "--iterations takes a whole number from 1 to " << max_iterations << '\n';
            return 2;
        }
    } else if (args.size() != 1) {
        std::cerr << "usage: pathfinding_benchmark [--iterations N]\n";
        return 2;
    }

    std::cout << "engine " << pathfinding::engine_version() << '\n';
    if (!time_probe(iterations) || !time_searches(iterations)) {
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
