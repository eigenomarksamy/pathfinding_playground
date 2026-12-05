// the engine's interface to JavaScript. it stays small and batched: a grid crosses as one
// Uint8Array, a search's path as one Uint32Array, and its trace in batches of at most
// trace_batch_size events, never one call per cell or per explored node. every value handed
// over is a copy JavaScript owns. web/src/engine/engine.ts is the typed adapter over it, and
// docs/architecture.md, under "the boundary", states the interface.
#include "pathfinding/generate.hpp"
#include "pathfinding/grid.hpp"
#include "pathfinding/map_text.hpp"
#include "pathfinding/probe.hpp"
#include "pathfinding/search.hpp"
#include "pathfinding/status.hpp"
#include "pathfinding/trace.hpp"
#include "pathfinding/version.hpp"

#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <algorithm>
#include <chrono>
#include <cstddef>
#include <cstdint>
#include <string>
#include <utility>
#include <vector>

namespace {

namespace probe = pathfinding::probe;
using emscripten::val;
using pathfinding::Coord;
using pathfinding::Extent;
using pathfinding::Grid;
using pathfinding::Status;

// the most trace events one call hands over: 64 KiB.
constexpr std::uint32_t trace_batch_size = 16384;

// a copy of `values` in a typed array JavaScript owns, so no later call can change it.
template <typename T> val copy_out(const std::vector<T>& values) {
    const auto view = emscripten::typed_memory_view(values.size(), values.data());
    if constexpr (sizeof(T) == 1) {
        return val::global("Uint8Array").new_(view);
    } else {
        return val::global("Uint32Array").new_(view);
    }
}

// the bootstrap's probe, which the app draws until M10 brings the grid to it.
struct BandsResult {
    probe::Status status = probe::Status::ok;
    val cells = val::null(); // a Uint8Array the caller owns, or null
};

std::string engine_version() {
    return std::string(pathfinding::engine_version());
}

BandsResult bands(std::int32_t width, std::int32_t height, std::uint32_t phase) {
    const probe::Extent extent{.width = width, .height = height};
    if (!probe::is_valid(extent)) {
        return {probe::Status::invalid_size, val::null()};
    }
    // reused between calls, so a frame allocates only when the extent grows.
    static std::vector<std::uint8_t> buffer;
    buffer.resize(probe::cell_count(extent));
    const probe::Status status = probe::fill_bands(extent, phase, buffer);
    if (status != probe::Status::ok) {
        return {status, val::null()};
    }
    return {status, copy_out(buffer)};
}

// a grid, as parse_map and generate_map hand it over: its cells row by row, one byte each, 0 for
// a wall and the weight otherwise. on an error, `cells` is null, and for map text `at` is where
// the error was found.
struct GridReply {
    Status status = Status::ok;
    Coord at;
    Extent extent;
    Coord start;
    Coord goal;
    val cells = val::null();
};

GridReply grid_error(Status status, Coord at = {}) {
    GridReply reply;
    reply.status = status;
    reply.at = at;
    return reply;
}

GridReply grid_reply(const Grid& grid) {
    const auto cells = grid.cells();
    return {.status = Status::ok,
            .at = {},
            .extent = grid.extent(),
            .start = grid.start(),
            .goal = grid.goal(),
            .cells = copy_out(std::vector<std::uint8_t>(cells.begin(), cells.end()))};
}

GridReply parse_map(const std::string& text) {
    Grid grid;
    const pathfinding::MapParse parse = pathfinding::parse_map(text, grid);
    if (parse.status != Status::ok) {
        return grid_error(parse.status, parse.at);
    }
    return grid_reply(grid);
}

GridReply generate_map(Extent extent, std::uint64_t seed, std::int32_t wall_percent,
                       std::int32_t weighted_percent) {
    Grid grid;
    const Status status = pathfinding::generate({.extent = extent,
                                                 .seed = seed,
                                                 .wall_percent = wall_percent,
                                                 .weighted_percent = weighted_percent},
                                                grid);
    if (status != Status::ok) {
        return grid_error(status);
    }
    return grid_reply(grid);
}

// a search's result. `path` is the path's cells' indices, the start first, a Uint32Array, or
// null on an error. the trace stays in the module until the next search, and trace_batch hands
// it over: `trace_length` says how many events it holds.
struct SearchReply {
    Status status = Status::ok;
    pathfinding::Outcome outcome = pathfinding::Outcome::unreachable;
    double path_cost = 0;
    std::uint32_t path_length = 0;
    std::uint32_t expanded = 0;
    double compute_time_ms = 0;
    val path = val::null();
    std::uint32_t trace_length = 0;
};

SearchReply search_error(Status status) {
    SearchReply reply;
    reply.status = status;
    return reply;
}

// the last search's trace. one search at a time: the module is single-threaded, and the adapter
// reads every batch before it returns.
pathfinding::Trace& last_trace() {
    static pathfinding::Trace trace;
    return trace;
}

// searches the grid `cells` describes, recording its trace. a nonzero `expansion_limit` stops
// the run, as cancelled, before it expands more cells than that.
SearchReply search(Extent extent, const val& cells, Coord start, Coord goal,
                   pathfinding::Algorithm algorithm, pathfinding::Movement movement,
                   pathfinding::Heuristic heuristic, std::uint32_t expansion_limit) {
    last_trace().clear();
    if (!pathfinding::is_valid(extent)) {
        return search_error(Status::invalid_size);
    }
    // the length is checked before the copy, so a wrong array is never copied in.
    const std::size_t count =
        static_cast<std::size_t>(extent.width) * static_cast<std::size_t>(extent.height);
    if (!cells.instanceof(val::global("Uint8Array")) ||
        cells["length"].as<std::size_t>() != count) {
        return search_error(Status::wrong_cell_count);
    }
    static Grid grid;
    const std::vector<std::uint8_t> bytes =
        emscripten::convertJSArrayToNumberVector<std::uint8_t>(cells);
    if (const Status status = grid.assign(extent, bytes, start, goal); status != Status::ok) {
        return search_error(status);
    }

    std::uint32_t polls = 0;
    pathfinding::SearchOptions options{
        .algorithm = algorithm, .movement = movement, .heuristic = heuristic, .record_trace = true};
    if (expansion_limit > 0) {
        options.cancel = [&polls, expansion_limit] { return ++polls > expansion_limit; };
    }
    pathfinding::SearchResult result;
    if (const Status status = pathfinding::search(grid, options, result); status != Status::ok) {
        return search_error(status);
    }

    std::vector<std::uint32_t> path(result.path.size());
    std::ranges::transform(result.path, path.begin(),
                           [](Coord at) { return static_cast<std::uint32_t>(grid.index(at)); });
    last_trace() = std::move(result.trace);
    const std::chrono::duration<double, std::milli> time = result.compute_time;
    return {.status = Status::ok,
            .outcome = result.outcome,
            .path_cost = static_cast<double>(result.path_cost),
            .path_length = result.path_length,
            .expanded = result.expanded,
            .compute_time_ms = time.count(),
            .path = copy_out(path),
            .trace_length = static_cast<std::uint32_t>(last_trace().size())};
}

// the last search's events from `offset`, at most trace_batch_size of them, as a Uint32Array:
// each packs its kind in the top 8 bits and its cell's index in the low 24. empty past the end.
val trace_batch(std::uint32_t offset) {
    const pathfinding::Trace& trace = last_trace();
    const std::size_t from = std::min<std::size_t>(offset, trace.size());
    const std::size_t to = std::min<std::size_t>(from + trace_batch_size, trace.size());
    const auto view = emscripten::typed_memory_view(to - from, trace.data() + from);
    return val::global("Uint32Array").new_(view);
}

} // namespace

EMSCRIPTEN_BINDINGS(pathfinding) {
    using namespace emscripten;
    namespace pf = pathfinding;

    enum_<probe::Status>("Status")
        .value("ok", probe::Status::ok)
        .value("invalid_size", probe::Status::invalid_size)
        .value("buffer_too_small", probe::Status::buffer_too_small);
    value_object<BandsResult>("BandsResult")
        .field("status", &BandsResult::status)
        .field("cells", &BandsResult::cells);
    // the grid's limit, which the probe shares.
    static_assert(probe::max_side == pf::max_side);
    constant("maxSide", pf::max_side);
    function("engineVersion", &engine_version);
    function("bands", &bands);

    // the engine's enums cross as their names, which the C++ enums spell.
    enum_<Status>("EngineStatus", enum_value_type::string)
        .value("ok", Status::ok)
        .value("invalid_size", Status::invalid_size)
        .value("out_of_bounds", Status::out_of_bounds)
        .value("invalid_weight", Status::invalid_weight)
        .value("on_wall", Status::on_wall)
        .value("on_start_or_goal", Status::on_start_or_goal)
        .value("invalid_option", Status::invalid_option)
        .value("unknown_symbol", Status::unknown_symbol)
        .value("ragged_rows", Status::ragged_rows)
        .value("missing_start", Status::missing_start)
        .value("missing_goal", Status::missing_goal)
        .value("duplicate_start", Status::duplicate_start)
        .value("duplicate_goal", Status::duplicate_goal)
        .value("wrong_cell_count", Status::wrong_cell_count);
    enum_<pf::Algorithm>("Algorithm", enum_value_type::string)
        .value("bfs", pf::Algorithm::bfs)
        .value("dijkstra", pf::Algorithm::dijkstra)
        .value("a_star", pf::Algorithm::a_star);
    enum_<pf::Movement>("Movement", enum_value_type::string)
        .value("four_way", pf::Movement::four_way)
        .value("eight_way", pf::Movement::eight_way);
    enum_<pf::Heuristic>("Heuristic", enum_value_type::string)
        .value("manhattan", pf::Heuristic::manhattan)
        .value("octile", pf::Heuristic::octile);
    enum_<pf::Outcome>("Outcome", enum_value_type::string)
        .value("found", pf::Outcome::found)
        .value("unreachable", pf::Outcome::unreachable)
        .value("cancelled", pf::Outcome::cancelled);

    value_object<Coord>("Coord").field("x", &Coord::x).field("y", &Coord::y);
    value_object<Extent>("Extent").field("width", &Extent::width).field("height", &Extent::height);
    value_object<GridReply>("GridReply")
        .field("status", &GridReply::status)
        .field("at", &GridReply::at)
        .field("extent", &GridReply::extent)
        .field("start", &GridReply::start)
        .field("goal", &GridReply::goal)
        .field("cells", &GridReply::cells);
    value_object<SearchReply>("SearchReply")
        .field("status", &SearchReply::status)
        .field("outcome", &SearchReply::outcome)
        .field("pathCost", &SearchReply::path_cost)
        .field("pathLength", &SearchReply::path_length)
        .field("expanded", &SearchReply::expanded)
        .field("computeTimeMs", &SearchReply::compute_time_ms)
        .field("path", &SearchReply::path)
        .field("traceLength", &SearchReply::trace_length);

    constant("maxWeight", pf::max_weight);
    constant("traceBatchSize", trace_batch_size);
    function("parseMap", &parse_map);
    function("generateMap", &generate_map);
    function("search", &search);
    function("isAdmissible", &pf::is_admissible);
    function("defaultHeuristic", &pf::default_heuristic);
    function("traceBatch", &trace_batch);
}
