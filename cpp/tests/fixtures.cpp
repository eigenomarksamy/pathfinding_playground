#include "fixtures.hpp"

#include "pathfinding/map_text.hpp"
#include "pathfinding/status.hpp"

#include <filesystem>
#include <fstream>
#include <ios>
#include <iterator>
#include <optional>
#include <sstream>
#include <string>
#include <string_view>
#include <vector>

namespace pathfinding::fixtures {

namespace {

// a file under cpp/tests/fixtures/, read as binary, so the text reaches its parser as the file
// holds it, line endings included.
std::optional<std::string> read_fixture(const std::filesystem::path& relative) {
    const std::filesystem::path path = std::filesystem::path(PATHFINDING_FIXTURES_DIR) / relative;
    std::ifstream file(path, std::ios::binary);
    if (!file) {
        return std::nullopt;
    }
    std::string text{std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>()};
    if (file.bad()) {
        return std::nullopt;
    }
    return text;
}

// the value whose name, as to_string spells it, is `name`.
template <typename Enum, std::size_t Count>
std::optional<Enum> by_name(std::string_view name, const std::array<Enum, Count>& values) {
    for (const Enum value : values) {
        if (to_string(value) == name) {
            return value;
        }
    }
    return std::nullopt;
}

std::optional<Movement> movement_by_name(std::string_view name) {
    if (name == "four_way") {
        return Movement::four_way;
    }
    if (name == "eight_way") {
        return Movement::eight_way;
    }
    return std::nullopt;
}

std::optional<ExpectedRun> parse_run(const std::string& line) {
    std::istringstream fields(line);
    std::string algorithm;
    std::string movement;
    std::string heuristic;
    std::string outcome;
    std::string trace;
    ExpectedRun run;
    fields >> run.map >> algorithm >> movement >> heuristic >> outcome >> run.cost >> run.length >>
        run.expanded >> run.events >> trace;
    std::string rest;
    if (fields.fail() || (fields >> rest)) {
        return std::nullopt;
    }
    const auto a =
        by_name(algorithm, std::array{Algorithm::bfs, Algorithm::dijkstra, Algorithm::a_star});
    const auto m = movement_by_name(movement);
    const auto h = by_name(heuristic, std::array{Heuristic::manhattan, Heuristic::octile});
    const auto o =
        by_name(outcome, std::array{Outcome::found, Outcome::unreachable, Outcome::cancelled});
    if (!a || !m || !h || !o || trace.size() != 16) {
        return std::nullopt;
    }
    run.algorithm = *a;
    run.movement = *m;
    run.heuristic = *h;
    run.outcome = *o;
    std::istringstream hex(trace);
    hex >> std::hex >> run.trace;
    if (hex.fail()) {
        return std::nullopt;
    }
    return run;
}

} // namespace

std::optional<std::string> read_map_text(std::string_view name) {
    return read_fixture(std::filesystem::path("maps") / (std::string(name) + ".txt"));
}

std::optional<Grid> load_map(std::string_view name) {
    Grid grid;
    if (name == "large") {
        if (generate(large_map, grid) != Status::ok) {
            return std::nullopt;
        }
        return grid;
    }
    const std::optional<std::string> text = read_map_text(name);
    if (!text || parse_map(*text, grid).status != Status::ok) {
        return std::nullopt;
    }
    return grid;
}

std::optional<std::vector<ExpectedRun>> read_expected_runs() {
    const std::optional<std::string> text = read_fixture("runs.txt");
    if (!text) {
        return std::nullopt;
    }
    std::vector<ExpectedRun> runs;
    std::istringstream lines(*text);
    std::string line;
    while (std::getline(lines, line)) {
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        if (line.empty() || line.front() == '#') {
            continue;
        }
        const std::optional<ExpectedRun> run = parse_run(line);
        if (!run) {
            return std::nullopt;
        }
        runs.push_back(*run);
    }
    return runs;
}

std::vector<ExpectedRun> expected_runs() {
    return read_expected_runs().value_or(std::vector<ExpectedRun>{});
}

} // namespace pathfinding::fixtures
