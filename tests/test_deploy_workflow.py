"""The `deploy` workflow keeps to its trust model.

It uploads the live site with a Cloudflare token, so these tests pin what may start it, what it may
build, which permission its token has, which actions it runs, and which step sees which secret.
GitHub Actions cannot run on this machine; the real run is checked after the first push to main.

No YAML library is installed, so the file is read as text: top-level sections by their column-0
keys, and the deploy job's steps split at their `- name:` lines.
"""

import re
from pathlib import Path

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


def test_the_triggers_are_the_checks_run_a_call_and_a_hand_start():
    on = _section("on")

    assert _keys(on, 2) == ["workflow_run", "workflow_call", "workflow_dispatch"]
    assert [line.strip() for line in on[: on.index("  workflow_call:")]][1:] == [
        "workflows: [checks]",
        "types: [completed]",
        "branches: [main]",
    ]
    # A hand start takes no inputs.
    assert on[-1] == "  workflow_dispatch:"


def test_a_call_declares_refresh_and_ref_and_requires_exactly_the_four_secrets():
    on = _section("on")
    call = on[on.index("  workflow_call:") + 1 : on.index("  workflow_dispatch:")]
    inputs = call[call.index("    inputs:") + 1 : call.index("    secrets:")]
    secrets = call[call.index("    secrets:") + 1 :]

    assert _keys(inputs, 6) == ["refresh", "ref"]
    assert [line.strip() for line in inputs if "default:" in line] == ['default: ""', 'default: ""']
    assert set(_keys(secrets, 6)) == SECRETS and len(_keys(secrets, 6)) == 4
    assert [line.strip() for line in secrets if "required" in line] == ["required: true"] * 4


def test_a_checks_run_starts_a_deploy_only_when_it_passed_for_a_push_to_main_of_this_repository():
    deploy = _job("deploy")
    condition = " ".join(line.strip() for line in deploy[deploy.index("    if: >-") + 1 : deploy.index("    runs-on: ubuntu-latest")])

    assert condition == (
        "github.event_name != 'workflow_run' || ( "
        "github.event.workflow_run.conclusion == 'success' && "
        "github.event.workflow_run.event == 'push' && "
        "github.event.workflow_run.head_branch == 'main' && "
        "github.event.workflow_run.head_repository.full_name == github.repository)"
    )


def test_the_first_step_refuses_a_run_off_main_and_a_commit_not_on_mains_history():
    name, lines = _steps("deploy")[0]
    script = "\n".join(lines)

    assert name == "Decide the commit to build"
    assert 'if [ "$RUN_REF" != "refs/heads/main" ]' in script
    assert "CHECKED_SHA: ${{ github.event.workflow_run.head_sha }}" in script
    assert 'gh api "repos/$REPO/compare/main...$sha" --jq .status' in script
    assert 'if [ -n "$REFRESH" ]; then' in script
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
    ]
    assert names.index("Decide the commit to build") < names.index("1. Check out the commit")
    checkout = _step("deploy", "1. ")
    assert "          ref: ${{ steps.commit.outputs.sha }}" in checkout
    assert "          persist-credentials: false" in checkout
    assert "pnpm --dir web check:deploy" in "\n".join(_step("deploy", "4. "))
    assert "--previous-news https://eurofantasyhoops.com/data/news.json" in "\n".join(_step("deploy", "2. "))


def test_no_step_continues_after_a_failure_or_runs_on_failure_except_the_cache_save():
    # Only saving the league cache runs after a failure, and its own failure is ignored; it
    # uploads nothing, and every step after it still needs all earlier steps to have passed.
    others = "\n".join(line for name, lines in _steps("deploy") if name != "Save the league cache" for line in lines)
    save = _step("deploy", "Save the league cache")

    assert "continue-on-error" not in others
    assert "always()" not in others and "failure()" not in others
    assert "        if: always()" in save and "        continue-on-error: true" in save


def test_each_secret_reaches_only_its_step():
    where = {
        name: set(re.findall(r"secrets\.(\w+)", "\n".join(lines)))
        for name, lines in _steps("deploy") + _steps("accuracy-warnings")
    }

    assert {name: found for name, found in where.items() if found} == {
        "3. Build the site": {"NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"},
        "5. Upload to Cloudflare Pages": {"CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"},
    }
    assert "ELFANTASY_DUNKEST_TOKEN" not in TEXT
    assert "secrets: inherit" not in TEXT


def test_the_token_reads_the_repository_and_only_the_issue_job_writes_issues():
    assert _section("permissions") == ["  contents: read"]
    deploy, issue = _job("deploy"), _job("accuracy-warnings")
    assert deploy[deploy.index("    permissions:") + 1] == "      contents: read"
    assert issue[issue.index("    permissions:") + 1] == "      issues: write"
    grants = [line.strip() for line in LINES if re.match(r"^\s+[\w-]+: (read|write)$", line)]
    assert sorted(grants) == ["contents: read", "contents: read", "issues: write"]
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


def test_the_issue_says_the_deploy_went_ahead_only_when_it_did():
    lines = _step("accuracy-warnings", "Open or update the issue")
    script = "\n".join(lines)
    run = script[script.index("run: |") :]

    assert "          DEPLOY_RESULT: ${{ needs.deploy.result }}" in lines
    # The result reaches the script through the environment, never pasted into its text.
    assert "${{" not in run
    assert 'if [ "$DEPLOY_RESULT" = "success" ]; then' in run
    assert "The deploy went ahead" in run and "The deploy did not finish" in run


def test_the_league_cache_is_restored_before_the_data_build_and_saved_after_it():
    names = [name for name, _ in _steps("deploy")]
    restore, build, save = (_step("deploy", n) for n in ("Restore the league cache", "2. ", "Save the league cache"))

    assert names.index("Restore the league cache") + 1 == names.index("2. Build the site data")
    assert names.index("Save the league cache") == names.index("2. Build the site data") + 1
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
