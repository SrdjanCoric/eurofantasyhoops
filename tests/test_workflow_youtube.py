"""The YouTube Data API key reaches only the deploy's site-data build step, and only on main.

The key is an optional secret of the deploy's reusable-workflow contract, passed by name by the two
scheduled jobs that call the deploy. The workflows are read as text, as in ``test_deploy_workflow``.
"""

from __future__ import annotations

import re

import test_deploy_workflow as deploy
import test_scheduled_workflow as scheduled

KEY = "YOUTUBE_API_KEY"
DATA = "2. Build the site data"


def test_a_call_may_pass_the_key_as_an_optional_secret_just_before_the_claude_token():
    on = deploy._section("on")
    call = on[on.index("  workflow_call:") + 1 : on.index("  workflow_dispatch:")]
    secrets = call[call.index("    secrets:") + 1 :]

    keys = deploy._keys(secrets, 6)
    assert keys[-2:] == [KEY, "CLAUDE_CODE_OAUTH_TOKEN"]
    assert secrets[secrets.index(f"      {KEY}:") + 1].strip() == "required: false"


def test_both_scheduled_deploy_calls_pass_the_key_by_name_before_the_claude_token():
    for job in ("refresh", "deploy-credits"):
        lines = scheduled._job(job)
        secrets = lines[lines.index("    secrets:") + 1 :]
        assert secrets[-2:] == [f"      {KEY}: ${{{{ secrets.{KEY} }}}}",
                                "      CLAUDE_CODE_OAUTH_TOKEN: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}"]


def test_the_injury_check_gets_no_key():
    assert KEY not in "\n".join(scheduled._job("injury-check"))


def test_the_key_reaches_only_the_data_build_step_and_only_on_main():
    where = {name: re.findall(r"secrets\.(\w+)", "\n".join(lines)) for name, lines in deploy._steps("deploy")}

    assert [name for name, found in where.items() if KEY in found] == [DATA]
    assert deploy._step("deploy", DATA).count(
        f"          {KEY}: ${{{{ github.ref == 'refs/heads/main' && secrets.{KEY} || '' }}}}") == 1
    assert deploy.TEXT.count(f"secrets.{KEY}") == 1


def test_the_key_is_never_printed_or_named_in_the_script():
    lines = deploy._step("deploy", DATA)
    script = "\n".join(line for line in lines[lines.index("        run: |") + 1 :] if not line.lstrip().startswith("#"))

    assert KEY not in script
    assert "set -x" not in deploy.TEXT and "env |" not in deploy.TEXT and "printenv" not in deploy.TEXT


def test_the_data_build_keeps_the_live_sites_video_through_previous_video(tmp_path):
    code, _, args = deploy._data_build(tmp_path, "", "network: 0 requests, 0 answered from kept copies\n", 0)

    assert code == 0
    listed = args.split("\n")
    assert listed[listed.index("--previous-video") + 1] == "https://eurofantasyhoops.com/data/latest-video.json"
