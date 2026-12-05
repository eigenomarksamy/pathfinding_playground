#include "pathfinding/generate.hpp"
#include "pathfinding/grid.hpp"
#include "pathfinding/search.hpp"
#include "pathfinding/status.hpp"

#include <gtest/gtest.h>

#include <array>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "fixtures.hpp"

namespace {

namespace fixtures = pathfinding::fixtures;
using pathfinding::Algorithm;
using pathfinding::Coord;
using pathfinding::Extent;
using pathfinding::generate;
using pathfinding::Generation;
using pathfinding::Grid;
using pathfinding::Heuristic;
using pathfinding::Movement;
using pathfinding::Outcome;
using pathfinding::search;
using pathfinding::SearchOptions;
using pathfinding::SearchResult;
using pathfinding::Status;

constexpr Algorithm bfs = Algorithm::bfs;
constexpr Algorithm dijkstra = Algorithm::dijkstra;
constexpr Algorithm a_star = Algorithm::a_star;
constexpr Movement four = Movement::four_way;
constexpr Movement eight = Movement::eight_way;
constexpr Heuristic manhattan = Heuristic::manhattan;
constexpr Heuristic octile = Heuristic::octile;
constexpr Outcome found = Outcome::found;
constexpr Outcome unreachable = Outcome::unreachable;

// a canonical map by name, "large" being generated.
Grid load(std::string_view name) {
    std::optional<Grid> grid = fixtures::load_map(name);
    EXPECT_TRUE(grid.has_value()) << "can't load the map " << name;
    return grid.value_or(Grid{});
}

SearchResult run(const Grid& grid, const SearchOptions& options) {
    SearchResult result;
    EXPECT_EQ(search(grid, options, result), Status::ok);
    return result;
}

SearchResult run(const Grid& grid, Algorithm algorithm, Movement movement,
                 Heuristic heuristic = manhattan) {
    return run(grid, {.algorithm = algorithm, .movement = movement, .heuristic = heuristic});
}

// a found path runs from the start to the goal through the grid's own steps, and its metrics
// are those steps' count and costs. anything else has no path.
void expect_consistent(const Grid& grid, Movement movement, const SearchResult& result) {
    if (result.outcome != found) {
        EXPECT_TRUE(result.path.empty());
        EXPECT_EQ(result.path_cost, 0U);
        EXPECT_EQ(result.path_length, 0U);
        return;
    }
    ASSERT_FALSE(result.path.empty());
    EXPECT_EQ(result.path.front(), grid.start());
    EXPECT_EQ(result.path.back(), grid.goal());
    EXPECT_EQ(result.path_length, result.path.size() - 1);
    std::uint64_t cost = 0;
    for (std::size_t i = 1; i < result.path.size(); ++i) {
        const Coord from = result.path[i - 1];
        const Coord to = result.path[i];
        bool stepped = false;
        for (const auto& step : grid.neighbors(from, movement)) {
            if (step.to == to) {
                cost += step.cost;
                stepped = true;
            }
        }
        EXPECT_TRUE(stepped) << "no step from " << from.x << ", " << from.y << " to " << to.x
                             << ", " << to.y;
    }
    EXPECT_EQ(cost, result.path_cost);
    EXPECT_GE(result.compute_time.count(), 0);
}

// each run's expected result on the canonical maps, from cpp/tests/fixtures/runs.txt, which the
// WebAssembly build's tests check too.
TEST(CanonicalSearch, ExpectsEveryRunOnEveryMap) {
    const auto runs = fixtures::read_expected_runs();
    ASSERT_TRUE(runs.has_value()) << "runs.txt can't be read or parsed";
    // three algorithms, A* with both heuristics, under both movements, on eight maps.
    EXPECT_EQ(runs->size(), 4U * 2U * (fixtures::map_names.size() + 1));
}

class CanonicalSearch : public testing::TestWithParam<fixtures::ExpectedRun> {};

TEST_P(CanonicalSearch, ReturnsTheExpectedResultAndTrace) {
    const fixtures::ExpectedRun& want = GetParam();
    const Grid grid = load(want.map);
    const SearchResult result = run(grid, {.algorithm = want.algorithm,
                                           .movement = want.movement,
                                           .heuristic = want.heuristic,
                                           .record_trace = true});
    EXPECT_EQ(result.outcome, want.outcome) << pathfinding::to_string(result.outcome);
    EXPECT_EQ(result.path_cost, want.cost);
    EXPECT_EQ(result.path_length, want.length);
    EXPECT_EQ(result.expanded, want.expanded);
    EXPECT_EQ(result.trace.size(), want.events);
    EXPECT_EQ(pathfinding::fingerprint(result.trace), want.trace);
    expect_consistent(grid, want.movement, result);
}

INSTANTIATE_TEST_SUITE_P(Maps, CanonicalSearch, testing::ValuesIn(fixtures::expected_runs()),
                         [](const testing::TestParamInfo<fixtures::ExpectedRun>& entry) {
                             const fixtures::ExpectedRun& e = entry.param;
                             std::string name(e.map);
                             name += "_" + std::string(pathfinding::to_string(e.algorithm));
                             name += e.movement == four ? "_4way" : "_8way";
                             if (e.algorithm == a_star) {
                                 name += "_" + std::string(pathfinding::to_string(e.heuristic));
                             }
                             return name;
                         });

// the canonical maps and seeded ones of the default grid's size, with and without terrain.
std::vector<Grid> agreement_maps() {
    std::vector<Grid> maps;
    for (const std::string_view name : fixtures::map_names) {
        maps.push_back(load(name));
    }
    maps.push_back(load("large"));
    for (std::uint64_t seed = 1; seed <= 30; ++seed) {
        for (const auto& [walls, weighted] :
             {std::pair{20, 0}, std::pair{30, 25}, std::pair{10, 60}}) {
            Grid grid;
            EXPECT_EQ(generate({.extent = {40, 30},
                                .seed = seed,
                                .wall_percent = walls,
                                .weighted_percent = weighted},
                               grid),
                      Status::ok);
            maps.push_back(grid);
        }
    }
    return maps;
}

TEST(MinimumCost, DijkstraAndAStarAgreeWhereverTheHeuristicIsAdmissible) {
    std::size_t compared = 0;
    for (const Grid& grid : agreement_maps()) {
        for (const Movement movement : {four, eight}) {
            const SearchResult minimum = run(grid, dijkstra, movement);
            expect_consistent(grid, movement, minimum);
            for (const Heuristic heuristic : {manhattan, octile}) {
                const SearchResult guided = run(grid, a_star, movement, heuristic);
                expect_consistent(grid, movement, guided);
                EXPECT_EQ(guided.outcome, minimum.outcome);
                if (pathfinding::is_admissible(heuristic, movement)) {
                    EXPECT_EQ(guided.path_cost, minimum.path_cost);
                    EXPECT_LE(guided.expanded, minimum.expanded);
                    ++compared;
                } else {
                    EXPECT_GE(guided.path_cost, minimum.path_cost);
                }
            }
            // BFS finds a path wherever one is, with the fewest steps, at any cost.
            const SearchResult fewest = run(grid, bfs, movement);
            expect_consistent(grid, movement, fewest);
            EXPECT_EQ(fewest.outcome, minimum.outcome);
            EXPECT_GE(fewest.path_cost, minimum.path_cost);
            EXPECT_LE(fewest.path_length, minimum.path_length);
        }
    }
    EXPECT_EQ(compared, (7 + 1 + 90) * 3U);
}

TEST(MinimumCost, BfsMatchesDijkstraOnUniform4WayGrids) {
    for (const std::string_view name : {"open", "walls", "blocked", "tiny"}) {
        const Grid grid = load(name);
        EXPECT_EQ(run(grid, bfs, four).path_cost, run(grid, dijkstra, four).path_cost) << name;
    }
}

TEST(NegativeWeights, AreRejectedAndNeverSearched) {
    Grid grid = load("weighted");
    const Grid before = grid;
    const SearchResult first = run(grid, dijkstra, four);
    for (const std::int32_t weight : {-1, -9, 0, std::numeric_limits<std::int32_t>::min()}) {
        EXPECT_EQ(grid.set_weight({4, 4}, weight), Status::invalid_weight) << weight;
    }
    EXPECT_EQ(grid, before);
    const SearchResult second = run(grid, dijkstra, four);
    EXPECT_EQ(second.path, first.path);
    EXPECT_EQ(second.path_cost, 11000U);
    // and every cell the grid hands out has a weight of at least 1, walls aside.
    for (const std::uint8_t cell : grid.cells()) {
        EXPECT_TRUE(cell == 0 || cell >= pathfinding::min_weight);
    }
}

TEST(Cancel, BeforeTheFirstExpansionReportsCancelledWithNothingExpanded) {
    const Grid grid = load("open");
    for (const Algorithm algorithm : {bfs, dijkstra, a_star}) {
        const SearchResult result =
            run(grid, {.algorithm = algorithm, .movement = eight, .cancel = [] { return true; }});
        EXPECT_EQ(result.outcome, Outcome::cancelled) << pathfinding::to_string(algorithm);
        EXPECT_EQ(result.expanded, 0U);
        expect_consistent(grid, eight, result);
    }
}

TEST(Cancel, IsPolledOnceBeforeEachExpansion) {
    const Grid grid = load("large");
    for (const Algorithm algorithm : {bfs, dijkstra, a_star}) {
        std::uint32_t polls = 0;
        const SearchResult whole =
            run(grid, {.algorithm = algorithm, .movement = four, .cancel = [&polls] {
                           ++polls;
                           return false;
                       }});
        EXPECT_EQ(whole.outcome, found);
        EXPECT_EQ(polls, whole.expanded);

        // stopped on its 1000th poll, after 999 expansions.
        polls = 0;
        const SearchResult stopped =
            run(grid, {.algorithm = algorithm, .movement = four, .cancel = [&polls] {
                           ++polls;
                           return polls == 1000;
                       }});
        EXPECT_EQ(stopped.outcome, Outcome::cancelled) << pathfinding::to_string(algorithm);
        EXPECT_EQ(stopped.expanded, 999U);
        expect_consistent(grid, four, stopped);
    }
}

TEST(Options, OutOfRangeValuesAreRejectedAndLeaveTheResultUnchanged) {
    const Grid grid = load("open");
    const std::array<SearchOptions, 3> invalid{{
        {.algorithm = static_cast<Algorithm>(3)},
        {.movement = static_cast<Movement>(2)},
        {.heuristic = static_cast<Heuristic>(2)},
    }};
    for (const SearchOptions& options : invalid) {
        EXPECT_FALSE(pathfinding::is_valid(options));
        SearchResult result;
        result.expanded = 77;
        EXPECT_EQ(search(grid, options, result), Status::invalid_option);
        EXPECT_EQ(result.expanded, 77U);
        EXPECT_TRUE(result.path.empty());
    }
}

TEST(Options, OnlyAStarReadsTheHeuristic) {
    const Grid grid = load("large");
    for (const Algorithm algorithm : {bfs, dijkstra}) {
        const SearchResult a = run(grid, algorithm, eight, manhattan);
        const SearchResult b = run(grid, algorithm, eight, octile);
        EXPECT_EQ(a.path, b.path);
        EXPECT_EQ(a.expanded, b.expanded);
    }
}

TEST(Repeatability, TheSameSearchGivesTheSameResultTwice) {
    const Grid grid = load("large");
    for (const Algorithm algorithm : {bfs, dijkstra, a_star}) {
        for (const Movement movement : {four, eight}) {
            const SearchResult first = run(grid, algorithm, movement);
            const SearchResult second = run(grid, algorithm, movement);
            EXPECT_EQ(first.outcome, second.outcome);
            EXPECT_EQ(first.path, second.path);
            EXPECT_EQ(first.path_cost, second.path_cost);
            EXPECT_EQ(first.expanded, second.expanded);
        }
    }
}

TEST(Metrics, ComputeTimeIsMeasured) {
    // the large map's search takes well over the clock's tick on every platform.
    const SearchResult result = run(load("large"), dijkstra, four);
    EXPECT_GT(result.compute_time.count(), 0);
}

TEST(Heuristics, EstimateInStepCosts) {
    using pathfinding::estimate;
    EXPECT_EQ(estimate(manhattan, {0, 0}, {3, 4}), 7000U);
    EXPECT_EQ(estimate(manhattan, {3, 4}, {0, 0}), 7000U);
    EXPECT_EQ(estimate(octile, {0, 0}, {3, 4}), 3U * 1414 + 1000);
    EXPECT_EQ(estimate(octile, {5, 1}, {0, 1}), 5000U);
    EXPECT_EQ(estimate(octile, {2, 2}, {2, 2}), 0U);
    EXPECT_EQ(estimate(manhattan, {0, 0}, {255, 255}), 510000U);
}

TEST(Heuristics, AdmissibleUnlessManhattanUnder8Way) {
    using pathfinding::default_heuristic;
    using pathfinding::is_admissible;
    EXPECT_TRUE(is_admissible(manhattan, four));
    EXPECT_TRUE(is_admissible(octile, four));
    EXPECT_TRUE(is_admissible(octile, eight));
    EXPECT_FALSE(is_admissible(manhattan, eight));
    EXPECT_EQ(default_heuristic(four), manhattan);
    EXPECT_EQ(default_heuristic(eight), octile);
}

TEST(Names, AsTheEnumsSpellThem) {
    using pathfinding::to_string;
    EXPECT_EQ(to_string(bfs), "bfs");
    EXPECT_EQ(to_string(dijkstra), "dijkstra");
    EXPECT_EQ(to_string(a_star), "a_star");
    EXPECT_EQ(to_string(manhattan), "manhattan");
    EXPECT_EQ(to_string(octile), "octile");
    EXPECT_EQ(to_string(found), "found");
    EXPECT_EQ(to_string(unreachable), "unreachable");
    EXPECT_EQ(to_string(Outcome::cancelled), "cancelled");
    EXPECT_EQ(to_string(static_cast<Outcome>(9)), "unknown");
}

} // namespace
