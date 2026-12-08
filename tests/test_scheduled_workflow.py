"""The `scheduled` workflow keeps to its trust model and reports the check's decision.

It runs hourly from 06:17 to 23:17 UTC, so these tests pin its triggers, its permissions, its time limits and its
actions. The check and the injury check name no secret; the refresh job calls the deploy workflow with the six deploy secrets by name. The steps that turn the decision and the injury
comparison into the run's summary and the jobs' outputs are run here on what the commands printed. GitHub Actions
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
    # Minute 17 of each hour from 06 to 23 UTC: 07:17 to 00:17 Belgrade time in winter, and 08:17
    # to 01:17 in summer, so a game day's late games are still caught. Nothing runs overnight.
    assert _section("on") == ["  schedule:", '    - cron: "17 6-23 * * *"', "  workflow_dispatch:"]


DEPLOY_SECRETS = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "NEXT_PUBLIC_SUPABASE_URL",
                  "NEXT_PUBLIC_SUPABASE_ANON_KEY", "YOUTUBE_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"]


def _job(name):
    jobs = _section("jobs")
    start = jobs.index(f"  {name}:")
    body = []
    for line in jobs[start + 1 :]:
        if re.match(r"^ {2}\S", line):
            break
        body.append(line)
    return body


def test_the_token_only_reads_the_repository_and_the_checks_name_no_secret():
    assert _section("permissions") == ["  contents: read"]
    for job in ("check", "injury-check"):
        assert "secrets." not in "\n".join(_job(job))
        assert "permissions:" not in "\n".join(_job(job))


def test_three_jobs_the_check_on_main_only_with_a_3_minute_limit_the_injury_check_and_the_refresh():
    jobs = _section("jobs")
    assert [line.strip() for line in jobs if re.match(r"^  [\w-]+:", line)] == [
        "check:", "injury-check:", "refresh:", "credits:", "deploy-credits:"]
    assert "    if: github.ref == 'refs/heads/main'" in _job("check")
    assert "    timeout-minutes: 3" in _job("check")


def _expression(text: str, injuries: bool, stats: bool, changed: bool = False):
    """A GitHub expression of the answers, worked out as GitHub does: `&&` before `||`, each
    giving one of its operands, and a non-empty string counting as true. The check job succeeded
    and the run was not cancelled."""
    body = text.strip().removeprefix("${{").removesuffix("}}")
    body = body.replace("!cancelled()", "True").replace("needs.check.result == 'success'", "True")
    for part, value in (("injuries", injuries), ("stats", stats)):
        body = body.replace(f"needs.check.outputs.{part} == 'true'", str(value))
    body = body.replace("needs.injury-check.outputs.changed == 'true'", str(changed))
    assert set(re.sub(r"'[^']*'|True|False|&&|\|\||[()\s]", "", body)) == set(), body
    return eval(body.replace("&&", " and ").replace("||", " or "))


def test_the_refresh_calls_the_deploy_once_when_injuries_or_stats_are_due_or_the_injury_check_found_changes():
    refresh = _job("refresh")
    # The injury check is skipped in most hours; `!cancelled()` keeps a skipped one from skipping the refresh.
    assert refresh[0] == "    needs: [check, injury-check]"
    condition = refresh[1].removeprefix("    if: ")
    assert condition.startswith("${{ !cancelled() && needs.check.result == 'success' && (")
    assert "    uses: ./.github/workflows/deploy.yml" in refresh
    with_ = refresh[refresh.index("    with:") + 1 : refresh.index("    secrets:")]
    assert len(with_) == 2 and with_[0].startswith("      refresh: ")
    # `main`, not empty: the deploy resolves main's tip once it holds the deploy slot, so a refresh
    # that waited behind a push deploy never uploads the older commit the hourly run started on.
    assert with_[1] == "      ref: main"
    parts = with_[0].removeprefix("      refresh: ")
    cases = [(True, False, False, "injuries"), (False, True, False, "stats"), (True, True, False, "injuries,stats"),
             (False, False, True, "injuries"), (False, True, True, "injuries,stats"), (True, False, True, "injuries")]
    for injuries, stats, changed, wanted in cases:
        assert _expression(condition, injuries, stats, changed)
        assert _expression(parts, injuries, stats, changed) == wanted
    assert not _expression(condition, False, False, False)


@pytest.mark.parametrize("name", ["refresh", "deploy-credits"])
def test_the_calling_jobs_pass_exactly_the_six_deploy_secrets_by_name_and_nothing_else(name):
    job = _job(name)
    secrets = job[job.index("    secrets:") + 1 :]
    assert secrets == [f"      {n}: ${{{{ secrets.{n} }}}}" for n in DEPLOY_SECRETS]
    assert "secrets: inherit" not in TEXT


def test_the_fantasy_game_token_is_on_exactly_one_step_of_the_credits_job():
    assert sorted(re.findall(r"secrets\.(\w+)", TEXT)) == sorted(DEPLOY_SECRETS * 2 + ["ELFANTASY_DUNKEST_TOKEN"])
    assert "secrets.ELFANTASY_DUNKEST_TOKEN" in "\n".join(_job("credits"))
    assert "ELFANTASY_DUNKEST_TOKEN" not in "\n".join(_job("deploy-credits"))


def test_the_refresh_grants_the_deploy_only_what_its_jobs_ask_for():
    # The deploy's own jobs: contents: read to build, issues: write for the accuracy-warnings issue,
    # actions: write to prune old league caches. A caller granting less cannot start it.
    refresh = _job("refresh")
    start = refresh.index("    permissions:") + 1
    assert refresh[start : start + 4] == [
        "      contents: read", "      issues: write", "      actions: write", "    uses: ./.github/workflows/deploy.yml"]


def test_only_the_credits_job_writes_and_it_commits_exactly_the_four_files_without_forcing():
    assert TEXT.count("contents: write") == 1
    assert "contents: write" in "\n".join(_job("credits"))
    assert "contents: read" in "\n".join(_job("deploy-credits"))
    assert TEXT.count("git push") == 2 and TEXT.count("git commit") == 1
    assert "force" not in TEXT and "set -x" not in TEXT and "printenv" not in TEXT
    assert "git add data/price-history.json data/fantasy-positions.json data/game-injuries.json " \
        "data/fantasy-round-players.json" in TEXT
    assert "cache/" not in "\n".join(_job("credits"))
    assert "      ref: ${{ needs.credits.outputs.sha }}" in _job("deploy-credits")
    # Nothing committed but a deploy wanted: the deploy builds main as the credits job checked it out.
    assert "      sha: ${{ steps.push.outputs.sha || steps.decide.outputs.sha }}" in _job("credits")
    assert 'sha={head}' in "\n".join(_job("credits"))


PARTS = ("injuries", "stats", "credits", "injury_check")


def test_the_job_exposes_the_four_answers_as_outputs():
    jobs = _section("jobs")
    for part in PARTS:
        assert f"      {part}: ${{{{ steps.due.outputs.{part} }}}}" in jobs


def test_every_action_is_githubs_own_pinned_to_a_full_commit_and_the_only_workflow_called_is_the_deploy():
    uses = [line.split("uses:", 1)[1].split("#")[0].strip() for line in LINES if "uses:" in line]
    actions = [u for u in uses if u != "./.github/workflows/deploy.yml"]
    assert actions and len(uses) == len(actions) + 2
    assert all(re.fullmatch(r"actions/[\w-]+(/[\w-]+)?@[0-9a-f]{40}", action) for action in actions)


def test_the_checkout_keeps_no_credentials_except_in_the_credits_job_which_pushes():
    assert "persist-credentials: false" in "\n".join(_job("check"))
    assert "persist-credentials" not in "\n".join(_job("credits"))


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
    # four outputs, which GitHub reads from the step's output file, not from a shell.
    assert "${{" not in step
    expressions = [line.strip() for line in _job("check") if "${{" in line]
    assert expressions == [f"{part}: ${{{{ steps.due.outputs.{part} }}}}" for part in PARTS]
    # The shell runs two commands; the decision itself is opened as a file by Python.
    shell = [line.strip() for line in script.splitlines()[1:] if line.strip()]
    assert shell[:2] == ["elfantasy due > decision.json", "python - <<'PY'"]
    assert shell[-1] == "PY"
    assert 'json.load(open("decision.json"' in _decide_step()


def test_the_decide_step_runs_the_command_and_fails_the_run_when_it_fails():
    step = "\n".join(_job("check"))
    step = step[step.index("- name: Decide what is due"):]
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

    expected = [f"{part}={'true' if decision[part]['due'] else 'false'}" for part in PARTS]
    assert outputs.read_text().splitlines() == expected
    text = summary.read_text()
    assert f"Checked at {now}." in text
    started_by = {"injury_check": "due, injury list compared below"}
    for part in PARTS:
        row = next(line for line in text.splitlines() if line.startswith(f"| {part} |"))
        started = started_by.get(part, "due, refresh started")
        assert (started in row) is decision[part]["due"]
        assert len(re.findall(r"(?<!\\)\|", row)) == 5


# --- The injury check -----------------------------------------------------------------------


def _steps(job):
    """A job's steps by name, each its lines without comments."""
    body = _job(job)
    starts = [i for i, line in enumerate(body) if line.startswith("      - name: ")]
    return {body[i].split("- name: ", 1)[1]: body[i: j] for i, j in zip(starts, [*starts[1:], len(body)])}


def test_the_injury_check_runs_only_when_the_check_says_so_within_a_time_limit():
    job = _job("injury-check")
    assert job[:3] == ["    needs: check", "    if: needs.check.outputs.injury_check == 'true'",
                       "    runs-on: ubuntu-latest"]
    assert "    timeout-minutes: 15" in job
    assert "      changed: ${{ steps.compare.outputs.changed }}" in job


def test_the_injury_check_restores_the_deploys_league_cache_and_never_saves_it():
    steps = _steps("injury-check")
    restore = steps["Restore the league cache"]
    assert any("uses: actions/cache/restore@" in line for line in restore)
    assert "          key: league-cache-${{ github.run_id }}" in restore
    assert "          restore-keys: league-cache-" in restore
    assert "actions/cache/save" not in TEXT and "actions/cache@" not in TEXT


def test_the_injury_check_builds_the_list_with_fresh_press_pages_no_images_and_uploads_nothing():
    build = "\n".join(_steps("injury-check")["Build the injury list"])
    assert "if: steps.cache.outputs.cache-matched-key != ''" in build
    # A failed build is "no change", said by the comparison; the next check tries again.
    assert "continue-on-error: true" in build
    assert 'EFH_IMAGES: "off"' in build
    assert 'elfantasy site-data --out "$RUNNER_TEMP/injury-check" --refresh injuries' in build
    assert "wrangler" not in "\n".join(_job("injury-check")) and "deploy" not in "\n".join(_job("injury-check"))


def _compare_step() -> str:
    """The Python the compare step runs, as the runner sees it."""
    lines = _steps("injury-check")["Compare with the live injury list"]
    start = lines.index("          python - <<'PY'") + 1
    end = lines.index("          PY")
    return "\n".join(line[10:] for line in lines[start:end])


def test_the_comparison_is_read_by_python_and_never_pasted_into_a_shell_command():
    lines = _steps("injury-check")["Compare with the live injury list"]
    assert "        id: compare" in lines
    assert not any("${{" in line for line in lines)
    script = [line.strip() for line in lines[lines.index("        run: |") + 1:]]
    assert script[:2] == ['elfantasy injury-changes --built "$RUNNER_TEMP/injury-check" > verdict.json',
                          "python - <<'PY'"]
    assert script[-1] == "PY"
    assert 'json.load(open("verdict.json"' in _compare_step()


@pytest.mark.parametrize("verdict", [
    {"changed": True, "summary": "Injury changes for 1 player: Mike James (status)."},
    {"changed": False, "summary": "No injury changes"},
])
def test_the_summary_and_the_output_follow_the_comparison(tmp_path, verdict):
    (tmp_path / "verdict.json").write_text(json.dumps(verdict), encoding="utf-8")
    outputs, summary = tmp_path / "outputs", tmp_path / "summary.md"
    env = {**os.environ, "GITHUB_OUTPUT": str(outputs), "GITHUB_STEP_SUMMARY": str(summary)}

    ran = subprocess.run([sys.executable, "-c", _compare_step()], cwd=tmp_path, env=env, check=True,
                         capture_output=True, text=True)

    assert outputs.read_text().splitlines() == [f"changed={'true' if verdict['changed'] else 'false'}"]
    assert summary.read_text() == f"## Injury check\n\n{verdict['summary']}\n"
    assert ran.stdout.strip() == verdict["summary"]


def test_a_second_start_in_the_same_hour_waits_for_the_first_and_is_never_cancelled():
    # GitHub's timer and the Cloudflare Worker can both start the workflow in one hour.
    assert _section("concurrency") == ["  group: scheduled", "  cancel-in-progress: false"]
