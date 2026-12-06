"""The `checks` workflow runs only when a change could alter behaviour.

The repository is private on GitHub's free plan, so every run spends from a monthly allowance of
Actions minutes and one full run takes about 25 of them. These tests pin when the workflow runs,
never what it checks: documentation-only changes skip it, a newer push cancels the older run, and a
pull request from this repository does not repeat the run its branch pushes already made.

No YAML library is installed, so the file is read with a small reader for the block-style subset
the trigger and concurrency sections use; it fails on anything else rather than guessing.
"""

import re
from pathlib import Path

import pytest

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "checks.yml"

DOCS_ONLY = [
    "**.md",
    "design/mockup-generators/**",
    "design/share-image.html",
    ".claude/**",
    "handoffs/**",
]


def _top_level_section(name):
    """The lines under a column-0 `name:` key, up to the next column-0 key."""
    lines = WORKFLOW.read_text().splitlines()
    start = next(i for i, line in enumerate(lines) if line.rstrip() == f"{name}:")
    body = []
    for line in lines[start + 1 :]:
        if line and not line[0].isspace() and not line.startswith("#"):
            break
        body.append(line)
    return body


def _unquote(value):
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
        return value[1:-1]
    return value


def _read_block(lines):
    """Nested mappings and lists of plain scalars; an empty key reads as None."""
    entries = []
    for line in lines:
        stripped = line.split(" #", 1)[0].rstrip() if not line.lstrip().startswith("#") else ""
        if stripped:
            entries.append((len(stripped) - len(stripped.lstrip()), stripped.strip()))

    def parse(pos, indent):
        if entries[pos][1].startswith("- "):
            items = []
            while pos < len(entries) and entries[pos][0] == indent and entries[pos][1].startswith("- "):
                item = entries[pos][1][2:].strip()
                assert ":" not in item or item.startswith(("'", '"')), f"unsupported list item: {item}"
                items.append(_unquote(item))
                pos += 1
            return items, pos
        mapping = {}
        while pos < len(entries) and entries[pos][0] == indent:
            key, _, value = entries[pos][1].partition(":")
            assert not key.startswith("- "), f"unsupported line: {entries[pos][1]}"
            pos += 1
            if value.strip():
                mapping[key] = _unquote(value.strip())
            elif pos < len(entries) and entries[pos][0] > indent:
                mapping[key], pos = parse(pos, entries[pos][0])
            else:
                mapping[key] = None
        return mapping, pos

    result, end = parse(0, entries[0][0])
    assert end == len(entries), f"unread line: {entries[end][1]}"
    return result


def _job_keys(job):
    """The plain `key: value` lines directly under `jobs.<job>`."""
    lines = _top_level_section("jobs")
    start = lines.index(f"  {job}:")
    keys = {}
    for line in lines[start + 1 :]:
        if re.match(r"^ {0,2}\S", line):
            break
        match = re.match(r"^    ([\w-]+):\s*(\S.*)$", line)
        if match:
            keys[match.group(1)] = match.group(2)
    return keys


def _github_glob(pattern):
    """GitHub's filter globs: `**` crosses folders, `*` stays inside one."""
    out = ""
    for token in re.split(r"(\*\*|\*)", pattern):
        out += {"**": ".*", "*": "[^/]*"}.get(token, re.escape(token))
    return re.compile(out + r"\Z")


def _skipped(changed_files, ignore):
    """A path-ignored run is skipped only when every changed file matches an ignore pattern."""
    patterns = [_github_glob(p) for p in ignore]
    return all(any(p.match(path) for p in patterns) for path in changed_files)


def test_push_pull_request_and_manual_start_are_the_only_triggers():
    triggers = _read_block(_top_level_section("on"))

    assert set(triggers) == {"push", "pull_request", "workflow_dispatch"}
    # A manual start always runs the checks in full.
    assert triggers["workflow_dispatch"] is None


@pytest.mark.parametrize("event", ["push", "pull_request"])
def test_only_documentation_paths_are_ignored(event):
    filters = _read_block(_top_level_section("on"))[event]

    # Any other filter (branches, paths) would skip runs that change behaviour.
    assert filters == {"paths-ignore": DOCS_ONLY}


@pytest.mark.parametrize(
    ("changed", "skipped"),
    [
        (["README.md"], True),
        (["web/README.md", "data/minutes-shift.md"], True),
        (["design/mockup/site.css"], False),
        (["design/mockup/player.html"], False),
        (["design/mockup-generators/a.py", "design/share-image.html"], True),
        (["design/team-card/team-card-maker.html"], False),
        ([".claude/workflows/task-loop.js", "handoffs/note.txt"], True),
        (["README.md", "src/elfantasy/site_data.py"], False),
        (["data/players.json"], False),
        (["schemas/site-data/players.schema.json"], False),
        ([".github/workflows/checks.yml"], False),
        (["pyproject.toml"], False),
        (["web/src/app/page.tsx"], False),
        (["tests/test_checks_workflow.py"], False),
        (["handoffs.md.txt"], False),
    ],
)
def test_a_change_skips_the_checks_only_when_every_file_is_documentation(changed, skipped):
    filters = _read_block(_top_level_section("on"))["push"]

    assert _skipped(changed, filters["paths-ignore"]) is skipped


def test_a_newer_push_cancels_the_older_run_of_the_same_event_and_branch():
    concurrency = _read_block(_top_level_section("concurrency"))

    group = concurrency["group"]
    for part in ("github.workflow", "github.event_name", "github.ref"):
        assert part in group
    assert concurrency["cancel-in-progress"] == "true"


def test_a_pull_request_from_this_repository_reuses_its_push_run():
    condition = _job_keys("checks")["if"]

    assert condition == (
        "github.event_name != 'pull_request' || "
        "github.event.pull_request.head.repo.full_name != github.repository"
    )


def test_no_file_a_site_test_reads_from_design_is_skipped():
    filters = _read_block(_top_level_section("on"))["push"]["paths-ignore"]
    tests_dir = WORKFLOW.parents[2] / "web" / "tests"
    read = {
        match
        for path in tests_dir.rglob("*.ts*")
        for match in re.findall(r"design/[\w./-]+\.(?:css|html)", path.read_text())
    }

    assert read
    assert [name for name in sorted(read) if _skipped([name], filters)] == []
