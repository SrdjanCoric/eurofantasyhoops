"""The `deploy` workflow keeps to its trust model.

It uploads the live site with a Cloudflare token, so these tests pin what may start it, what it may
build, which permission its token has, which actions it runs, and which step sees which secret.
GitHub Actions cannot run on this machine; the real run is checked after the first push to main.

No YAML library is installed, so the file is read as text: top-level sections by their column-0
keys, and the deploy job's steps split at their `- name:` lines.
"""

import json
import os
import re
import subprocess
from pathlib import Path

import pytest

from elfantasy import injury_list

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "deploy.yml"
TEXT = WORKFLOW.read_text()
LINES = TEXT.splitlines()

SECRETS = {"CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"}


def _code(lines):
    """The lines without comments or blank lines."""
    return [line for line in lines if line.strip() and not line.lstrip().startswith("#")]


def _section(name):
    """The lines under a column-0 `name:` key, up to the next column-0 key."""
    start = LINES.index(f"{name}:")
    body = []
    for line in LINES[start + 1 :]:
        if line and not line[0].isspace() and not line.startswith("#"):
            break
        body.append(line)
    return _code(body)


def _keys(lines, indent):
    return [line.strip().split(":", 1)[0] for line in lines if re.match(rf"^ {{{indent}}}[\w-]+:", line)]


def _job(name):
    jobs = _section("jobs")
    start = jobs.index(f"  {name}:")
    body = []
    for line in jobs[start + 1 :]:
        if re.match(r"^ {2}\S", line):
            break
        body.append(line)
    return body


def _steps(job):
    """The job's steps as (name, lines), in order."""
    steps = []
    for line in _job(job):
        match = re.match(r"^ {6}- name: (.+)$", line)
        if match:
            steps.append((match.group(1), []))
        elif steps:
            steps[-1][1].append(line)
    return steps


def _step(job, prefix):
    return next(lines for name, lines in _steps(job) if name.startswith(prefix))


DOCS_ONLY = [
    "**.md",
    "design/mockup-generators/**",
    "design/share-image.html",
    ".claude/**",
    "handoffs/**",
]


def test_the_triggers_are_a_push_to_main_a_call_and_a_hand_start():
    on = _section("on")

    assert _keys(on, 2) == ["push", "workflow_call", "workflow_dispatch"]
    assert "workflow_run" not in TEXT
    # A push to main alone; a push that changes only documentation deploys nothing.
    assert [line.strip() for line in on[: on.index("  workflow_call:")]][1:] == [
        "branches: [main]",
        "paths-ignore:",
        *(f'- "{pattern}"' for pattern in DOCS_ONLY),
    ]
    # A hand start takes no inputs.
    assert on[-1] == "  workflow_dispatch:"


def _github_glob(pattern):
    """GitHub's filter globs: `**` crosses folders, `*` stays inside one."""
    out = ""
    for token in re.split(r"(\*\*|\*)", pattern):
        out += {"**": ".*", "*": "[^/]*"}.get(token, re.escape(token))
    return re.compile(out + r"\Z")


@pytest.mark.parametrize(
    ("changed", "skipped"),
    [
        (["README.md"], True),
        (["web/README.md", "data/minutes-shift.md"], True),
        (["design/mockup-generators/a.py", "design/share-image.html"], True),
        ([".claude/workflows/task-loop.js", "handoffs/note.txt"], True),
        (["design/mockup/site.css"], False),
        (["README.md", "src/elfantasy/site_data.py"], False),
        (["data/players.json"], False),
        ([".github/workflows/deploy.yml"], False),
        (["web/app/page.tsx"], False),
        (["handoffs.md.txt"], False),
    ],
)
def test_a_push_deploys_nothing_only_when_every_file_is_documentation(changed, skipped):
    patterns = [_github_glob(p) for p in DOCS_ONLY]

    assert all(any(p.match(path) for p in patterns) for path in changed) is skipped


def test_a_call_declares_refresh_and_ref_and_requires_exactly_the_four_secrets_and_allows_the_youtube_key_and_claude_token():
    on = _section("on")
    call = on[on.index("  workflow_call:") + 1 : on.index("  workflow_dispatch:")]
    inputs = call[call.index("    inputs:") + 1 : call.index("    secrets:")]
    secrets = call[call.index("    secrets:") + 1 :]

    assert _keys(inputs, 6) == ["refresh", "ref"]
    assert [line.strip() for line in inputs if "default:" in line] == ['default: ""', 'default: ""']
    assert set(_keys(secrets, 6)) == SECRETS | {"YOUTUBE_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"} and len(_keys(secrets, 6)) == 6
    assert [line.strip() for line in secrets if "required" in line] == ["required: true"] * 4 + ["required: false"] * 2


def test_the_deploy_job_has_no_condition_of_its_own():
    # Every start is checked by the first step instead: on main, and a commit on main's history.
    assert _keys(_job("deploy"), 4)[0] == "runs-on"
    assert not any(line.startswith("    if:") for line in _job("deploy"))


def test_the_first_step_refuses_a_run_off_main_and_a_commit_not_on_mains_history():
    name, lines = _steps("deploy")[0]
    script = "\n".join(lines)

    assert name == "Decide the commit to build"
    assert 'if [ "$RUN_REF" != "refs/heads/main" ]' in script
    assert "CHECKED_SHA" not in script and "EVENT" not in script
    # A push or a hand start builds the commit it started on; a call may name another.
    assert "RUN_SHA: ${{ github.sha }}" in script and 'wanted="$RUN_SHA"' in script
    assert 'gh api "repos/$REPO/compare/main...$sha" --jq .status' in script
    # The refresh input is read now: it is shown, never refused.
    assert "REFRESH: ${{ inputs.refresh }}" in script
    assert 'echo "Refresh: ${REFRESH:-none}" >> "$GITHUB_STEP_SUMMARY"' in script
    assert "not read by this workflow yet" not in TEXT
    # Inputs reach the script only through the environment, never pasted into its text.
    run = script[script.index("run: |") :]
    assert "${{" not in run


def test_the_steps_run_in_order_and_check_out_the_decided_commit():
    names = [name for name, _ in _steps("deploy")]
    numbered = [name for name in names if re.match(r"^\d\. ", name)]

    assert numbered == [
        "1. Check out the commit",
        "2. Build the site data",
        "3. Build the site",
        "4. Last look before the upload",
        "5. Upload to Cloudflare Pages",
        "6. Tell search engines which pages changed",
        "7. Check the injury sources",
        "8. Check the box scores",
    ]
    assert names.index("Decide the commit to build") < names.index("1. Check out the commit")
    checkout = _step("deploy", "1. ")
    assert "          ref: ${{ steps.commit.outputs.sha }}" in checkout
    assert "          persist-credentials: false" in checkout
    assert "pnpm --dir web check:deploy" in "\n".join(_step("deploy", "4. "))
    assert "--previous-news https://eurofantasyhoops.com/data/news.json" in "\n".join(_step("deploy", "2. "))


GUARD = "Check the league cache holds no token file"
INDEXNOW = "6. Tell search engines which pages changed"
LIVE_PRINTS = "Keep the live site's page fingerprints"


def test_no_step_continues_after_a_failure_or_runs_on_failure_except_the_cache_save_and_its_guard():
    # Only saving the league cache, and the token check before it, run after a failure; the save's
    # own failure is ignored, the check's never is. Neither uploads anything, and every step after
    # them still needs all earlier steps to have passed. The translation's steps may fail without
    # stopping the deploy (test_workflow_phrase_translation), and never run after a failure.
    translation = {"Install Claude Code", "Translate new injury wording", "Save the injury phrase list"}
    exempt = {"Save the league cache", GUARD, INDEXNOW, *translation}
    assert not any("always()" in line or "failure()" in line for name in translation for line in _step("deploy", name))
    others = "\n".join(line for name, lines in _steps("deploy") if name not in exempt for line in lines)
    save, guard = _step("deploy", "Save the league cache"), _step("deploy", GUARD)

    assert "continue-on-error" not in others
    assert "always()" not in others and "failure()" not in others
    assert "always()" not in "\n".join(_step("deploy", INDEXNOW)) and "failure()" not in "\n".join(_step("deploy", INDEXNOW))
    assert "        if: always() && steps.guard.outcome == 'success'" in save
    assert "        continue-on-error: true" in save
    assert "        if: always() && steps.data.outcome != 'skipped'" in guard
    assert "continue-on-error" not in "\n".join(guard)


def test_each_secret_reaches_only_its_step():
    where = {
        name: set(re.findall(r"secrets\.(\w+)", "\n".join(lines)))
        for name, lines in _steps("deploy") + _steps("accuracy-warnings")
    }

    assert {name: found for name, found in where.items() if found} == {
        "2. Build the site data": {"YOUTUBE_API_KEY"},
        "3. Build the site": {"NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"},
        "5. Upload to Cloudflare Pages": {"CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"},
        "Translate new injury wording": {"CLAUDE_CODE_OAUTH_TOKEN"},
    }
    assert "ELFANTASY_DUNKEST_TOKEN" not in TEXT
    assert "secrets: inherit" not in TEXT


def test_the_token_reads_the_repository_only_the_issue_job_writes_issues_and_only_the_prune_job_caches():
    assert _section("permissions") == ["  contents: read"]
    deploy, issue, prune = _job("deploy"), _job("accuracy-warnings"), _job("prune-league-cache")
    assert deploy[deploy.index("    permissions:") + 1] == "      contents: read"
    assert issue[issue.index("    permissions:") + 1] == "      issues: write"
    assert prune[prune.index("    permissions:") + 1] == "      actions: write"
    grants = [line.strip() for line in LINES if re.match(r"^\s+[\w-]+: (read|write)$", line)]
    assert sorted(grants) == ["actions: write", "contents: read", "contents: read", "issues: write"]
    assert "pull_request" not in TEXT


def test_the_issue_job_cannot_change_the_runs_result():
    keys = {line.strip().split(":", 1)[0]: line.split(":", 1)[1].strip() for line in _job("accuracy-warnings") if re.match(r"^ {4}[\w-]+: \S", line)}

    assert keys["needs"] == "deploy"
    assert keys["continue-on-error"] == "true"


def test_deploys_run_one_at_a_time_and_a_running_upload_is_never_cancelled():
    deploy = _job("deploy")
    start = deploy.index("    concurrency:")

    assert deploy[start + 1 : start + 3] == ["      group: eurofantasyhoops-deploy", "      cancel-in-progress: false"]
    assert "concurrency:" not in "\n".join(LINES[: LINES.index("jobs:")])
    assert "    timeout-minutes: 60" in deploy


def test_every_action_is_githubs_own_or_pnpm_setup_pinned_to_a_full_commit():
    uses = [line.split("uses:", 1)[1].strip() for line in _code(LINES) if "uses:" in line]

    assert uses
    for action in uses:
        assert re.match(r"^(actions/[\w-]+|actions/cache/(restore|save)|pnpm/action-setup)@[0-9a-f]{40}( #.*)?$", action), action


def test_the_html_check_runs_once_as_the_end_of_the_build():
    # `pnpm --dir web build` already ends with the HTML check; a second run reads the same files.
    package = (WORKFLOW.parents[2] / "web" / "package.json").read_text()
    assert "scripts/check-html.ts" in package.split('"build":', 1)[1].split("\n", 1)[0]
    assert "check:html" not in "\n".join(_code(_job("deploy")))


def test_the_issue_says_the_deploy_went_ahead_only_when_the_upload_passed():
    lines = _step("accuracy-warnings", "Open or update the issue")
    script = "\n".join(lines)
    run = script[script.index("run: |") :]

    # Whether the upload passed, not the job's result: a refresh that fails at step 7 has uploaded.
    assert "      uploaded: ${{ steps.upload.outcome == 'success' }}" in _job("deploy")
    assert "        id: upload" in _step("deploy", "5. ")
    assert "          UPLOADED: ${{ needs.deploy.outputs.uploaded }}" in lines
    assert "needs.deploy.result" not in script
    # The answer reaches the script through the environment, never pasted into its text.
    assert "${{" not in run


def _issue_body(tmp_path, uploaded: str) -> str:
    """Run the issue step's script with a stand-in `gh` that finds no open issue: the body."""
    lines = _step("accuracy-warnings", "Open or update the issue")
    script = "\n".join(line[10:] for line in lines[lines.index("        run: |") + 1 :])
    (tmp_path / "warnings").mkdir()
    (tmp_path / "warnings" / "accuracy-warnings.json").write_text(json.dumps({"warnings": [
        {"check": "prices", "item": "Player A", "shown": 10, "expected": 11}]}), encoding="utf-8")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    (bin_dir / "gh").write_text("#!/bin/sh\nexit 0\n")
    (bin_dir / "gh").chmod(0o755)
    env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "RUNNER_TEMP": str(tmp_path),
           "RUN_URL": "https://example.test/run", "UPLOADED": uploaded}
    done = subprocess.run(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
                          env=env, capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    return (tmp_path / "warnings" / "body.md").read_text()


@pytest.mark.parametrize(("uploaded", "says"), [("true", "The deploy went ahead"), ("false", "The deploy did not finish"),
                                                ("", "The deploy did not finish")])
def test_the_issue_body_follows_the_upload(tmp_path, uploaded, says):
    body = _issue_body(tmp_path, uploaded)

    assert body.startswith(f"The latest deploy's data build found these. {says}: https://example.test/run")
    assert "- prices · Player A: shown 10, expected 11" in body


def test_the_league_cache_is_restored_before_the_data_build_and_saved_after_it():
    names = [name for name, _ in _steps("deploy")]
    restore, build, save = (_step("deploy", n) for n in ("Restore the league cache", "2. ", "Save the league cache"))

    assert names.index("Restore the league cache") + 1 == names.index("2. Build the site data")
    assert names.index(GUARD) == names.index("2. Build the site data") + 1
    assert names.index("Save the league cache") == names.index(GUARD) + 1
    for lines in (restore, save):
        assert "          path: ${{ runner.temp }}/league-cache" in lines
        assert "          key: league-cache-${{ github.run_id }}" in lines
    assert "          restore-keys: league-cache-" in restore
    assert "uses: actions/cache/restore@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0" in "\n".join(restore)
    assert "uses: actions/cache/save@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0" in "\n".join(save)
    # The build reads and writes that same folder, and asks the feed at most every 2 seconds.
    assert "          ELFANTASY_CACHE: ${{ runner.temp }}/league-cache" in build
    assert '          ELFANTASY_REQUEST_SPACING: "2"' in build
    # Its own limit leaves time inside the job's 60 minutes to save what it read.
    assert "        timeout-minutes: 45" in build
    assert "ELFANTASY_REQUEST_SPACING" not in "\n".join(line for name, lines in _steps("deploy") if not name.startswith("2. ") for line in lines)


def test_the_data_build_keeps_the_normal_freshness_rules_and_shows_the_network_line():
    build = _step("deploy", "2. ")
    script = "\n".join(build)

    assert "        id: data" in build
    # Kept copies of any age would freeze the live injuries and schedule: no step sets it.
    assert "ELFANTASY_CACHE_ANY_AGE" not in "\n".join(line for _, lines in _steps("deploy") for line in lines)
    # The command's output is kept, its exit code still decides the step, and its closing
    # network: line reaches the run's summary also when it failed.
    assert '2>&1 | tee "$RUNNER_TEMP/site-data.log" || status=$?' in script
    assert "grep -E '^network: ' \"$RUNNER_TEMP/site-data.log\" | tail -n 1" in script
    assert script.index('>> "$GITHUB_STEP_SUMMARY"') < script.index('exit "$status"')


def test_the_save_is_refused_when_the_league_cache_holds_a_token_file():
    guard = _step("deploy", GUARD)
    script = "\n".join(guard)

    assert "        id: guard" in guard
    assert "          LEAGUE_CACHE: ${{ runner.temp }}/league-cache" in guard
    assert 'find "$LEAGUE_CACHE" -name dunkest-token -print -quit' in script
    assert "exit 1" in script
    assert "        id: save" in _step("deploy", "Save the league cache")


def test_the_prune_job_deletes_only_older_league_caches_after_this_run_saved_one():
    keys = {line.strip().split(":", 1)[0]: line.split(":", 1)[1].strip() for line in _job("prune-league-cache") if re.match(r"^ {4}[\w-]+: \S", line)}
    deploy = _job("deploy")
    script = "\n".join(_step("prune-league-cache", "Delete the older league caches"))

    assert "      cache-saved: ${{ steps.save.outcome == 'success' }}" in deploy
    assert keys["needs"] == "deploy"
    assert keys["if"] == "always() && needs.deploy.outputs.cache-saved == 'true'"
    assert keys["continue-on-error"] == "true"
    assert "          KEEP: league-cache-${{ github.run_id }}" in script
    assert "gh cache list --key league-cache- " in script
    # Only caches saved before this run's own: never the pip or pnpm caches, never a newer one.
    assert ".createdAt < $saved" in script and "select(.key == env.KEEP)" in script
    assert "uses:" not in script


def test_the_live_sites_page_fingerprints_are_kept_before_the_upload_and_a_failed_read_stops_nothing():
    names = [name for name, _ in _steps("deploy")]
    lines = _step("deploy", LIVE_PRINTS)
    script = "\n".join(lines)
    run = script[script.index("run: |") :]

    assert names.index("4. Last look before the upload") < names.index(LIVE_PRINTS) < names.index("5. Upload to Cloudflare Pages")
    assert "https://eurofantasyhoops.com/data/page-fingerprints.json" in run
    assert '-o "$RUNNER_TEMP/live-page-fingerprints.json"' in run
    # A first deploy, or a site that does not answer, leaves no file: every page then counts as changed.
    assert "page-fingerprints.json ||" in run and "--max-time" in run
    assert "secrets." not in script and "${{" not in run


def test_indexnow_hears_of_the_changed_pages_only_after_a_successful_upload_and_cannot_fail_the_deploy():
    names = [name for name, _ in _steps("deploy")]
    lines = _step("deploy", INDEXNOW)
    script = "\n".join(lines)
    run = script[script.index("run: |") :]

    assert names.index("5. Upload to Cloudflare Pages") + 1 == names.index(INDEXNOW)
    # No `if:`: like every step, it runs only when all earlier ones passed, the upload included.
    assert not any(line.strip().startswith("if:") for line in lines)
    assert "        continue-on-error: true" in lines
    assert "        timeout-minutes: 5" in lines
    assert "        working-directory: web" in lines
    assert 'pnpm --silent indexnow "$RUNNER_TEMP/live-page-fingerprints.json"' in run
    # No secret, token or new permission: the IndexNow key is public by design.
    assert "secrets." not in script and "GH_TOKEN" not in script and "${{" not in run
    assert "uses:" not in script


def test_the_page_fingerprints_are_written_by_the_build_before_its_html_check():
    package = (WORKFLOW.parents[2] / "web" / "package.json").read_text()
    build = package.split('"build":', 1)[1].split("\n", 1)[0]

    assert "node scripts/page-fingerprints.ts && node scripts/check-html.ts" in build
    assert build.index("drop-unscheduled-round.ts") < build.index("page-fingerprints.ts")
    assert '"indexnow": "node scripts/indexnow.ts"' in package


# --- The refresh input --------------------------------------------------------------------------

SOURCE_CHECK = "7. Check the injury sources"


def test_the_data_build_passes_the_refresh_on_only_when_it_is_set_and_shows_the_per_source_report():
    build = _step("deploy", "2. ")
    script = "\n".join(build)

    assert "          REFRESH: ${{ inputs.refresh }}" in build
    assert '${REFRESH:+--refresh "$REFRESH"} 2>&1 | tee' in script
    assert "grep -E '^Injury source · ' \"$RUNNER_TEMP/site-data.log\"" in script
    assert script.index("Injury source · ") < script.index('exit "$status"')
    run = script[script.index("run: |") :]
    assert "${{" not in run


def test_the_source_check_is_the_last_step_after_the_upload_and_reads_the_input_from_the_environment():
    names = [name for name, _ in _steps("deploy")]
    lines = _step("deploy", SOURCE_CHECK)
    script = "\n".join(lines)

    assert names[-2] == SOURCE_CHECK and names.index("5. Upload to Cloudflare Pages") < names.index(SOURCE_CHECK)
    # No `if:` and no continue-on-error: it runs only when the upload passed, and its failure is the run's.
    assert not any(line.strip().startswith("if:") for line in lines)
    assert "continue-on-error" not in script
    assert "          REFRESH: ${{ inputs.refresh }}" in lines
    assert "${{" not in script[script.index("run: |") :]
    assert "secrets." not in script
    # It names every press source the export reports.
    for name in injury_list.PRESS_NAMES:
        assert f'.name == "{name}"' in script


def _data_build(tmp_path, refresh: str, log: str, status: int) -> tuple[int, str, str]:
    """Run step 2's script with stand-ins for `python` and `elfantasy`: exit code, summary, the
    arguments `elfantasy` got. The stand-in prints `log` and exits with `status`."""
    lines = _step("deploy", "2. ")
    script = "\n".join(line[10:] for line in lines[lines.index("        run: |") + 1 :])
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    (tmp_path / "log.txt").write_text(log, encoding="utf-8")
    (bin_dir / "python").write_text("#!/bin/sh\nexit 0\n")
    (bin_dir / "elfantasy").write_text(
        f'#!/bin/sh\nprintf \'%s\\n\' "$@" > "{tmp_path}/args.txt"\ncat "{tmp_path}/log.txt"\nexit {status}\n')
    for stub in ("python", "elfantasy"):
        (bin_dir / stub).chmod(0o755)
    summary, github_env = tmp_path / "summary.md", tmp_path / "env"
    summary.touch()
    github_env.touch()
    env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "RUNNER_TEMP": str(tmp_path),
           "GITHUB_STEP_SUMMARY": str(summary), "GITHUB_ENV": str(github_env), "STAGE_START": "0",
           "REFRESH": refresh}
    done = subprocess.run(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
                          env=env, capture_output=True, text=True)
    return done.returncode, summary.read_text(), (tmp_path / "args.txt").read_text()


FAILED_LOG = """Injury source · Manual · read · 17 rows read, 0 rows skipped
Injury source · BasketNews · failed: the page could not be fetched: 403
Injury source · Basketballsphere · failed: timed out
some other line
network: 2 requests, 3236 answered from kept copies
"""


def test_the_data_build_lists_the_per_source_report_and_keeps_the_commands_exit_status(tmp_path):
    code, summary, args = _data_build(tmp_path, "injuries", FAILED_LOG, 1)

    assert code == 1
    assert "network: 2 requests, 3236 answered from kept copies" in summary
    assert "#### Injury sources" in summary
    assert "- Injury source · BasketNews · failed: the page could not be fetched: 403" in summary
    assert "- Injury source · Basketballsphere · failed: timed out" in summary
    assert "- Injury source · Manual · read · 17 rows read, 0 rows skipped" in summary
    assert "some other line" not in summary and "No per-source report." not in summary
    assert args.split("\n")[-3:-1] == ["--refresh", "injuries"]


def test_the_data_build_without_a_refresh_or_a_report_says_so_and_passes(tmp_path):
    code, summary, args = _data_build(tmp_path, "", "network: 0 requests, 5 answered from kept copies\n", 0)

    assert code == 0
    assert "No per-source report." in summary
    assert "--refresh" not in args


def _source_check(tmp_path, refresh: str, sources: list[dict]) -> tuple[int, str, str]:
    """Run the source check's script as the runner would: exit code, summary, output."""
    lines = _step("deploy", SOURCE_CHECK)
    start = lines.index("        run: |") + 1
    script = "\n".join(line[10:] for line in lines[start:])
    (tmp_path / "site-data").mkdir()
    (tmp_path / "site-data" / "injuries.json").write_text(json.dumps({"sources": sources}), encoding="utf-8")
    summary = tmp_path / "summary.md"
    summary.touch()
    env = {**os.environ, "RUNNER_TEMP": str(tmp_path), "GITHUB_STEP_SUMMARY": str(summary), "REFRESH": refresh}
    done = subprocess.run(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
                          env=env, capture_output=True, text=True)
    return done.returncode, summary.read_text(), done.stdout


def _source(name: str, read: bool, reason: str | None = None) -> dict:
    return {"name": name, "rank": 2, "read": read, "reason": reason, "rows_read": 3 if read else 0,
            "rows_skipped": 0, "updated": None}


ALL_READ = [_source("Manual", True), _source("BasketNews", True), _source("Basketballsphere", True),
            _source("Fantasy game", False, "game-injuries.json could not be read"), _source("Squad rule", True)]


def test_a_refresh_with_every_press_source_read_passes(tmp_path):
    code, summary, _ = _source_check(tmp_path, "injuries", ALL_READ)

    assert code == 0
    assert "Every injury source was read" in summary


def test_a_refresh_with_a_failed_press_source_fails_naming_it_and_the_reason(tmp_path):
    sources = [*ALL_READ]
    sources[2] = _source("Basketballsphere", False, "the page could not be fetched: 403")

    code, summary, out = _source_check(tmp_path, "injuries", sources)

    assert code == 1
    assert "- Basketballsphere: the page could not be fetched: 403" in summary
    assert "BasketNews" not in summary and "Fantasy game" not in summary
    assert "::error::" in out


@pytest.mark.parametrize("refresh", ["", "stats", "credits,stats"])
def test_a_run_without_injuries_never_fails_on_an_injury_source(tmp_path, refresh):
    sources = [_source("BasketNews", False, "blocked"), _source("Basketballsphere", False, "blocked")]

    code, summary, _ = _source_check(tmp_path, refresh, sources)

    assert code == 0 and summary == ""


def test_injuries_among_other_parts_still_checks(tmp_path):
    sources = [_source("BasketNews", False, "blocked"), _source("Basketballsphere", True)]

    assert _source_check(tmp_path, "stats,injuries", sources)[0] == 1


# --- The stats refresh: games added, problem games ------------------------------------------------

BOX_CHECK = "8. Check the box scores"
GAMES_ADDED = "List the games added"

PROBLEM_LOG = """Injury source · Manual · read · 17 rows read, 0 rows skipped
Box score problem · E2026-151 · the players' points add up to MAD 80, BAR 74; the score is 84-74
Box score problem · E2026-152 · no box-score lines
network: 40 requests, 3236 answered from kept copies
"""


def test_the_data_build_lists_the_problem_games(tmp_path):
    code, summary, _ = _data_build(tmp_path, "stats", PROBLEM_LOG, 0)

    assert code == 0
    assert "#### Problem games" in summary
    assert "- E2026-151 · the players' points add up to MAD 80, BAR 74; the score is 84-74" in summary
    assert "- E2026-152 · no box-score lines" in summary


def test_the_data_build_with_no_problem_game_says_none(tmp_path):
    code, summary, _ = _data_build(tmp_path, "stats", FAILED_LOG, 0)

    assert code == 0
    problems = summary[summary.index("#### Problem games"):]
    assert problems.splitlines()[1] == "None."


def test_a_failed_data_build_says_no_game_was_added(tmp_path):
    code, summary, _ = _data_build(tmp_path, "stats", "network: 3 requests, 0 answered from kept copies\n", 1)

    assert code == 1
    problems = summary[summary.index("#### Problem games"):]
    assert "nothing was built, so no game was added" in problems.splitlines()[1]


def test_the_games_added_are_listed_after_the_data_build_and_before_the_upload_from_the_environment():
    names = [name for name, _ in _steps("deploy")]
    lines = _step("deploy", GAMES_ADDED)
    script = "\n".join(lines)

    assert names.index("2. Build the site data") < names.index(GAMES_ADDED) < names.index("5. Upload to Cloudflare Pages")
    assert not any(line.strip().startswith("if:") for line in lines)
    assert "continue-on-error" not in script and "${{" not in script and "secrets." not in script
    assert "https://eurofantasyhoops.com/status.json" in script


def _games_added(tmp_path, built: list[str], live: list[str] | None) -> tuple[int, str]:
    """Run the games-added step with a stand-in `curl` serving the live status.json, or failing when
    ``live`` is None: exit code, summary."""
    lines = _step("deploy", GAMES_ADDED)
    script = "\n".join(line[10:] for line in lines[lines.index("        run: |") + 1 :])
    (tmp_path / "site-data").mkdir()
    (tmp_path / "site-data" / "status.json").write_text(json.dumps({"games_with_stats": built}), encoding="utf-8")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    if live is None:
        curl = "#!/bin/sh\nexit 22\n"
    else:
        (tmp_path / "live.json").write_text(json.dumps({"games_with_stats": live}), encoding="utf-8")
        curl = (f'#!/bin/sh\nwhile [ $# -gt 0 ]; do [ "$1" = "-o" ] && cp "{tmp_path}/live.json" "$2"; shift; done\n')
    (bin_dir / "curl").write_text(curl)
    (bin_dir / "curl").chmod(0o755)
    summary = tmp_path / "summary.md"
    summary.touch()
    env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "RUNNER_TEMP": str(tmp_path),
           "GITHUB_STEP_SUMMARY": str(summary)}
    done = subprocess.run(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
                          env=env, capture_output=True, text=True)
    return done.returncode, summary.read_text()


def test_the_games_added_are_those_the_live_site_lacked(tmp_path):
    code, summary = _games_added(tmp_path, ["E2026-149", "E2026-150", "E2026-151"], ["E2026-149"])

    assert code == 0
    assert summary.splitlines() == ["#### Games added", "- E2026-150", "- E2026-151"]


def test_no_game_added_says_none(tmp_path):
    code, summary = _games_added(tmp_path, ["E2026-149"], ["E2026-149"])

    assert code == 0
    assert summary.splitlines() == ["#### Games added", "None."]


def test_a_live_status_that_cannot_be_read_is_said_so_and_stops_nothing(tmp_path):
    code, summary = _games_added(tmp_path, ["E2026-149"], None)

    assert code == 0
    assert summary.splitlines()[0] == "#### Games added"
    assert "could not be read" in summary.splitlines()[1]


def test_the_box_score_check_is_the_last_step_after_the_upload_and_reads_the_input_from_the_environment():
    names = [name for name, _ in _steps("deploy")]
    lines = _step("deploy", BOX_CHECK)
    script = "\n".join(lines)

    assert names[-1] == BOX_CHECK and names.index("5. Upload to Cloudflare Pages") < names.index(BOX_CHECK)
    assert not any(line.strip().startswith("if:") for line in lines)
    assert "continue-on-error" not in script
    assert "          REFRESH: ${{ inputs.refresh }}" in lines
    assert "${{" not in script[script.index("run: |") :]
    assert "secrets." not in script


def _box_check(tmp_path, refresh: str, log: str) -> tuple[int, str, str]:
    """Run the box-score check's script on a data-build log: exit code, summary, output."""
    lines = _step("deploy", BOX_CHECK)
    script = "\n".join(line[10:] for line in lines[lines.index("        run: |") + 1 :])
    (tmp_path / "site-data.log").write_text(log, encoding="utf-8")
    summary = tmp_path / "summary.md"
    summary.touch()
    env = {**os.environ, "RUNNER_TEMP": str(tmp_path), "GITHUB_STEP_SUMMARY": str(summary), "REFRESH": refresh}
    done = subprocess.run(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
                          env=env, capture_output=True, text=True)
    return done.returncode, summary.read_text(), done.stdout


@pytest.mark.parametrize("refresh", ["stats", "injuries,stats", "stats,injuries"])
def test_a_stats_refresh_with_a_problem_game_fails_after_the_upload(tmp_path, refresh):
    code, _, out = _box_check(tmp_path, refresh, PROBLEM_LOG)

    assert code == 1
    assert "::error::" in out


def test_a_stats_refresh_with_every_box_score_good_passes(tmp_path):
    code, summary, _ = _box_check(tmp_path, "stats", FAILED_LOG)

    assert code == 0
    assert "8. Every played game's box score is on the site" in summary


@pytest.mark.parametrize("refresh", ["", "injuries"])
def test_a_run_without_stats_never_fails_on_a_box_score(tmp_path, refresh):
    code, summary, _ = _box_check(tmp_path, refresh, PROBLEM_LOG)

    assert code == 0 and summary == ""
