"""The `scheduled` workflow keeps to its trust model and reports the check's decision.

It runs hourly from 06:17 to 22:17 UTC with the run's token only, so these tests pin its triggers, its permission, its
time limit, its actions and that it names no secret. The step that turns the decision into the run's
summary and the job's three outputs is run here on decisions the command printed. GitHub Actions
cannot run on this machine; the real runs are watched after the first push to main.

No YAML library is installed, so the file is read as text, as in ``test_deploy_workflow``.
"""

import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

from elfantasy import due

REPO = Path(__file__).resolve().parents[1]
WORKFLOW = REPO / ".github" / "workflows" / "scheduled.yml"
TEXT = WORKFLOW.read_text()
LINES = TEXT.splitlines()


def _code(lines):
    return [line for line in lines if line.strip() and not line.lstrip().startswith("#")]


def _section(name):
    start = LINES.index(f"{name}:")
    body = []
    for line in LINES[start + 1 :]:
        if line and not line[0].isspace() and not line.startswith("#"):
            break
        body.append(line)
    return _code(body)


def test_the_triggers_are_the_daytime_schedule_at_minute_17_and_a_hand_start():
    # Minute 17 of each hour from 06 to 22 UTC: 07:17 to 23:17 Belgrade time in winter, and 08:17
    # to 00:17 in summer. Nothing runs overnight.
    assert _section("on") == ["  schedule:", '    - cron: "17 6-22 * * *"', "  workflow_dispatch:"]


def test_the_token_only_reads_the_repository_and_no_secret_is_named():
    assert _section("permissions") == ["  contents: read"]
    assert "secrets." not in TEXT
    assert "permissions:" not in "\n".join(_section("jobs"))


def test_one_job_check_runs_on_main_only_with_a_3_minute_limit():
    jobs = _section("jobs")
    assert [line.strip() for line in jobs if re.match(r"^  [\w-]+:", line)] == ["check:"]
    assert "    if: github.ref == 'refs/heads/main'" in jobs
    assert "    timeout-minutes: 3" in jobs


def test_the_job_exposes_the_three_answers_as_outputs():
    jobs = _section("jobs")
    for part in ("injuries", "stats", "credits"):
        assert f"      {part}: ${{{{ steps.due.outputs.{part} }}}}" in jobs


def test_every_action_is_githubs_own_pinned_to_a_full_commit():
    uses = [line.split("uses:", 1)[1].split("#")[0].strip() for line in LINES if "uses:" in line]
    assert uses
    assert all(re.fullmatch(r"actions/[\w-]+@[0-9a-f]{40}", action) for action in uses)


def test_the_checkout_keeps_no_credentials():
    assert "persist-credentials: false" in TEXT


def _decide_step() -> str:
    """The Python the decide step runs, as the runner sees it."""
    start = LINES.index("          python - <<'PY'") + 1
    end = LINES.index("          PY")
    return "\n".join(line[10:] for line in LINES[start:end])


def test_the_decision_is_read_by_python_and_never_pasted_into_a_shell_command():
    step = TEXT[TEXT.index("- name: Decide what is due"):]
    script = step[step.index("run: |") :]
    # No GitHub expression is expanded into the step: the only `${{ }}` in the file are the job's
    # three outputs, which GitHub reads from the step's output file, not from a shell.
    assert "${{" not in step
    expressions = [line.strip() for line in LINES if "${{" in line]
    assert expressions == [f"{part}: ${{{{ steps.due.outputs.{part} }}}}" for part in ("injuries", "stats", "credits")]
    # The shell runs two commands; the decision itself is opened as a file by Python.
    shell = [line.strip() for line in script.splitlines()[1:] if line.strip()]
    assert shell[:2] == ["elfantasy due > decision.json", "python - <<'PY'"]
    assert shell[-1] == "PY"
    assert 'json.load(open("decision.json"' in _decide_step()


def test_the_decide_step_runs_the_command_and_fails_the_run_when_it_fails():
    step = TEXT[TEXT.index("- name: Decide what is due"):]
    assert "elfantasy due > decision.json" in step
    assert "continue-on-error" not in step and "|| true" not in step


@pytest.mark.parametrize("now", ["2026-12-08T07:17:00Z", "2026-12-08T13:17:00Z"])
def test_the_summary_and_the_outputs_follow_the_decision(tmp_path, now):
    fixtures = [due.Fixture("E2026-151", 16, due._moment("2026-12-07T19:00:00Z"), True),
                due.Fixture("E2026-161", 17, due._moment("2026-12-10T17:45:00Z"), False)]
    decision = due.decide(due._moment(now), fixtures, due.SiteStatus(problem="a | b"))
    (tmp_path / "decision.json").write_text(json.dumps(decision), encoding="utf-8")
    outputs, summary = tmp_path / "outputs", tmp_path / "summary.md"
    env = {**os.environ, "GITHUB_OUTPUT": str(outputs), "GITHUB_STEP_SUMMARY": str(summary)}

    subprocess.run([sys.executable, "-c", _decide_step()], cwd=tmp_path, env=env, check=True)

    expected = [f"{part}={'true' if decision[part]['due'] else 'false'}" for part in ("injuries", "stats", "credits")]
    assert outputs.read_text().splitlines() == expected
    text = summary.read_text()
    assert f"Checked at {now}." in text
    for part in ("injuries", "stats", "credits"):
        row = next(line for line in text.splitlines() if line.startswith(f"| {part} |"))
        assert ("due, no job attached" in row) is decision[part]["due"]
        assert len(re.findall(r"(?<!\\)\|", row)) == 5
