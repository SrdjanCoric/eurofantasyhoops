"""The `scheduled` workflow keeps to its trust model and reports the check's decision.

It runs hourly from 06:17 to 22:17 UTC, so these tests pin its triggers, its permissions, its time limit and its
actions. The check names no secret; the refresh job calls the deploy workflow with the four deploy secrets by name. The step that turns the decision into the run's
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


DEPLOY_SECRETS = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "NEXT_PUBLIC_SUPABASE_URL",
                  "NEXT_PUBLIC_SUPABASE_ANON_KEY"]


def _job(name):
    jobs = _section("jobs")
    start = jobs.index(f"  {name}:")
    body = []
    for line in jobs[start + 1 :]:
        if re.match(r"^ {2}\S", line):
            break
        body.append(line)
    return body


def test_the_token_only_reads_the_repository_and_the_check_names_no_secret():
    assert _section("permissions") == ["  contents: read"]
    assert "secrets." not in "\n".join(_job("check"))
    assert "permissions:" not in "\n".join(_job("check"))


def test_two_jobs_the_check_on_main_only_with_a_3_minute_limit_and_the_refresh():
    jobs = _section("jobs")
    assert [line.strip() for line in jobs if re.match(r"^  [\w-]+:", line)] == ["check:", "refresh:"]
    assert "    if: github.ref == 'refs/heads/main'" in _job("check")
    assert "    timeout-minutes: 3" in _job("check")


def _expression(text: str, injuries: bool, stats: bool):
    """A GitHub expression of the two answers, worked out as GitHub does: `&&` before `||`, each
    giving one of its operands, and a non-empty string counting as true."""
    body = text.strip().removeprefix("${{").removesuffix("}}")
    for part, value in (("injuries", injuries), ("stats", stats)):
        body = body.replace(f"needs.check.outputs.{part} == 'true'", str(value))
    assert set(re.sub(r"'[^']*'|True|False|&&|\|\||\s", "", body)) == set(), body
    return eval(body.replace("&&", " and ").replace("||", " or "))


def test_the_refresh_calls_the_deploy_once_when_injuries_or_stats_are_due():
    refresh = _job("refresh")
    assert refresh[0] == "    needs: check"
    condition = refresh[1].removeprefix("    if: ")
    assert "    uses: ./.github/workflows/deploy.yml" in refresh
    with_ = refresh[refresh.index("    with:") + 1 : refresh.index("    secrets:")]
    assert len(with_) == 2 and with_[0].startswith("      refresh: ")
    # `main`, not empty: the deploy resolves main's tip once it holds the deploy slot, so a refresh
    # that waited behind a push deploy never uploads the older commit the hourly run started on.
    assert with_[1] == "      ref: main"
    parts = with_[0].removeprefix("      refresh: ")
    for injuries, stats, wanted in [(True, False, "injuries"), (False, True, "stats"), (True, True, "injuries,stats")]:
        assert _expression("${{ " + condition + " }}", injuries, stats)
        assert _expression(parts, injuries, stats) == wanted
    assert not _expression("${{ " + condition + " }}", False, False)


def test_the_refresh_passes_exactly_the_four_deploy_secrets_by_name_and_nothing_else():
    refresh = _job("refresh")
    secrets = refresh[refresh.index("    secrets:") + 1 :]
    assert secrets == [f"      {name}: ${{{{ secrets.{name} }}}}" for name in DEPLOY_SECRETS]
    assert re.findall(r"secrets\.(\w+)", TEXT) == DEPLOY_SECRETS
    assert "secrets: inherit" not in TEXT
    assert "ELFANTASY_DUNKEST_TOKEN" not in TEXT


def test_the_refresh_grants_the_deploy_only_what_its_jobs_ask_for():
    # The deploy's own jobs: contents: read to build, issues: write for the accuracy-warnings issue,
    # actions: write to prune old league caches. A caller granting less cannot start it.
    refresh = _job("refresh")
    start = refresh.index("    permissions:") + 1
    assert refresh[start : start + 4] == [
        "      contents: read", "      issues: write", "      actions: write", "    uses: ./.github/workflows/deploy.yml"]


def test_nothing_commits_pushes_or_adds_a_trigger():
    assert "git push" not in TEXT and "git commit" not in TEXT
    assert "contents: write" not in TEXT


def test_the_job_exposes_the_three_answers_as_outputs():
    jobs = _section("jobs")
    for part in ("injuries", "stats", "credits"):
        assert f"      {part}: ${{{{ steps.due.outputs.{part} }}}}" in jobs


def test_every_action_is_githubs_own_pinned_to_a_full_commit_and_the_only_workflow_called_is_the_deploy():
    uses = [line.split("uses:", 1)[1].split("#")[0].strip() for line in LINES if "uses:" in line]
    actions = [u for u in uses if u != "./.github/workflows/deploy.yml"]
    assert actions and len(uses) == len(actions) + 1
    assert all(re.fullmatch(r"actions/[\w-]+@[0-9a-f]{40}", action) for action in actions)


def test_the_checkout_keeps_no_credentials():
    assert "persist-credentials: false" in TEXT


def _decide_step() -> str:
    """The Python the decide step runs, as the runner sees it."""
    start = LINES.index("          python - <<'PY'") + 1
    end = LINES.index("          PY")
    return "\n".join(line[10:] for line in LINES[start:end])


def test_the_decision_is_read_by_python_and_never_pasted_into_a_shell_command():
    end = TEXT.index("\n          PY\n") + len("\n          PY\n")
    step = TEXT[TEXT.index("- name: Decide what is due") : end]
    script = step[step.index("run: |") :]
    # No GitHub expression is expanded into the step: the only `${{ }}` in the check job are its
    # three outputs, which GitHub reads from the step's output file, not from a shell.
    assert "${{" not in step
    expressions = [line.strip() for line in _job("check") if "${{" in line]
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
        started = "due, refresh started" if part in ("injuries", "stats") else "due, no job attached"
        assert (started in row) is decision[part]["due"]
        assert len(re.findall(r"(?<!\\)\|", row)) == 5
