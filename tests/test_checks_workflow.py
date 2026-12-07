"""The `checks` workflow runs only when a change could alter behaviour.

The repository is private on GitHub's free plan, so every run spends from a monthly allowance of
Actions minutes and one full run takes about 40 of them. These tests pin when the workflow runs,
never what it checks: documentation-only changes skip it, a newer push cancels the older run, a
pull request from this repository does not repeat the run its branch pushes already made, a push
runs only the jobs whose files it changed, and a push to main leaves the sample build to the deploy.

No YAML library is installed, so the file is read with a small reader for the block-style subset
the trigger and concurrency sections use; it fails on anything else rather than guessing.
"""

import os
import re
import subprocess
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


def _jobs():
    """The job names directly under `jobs:`."""
    return [m.group(1) for line in _top_level_section("jobs") if (m := re.match(r"^  ([\w-]+):\s*$", line))]


def _job_text(job):
    lines = _top_level_section("jobs")
    start = lines.index(f"  {job}:")
    body = []
    for line in lines[start + 1 :]:
        if re.match(r"^ {0,2}\S", line) and not line.lstrip().startswith("#"):
            break
        body.append(line)
    return "\n".join(body)


def test_a_pull_request_from_this_repository_reuses_its_push_run():
    # The two checking jobs need the changes job, so they are skipped with it.
    assert _job_keys("changes")["if"] == (
        "github.event_name != 'pull_request' || "
        "github.event.pull_request.head.repo.full_name != github.repository"
    )


def test_each_checking_job_runs_only_when_the_changes_job_says_so():
    for job in ("python", "site"):
        assert _job_keys(job)["needs"] == "changes"
        assert _job_keys(job)["if"] == f"needs.changes.outputs.{job} == 'true'"
    outputs = _job_text("changes")
    assert "      python: ${{ steps.decide.outputs.python }}" in outputs
    assert "      site: ${{ steps.decide.outputs.site }}" in outputs


def test_the_python_tests_and_the_site_checks_run_side_by_side_each_with_its_own_time_limit():
    # One job ran out of its 30 minutes on GitHub: the Python tests take about 12 of them before
    # the site's checks and build even start. A cancelled run never starts a deploy. Neither
    # checking job waits for the other, and there is no third one.
    assert _jobs() == ["changes", "python", "site"]
    assert _job_keys("changes")["timeout-minutes"] == "5"
    for job in ("python", "site"):
        assert _job_keys(job)["timeout-minutes"] == "40"
    python, site = _job_text("python"), _job_text("site")
    assert "python -m pytest -q" in python and "pnpm" not in python
    for command in ("pnpm --dir web typecheck", "pnpm --dir web test", "pnpm --dir web build"):
        assert command in site
    assert "pytest" not in site


def test_the_jobs_only_read_the_repository_and_get_no_secret():
    assert _read_block(_top_level_section("permissions")) == {"contents": "read"}
    text = WORKFLOW.read_text()
    assert "secrets." not in text
    assert text.count("persist-credentials: false") == 3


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


CHECKOUT = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1"


def test_the_changes_job_uses_no_action_but_the_pinned_checkout():
    uses = re.findall(r"uses: (\S+)", _job_text("changes"))

    assert uses == [CHECKOUT]
    # The same pinned checkout as the other two jobs.
    assert _job_text("python").count(CHECKOUT) == 1 and _job_text("site").count(CHECKOUT) == 1


def _changes_step():
    """The changes job's last step: its `env` lines and its `run` script, dedented."""
    lines = _job_text("changes").splitlines()
    env_at = lines.index("        env:")
    run_at = lines.index("        run: |")
    env = {}
    for line in lines[env_at + 1 : run_at]:
        match = re.match(r"^          ([A-Z_]+): (.+)$", line)
        if match:
            env[match.group(1)] = match.group(2)
    script = [line[10:] for line in lines[run_at + 1 :] if not line.strip() or line.startswith(" " * 10)]
    return env, "\n".join(script) + "\n"


def test_the_changes_step_reads_the_push_from_the_event():
    env, _ = _changes_step()

    assert env == {
        "EVENT": "${{ github.event_name }}",
        "FORCED": "${{ github.event.forced }}",
        "BEFORE": "${{ github.event.before }}",
        "AFTER": "${{ github.sha }}",
        "GIT_NO_LAZY_FETCH": '"1"',
    }


def _git(repo, *args):
    return subprocess.run(
        ["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", *args],
        check=True, capture_output=True, text=True,
    ).stdout.strip()


def _decide(tmp_path, changed, event="push", forced="false", before=None):
    """Runs the changes step, as GitHub runs it, on a push that changes the given files."""
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-q")
    (repo / "start.txt").write_text("start\n")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "start")
    first = _git(repo, "rev-parse", "HEAD")
    for name in changed:
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text("changed\n")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "--allow-empty", "-m", "push")
    output = tmp_path / "output"
    output.write_text("")
    _, script = _changes_step()
    env = {
        **os.environ,
        "EVENT": event,
        "FORCED": forced,
        "BEFORE": first if before is None else before,
        "AFTER": _git(repo, "rev-parse", "HEAD"),
        "GIT_NO_LAZY_FETCH": "1",
        "GITHUB_OUTPUT": str(output),
    }
    subprocess.run(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script], cwd=repo, env=env, check=True, capture_output=True)
    lines = dict(line.split("=", 1) for line in output.read_text().splitlines())
    assert set(lines) == {"python", "site"}
    return lines["python"] == "true", lines["site"] == "true"


@pytest.mark.parametrize(
    ("changed", "python", "site"),
    [
        # Data, Python code and Python tests: the site checks read none of them.
        (["data/news-backfill.json"], True, False),
        (["src/elfantasy/news_feed.py", "tests/test_news_feed.py"], True, False),
        (["pyproject.toml", "scripts/x_posts.py"], True, False),
        (["README.md", "data/players.json"], True, False),
        (["handoffs/note.txt", "data/players.json"], True, False),
        # The site alone: nothing outside web/ changed.
        (["web/app/page.tsx", "web/tests/page.test.tsx"], False, True),
        (["data/minutes-shift.md", "web/lib/news.ts"], False, True),
        (["web/app/a b.tsx"], False, True),
        # web/ files the Python tests read.
        (["web/sample-data/players.json"], True, True),
        (["web/package.json"], True, True),
        # Everything else runs both: schemas, workflows, files the site tests read.
        (["schemas/site-data/news.schema.json"], True, True),
        ([".github/workflows/checks.yml"], True, True),
        ([".github/workflows/scheduled.yml"], True, True),
        (["access-levels.json"], True, True),
        (["design/mockup/site.css"], True, True),
        (["supabase/migrations/1_x.sql"], True, True),
        (["refresh.sh"], True, True),
        # Documentation alone never starts a run; if the lists drift and it does, check everything.
        (["README.md"], True, True),
    ],
)
def test_a_push_runs_only_the_jobs_whose_files_it_changed(tmp_path, changed, python, site):
    assert _decide(tmp_path, changed) == (python, site)


@pytest.mark.parametrize(
    ("event", "forced", "before"),
    [
        ("pull_request", "false", None),
        ("workflow_dispatch", "false", None),
        ("push", "true", None),
        ("push", "false", "0" * 40),
        ("push", "false", ""),
        ("push", "false", "1234567890" * 4),
    ],
)
def test_anything_but_a_plain_push_with_a_known_earlier_commit_runs_both_jobs(tmp_path, event, forced, before):
    assert _decide(tmp_path, ["data/players.json"], event, forced, before) == (True, True)


def test_the_documentation_line_matches_the_trigger_lists():
    _, script = _changes_step()
    line = next(line.strip() for line in script.splitlines() if line.strip().startswith("*.md|"))
    as_case = [p.replace("**.md", "*.md").replace("/**", "/*") for p in DOCS_ONLY]

    assert line == "|".join(as_case) + ") ;;"


def _web_code():
    web = WORKFLOW.parents[2] / "web"
    for folder in ("app", "lib", "scripts", "tests", "functions", "components"):
        for path in (web / folder).rglob("*"):
            if path.suffix in {".ts", ".tsx", ".js", ".mjs"}:
                yield path.read_text()


def test_the_site_checks_read_nothing_a_python_only_change_touches():
    # Python-only paths in the changes step skip the site job, so no site file may read them.
    top_level = set()
    for text in _web_code():
        top_level.update(re.findall(r"""resolve\(\s*["']\.\.["'],\s*["']([^"']+)["']""", text))
        top_level.update(re.findall(r"""["']\.\./([\w.-]+)""", text))
    assert "schemas" in top_level
    for name in ("src", "tests", "data", "scripts", "pyproject.toml"):
        assert name not in top_level


def test_the_python_tests_read_only_the_web_files_that_start_them():
    # A change to web/package.json or web/sample-data/ runs the Python tests; one test reads the
    # site tests to keep the trigger lists honest, and runs with the next Python change.
    read = set()
    for path in (WORKFLOW.parents[2] / "tests").glob("*.py"):
        read.update(re.findall(r'"web" / "([\w.-]+)"', path.read_text()))

    assert read == {"package.json", "sample-data", "tests"}


def test_a_push_to_main_leaves_the_sample_build_to_the_deploy():
    site = _job_text("site").splitlines()
    at = site.index("      - name: Site build from the committed sample data")

    assert site[at + 1] == "        if: github.event_name != 'push' || github.ref != 'refs/heads/main'"
    # Every other step runs on every run of the job.
    steps = "\n".join(site[:at])
    assert "        if:" not in steps
