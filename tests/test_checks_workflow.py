"""The `checks` workflow runs only when started by hand.

The repository is private on GitHub's free plan, so every run spends from a monthly allowance of
Actions minutes and one full run takes about 40 of them. The tests already run on the owner's
machine before every push, so GitHub no longer runs them on its own. These tests pin when the
workflow runs and that a hand start still checks everything: both jobs and the sample build.

No YAML library is installed, so the file is read with a small reader for the block-style subset
the trigger and concurrency sections use; it fails on anything else rather than guessing.
"""

import os
import re
import subprocess
from pathlib import Path

import pytest

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "checks.yml"

DEPLOY = WORKFLOW.parent / "deploy.yml"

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


def test_only_a_hand_start_runs_the_checks():
    triggers = _read_block(_top_level_section("on"))

    # No push or pull request trigger: GitHub never starts a run on its own.
    assert triggers == {"workflow_dispatch": None}


def test_a_newer_start_cancels_the_older_run_of_the_same_event_and_branch():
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
def test_a_hand_start_and_anything_but_a_plain_push_runs_both_jobs(tmp_path, event, forced, before):
    assert _decide(tmp_path, ["data/players.json"], event, forced, before) == (True, True)


def test_the_deploys_paths_ignore_list_is_the_documentation_list():
    lines = DEPLOY.read_text().splitlines()
    start = lines.index("    paths-ignore:")
    listed = []
    for line in lines[start + 1 :]:
        if not line.startswith("      - "):
            break
        listed.append(_unquote(line.strip()[2:]))

    assert listed == DOCS_ONLY


def test_the_documentation_line_matches_the_deploys_paths_ignore_list():
    _, script = _changes_step()
    line = next(line.strip() for line in script.splitlines() if line.strip().startswith("*.md|"))
    as_case = [p.replace("**.md", "*.md").replace("/**", "/*") for p in DOCS_ONLY]

    assert line == "|".join(as_case) + ") ;;"


def test_a_hand_start_runs_the_sample_build():
    site = _job_text("site").splitlines()
    at = site.index("      - name: Site build from the committed sample data")

    # Skipped only on a push to main, which never starts this workflow now.
    assert site[at + 1] == "        if: github.event_name != 'push' || github.ref != 'refs/heads/main'"
    # Every other step runs on every run of the job.
    steps = "\n".join(site[:at])
    assert "        if:" not in steps
