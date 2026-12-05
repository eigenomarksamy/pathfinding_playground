#include "pathfinding/generate.hpp"
#include "pathfinding/grid.hpp"
#include "pathfinding/search.hpp"
#include "pathfinding/status.hpp"
#include "pathfinding/trace.hpp"

#include <gtest/gtest.h>

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <string_view>
#include <vector>

#include "fixtures.hpp"

namespace {

namespace fixtures = pathfinding::fixtures;
using pathfinding::Algorithm;
using pathfinding::event_cell;
using pathfinding::event_kind;
using pathfinding::EventKind;
using pathfinding::fingerprint;
using pathfinding::generate;
using pathfinding::Generation;
using pathfinding::Grid;
using pathfinding::Heuristic;
using pathfinding::Movement;
using pathfinding::Outcome;
using pathfinding::pack_event;
using pathfinding::search;
using pathfinding::SearchOptions;
using pathfinding::SearchResult;
using pathfinding::Status;
using pathfinding::Trace;

constexpr EventKind opened = EventKind::opened;
constexpr EventKind expanded = EventKind::expanded;

SearchResult run(const Grid& grid, const SearchOptions& options) {
    SearchResult result;
    EXPECT_EQ(search(grid, options, result), Status::ok);
    return result;
}

// every combination the app can ask for: three algorithms, A* with both heuristics, and both
// movements.
std::vector<SearchOptions> every_option() {
    std::vector<SearchOptions> options;
    for (const Movement movement : {Movement::four_way, Movement::eight_way}) {
        for (const Algorithm algorithm : {Algorithm::bfs, Algorithm::dijkstra}) {
            options.push_back({.algorithm = algorithm, .movement = movement, .record_trace = true});
        }
        for (const Heuristic heuristic : {Heuristic::manhattan, Heuristic::octile}) {
            options.push_back({.algorithm = Algorithm::a_star,
                               .movement = movement,
                               .heuristic = heuristic,
                               .record_trace = true});
        }
    }
    return options;
}

// what every trace holds: it opens the start first, opens a cell before expanding it, never
// touches a wall, expands each cell at most once and `expanded` cells in all, and a found run
// ends by expanding the goal.
void expect_well_formed(const Grid& grid, const SearchResult& result) {
    const Trace& trace = result.trace;
    ASSERT_FALSE(trace.empty());
    EXPECT_EQ(trace.front(), pack_event(opened, grid.index(grid.start())));
    std::vector<std::uint8_t> was_opened(grid.cell_count(), 0);
    std::vector<std::uint8_t> was_expanded(grid.cell_count(), 0);
    std::uint32_t expansions = 0;
    for (const pathfinding::TraceEvent event : trace) {
        const std::size_t cell = event_cell(event);
        ASSERT_LT(cell, grid.cell_count());
        EXPECT_FALSE(grid.is_wall(grid.coord(cell)));
        EXPECT_EQ(was_expanded[cell], 0) << "an event on cell " << cell << " after it settled";
        if (event_kind(event) == opened) {
            was_opened[cell] = 1;
        } else {
            ASSERT_EQ(event_kind(event), expanded);
            EXPECT_EQ(was_opened[cell], 1) << "cell " << cell << " expanded before it opened";
            was_expanded[cell] = 1;
            ++expansions;
        }
    }
    EXPECT_EQ(expansions, result.expanded);
    if (result.outcome == Outcome::found) {
        EXPECT_EQ(trace.back(), pack_event(expanded, grid.index(grid.goal())));
    }
}

TEST(TraceEvents, PackTheKindAndTheCellIntoThirtyTwoBits) {
    EXPECT_EQ(pack_event(opened, 0), 0x00000000U);
    EXPECT_EQ(pack_event(expanded, 0), 0x01000000U);
    const std::size_t last = (pathfinding::max_side * pathfinding::max_side) - 1;
    EXPECT_EQ(pack_event(expanded, last), 0x0100FFFFU);
    for (const EventKind kind : {opened, expanded}) {
        for (const std::size_t cell : {std::size_t{0}, std::size_t{1}, std::size_t{4097}, last}) {
            EXPECT_EQ(event_kind(pack_event(kind, cell)), kind);
            EXPECT_EQ(event_cell(pack_event(kind, cell)), cell);
        }
    }
}

TEST(TraceEvents, HaveStableValuesAndNames) {
    EXPECT_EQ(static_cast<int>(opened), 0);
    EXPECT_EQ(static_cast<int>(expanded), 1);
    EXPECT_EQ(pathfinding::to_string(opened), "opened");
    EXPECT_EQ(pathfinding::to_string(expanded), "expanded");
    EXPECT_EQ(pathfinding::to_string(static_cast<EventKind>(7)), "unknown");
}

TEST(TraceFingerprint, IsPinned) {
    // FNV-1a's offset basis for no events, and each event's bytes little-endian.
    EXPECT_EQ(fingerprint(Trace{}), 0xcbf29ce484222325ULL);
    EXPECT_EQ(fingerprint(Trace{0x00000000U, 0x01000000U}), 0xa8c7f732281a3812ULL);
    EXPECT_EQ(fingerprint(Trace{0x0000FFFFU, 0x0100FFFFU}), 0xd4bbd78da62ccb3eULL);
}

TEST(TraceFingerprint, ChangesWithTheOrderOfTheEvents) {
    EXPECT_NE(fingerprint(Trace{1U, 2U}), fingerprint(Trace{2U, 1U}));
}

TEST(Trace, IsRecordedOnlyWhenAskedFor) {
    const Grid grid = fixtures::load_map("walls").value_or(Grid{});
    const SearchResult plain = run(grid, {.algorithm = Algorithm::dijkstra});
    EXPECT_TRUE(plain.trace.empty());
    const SearchResult traced = run(grid, {.algorithm = Algorithm::dijkstra, .record_trace = true});
    EXPECT_FALSE(traced.trace.empty());
    // and recording it changes nothing else.
    EXPECT_EQ(traced.outcome, plain.outcome);
    EXPECT_EQ(traced.path, plain.path);
    EXPECT_EQ(traced.path_cost, plain.path_cost);
    EXPECT_EQ(traced.expanded, plain.expanded);
}

TEST(Trace, IsWellFormedOnEveryCanonicalMap) {
    std::vector<std::string_view> names(fixtures::map_names.begin(), fixtures::map_names.end());
    names.emplace_back("large");
    for (const std::string_view name : names) {
        const std::optional<Grid> grid = fixtures::load_map(name);
        ASSERT_TRUE(grid.has_value()) << name;
        for (const SearchOptions& options : every_option()) {
            SCOPED_TRACE(testing::Message()
                         << name << " " << pathfinding::to_string(options.algorithm));
            expect_well_formed(*grid, run(*grid, options));
        }
    }
}

// M9's first done-when: the same seed, input and algorithm yield an identical search trace.
TEST(Trace, TheSameSeedInputAndAlgorithmYieldTheSameTrace) {
    std::size_t compared = 0;
    for (std::uint64_t seed = 1; seed <= 20; ++seed) {
        const Generation generation{
            .extent = {40, 30}, .seed = seed, .wall_percent = 25, .weighted_percent = 20};
        // two grids, generated apart, each searched apart.
        Grid first;
        Grid second;
        ASSERT_EQ(generate(generation, first), Status::ok);
        ASSERT_EQ(generate(generation, second), Status::ok);
        for (const SearchOptions& options : every_option()) {
            const SearchResult a = run(first, options);
            const SearchResult b = run(second, options);
            EXPECT_EQ(a.trace, b.trace) << "seed " << seed;
            EXPECT_EQ(a.path, b.path);
            expect_well_formed(first, a);
            ++compared;
        }
    }
    EXPECT_EQ(compared, 20U * 8U);
}

TEST(Trace, DiffersBetweenAlgorithmsWhereTheirSearchesDo) {
    const Grid grid = fixtures::load_map("weighted").value_or(Grid{});
    const SearchResult bfs = run(grid, {.algorithm = Algorithm::bfs, .record_trace = true});
    const SearchResult dijkstra =
        run(grid, {.algorithm = Algorithm::dijkstra, .record_trace = true});
    const SearchResult a_star = run(grid, {.algorithm = Algorithm::a_star, .record_trace = true});
    EXPECT_NE(bfs.trace, dijkstra.trace);
    EXPECT_NE(dijkstra.trace, a_star.trace);
}

TEST(Trace, OfACancelledRunEndsWhereItStopped) {
    const Grid grid = fixtures::load_map("large").value_or(Grid{});
    for (const Algorithm algorithm : {Algorithm::bfs, Algorithm::dijkstra, Algorithm::a_star}) {
        std::uint32_t polls = 0;
        const SearchResult stopped =
            run(grid, {.algorithm = algorithm, .record_trace = true, .cancel = [&polls] {
                           ++polls;
                           return polls == 1000;
                       }});
        ASSERT_EQ(stopped.outcome, Outcome::cancelled);
        expect_well_formed(grid, stopped);
        // its events are the whole run's first ones, up to the expansion that didn't happen.
        const SearchResult whole = run(grid, {.algorithm = algorithm, .record_trace = true});
        ASSERT_LT(stopped.trace.size(), whole.trace.size());
        EXPECT_TRUE(std::equal(stopped.trace.begin(), stopped.trace.end(), whole.trace.begin()));
        EXPECT_EQ(event_kind(whole.trace[stopped.trace.size()]), expanded);
    }
}

TEST(Trace, StartEqualToGoalOpensAndExpandsOneCell) {
    const Grid grid = fixtures::load_map("start_is_goal").value_or(Grid{});
    const std::size_t cell = grid.index(grid.start());
    const SearchResult result = run(grid, {.algorithm = Algorithm::a_star, .record_trace = true});
    EXPECT_EQ(result.trace, (Trace{pack_event(opened, cell), pack_event(expanded, cell)}));
}

} // namespace
