"""The deploy workflow's translation of the injury wording shown as written keeps to its trust model.

A new secret, the owner's Claude subscription token, and untrusted source wording meet in one step.
These tests pin that the token reaches only that step and only as the variable Claude Code reads,
that the step runs only on main, after the data export and before the site build, that it is skipped
without the secret, that no failure of it stops the deploy, and that the Claude Code runs get no tools.
The workflow is read as text, as in ``test_deploy_workflow``; the step's script is run with bash and a
stand-in ``elfantasy`` to check what it does.
"""

from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path

import pytest

import test_deploy_workflow as deploy
import test_scheduled_workflow as scheduled
from elfantasy import phrase_translation

TOKEN = "CLAUDE_CODE_OAUTH_TOKEN"
TRANSLATE = "Translate new injury wording"
INSTALL = "Install Claude Code"
RESTORE = "Restore the injury phrase list"
CHANGED = "Note whether the injury phrase list changed"
SAVE = "Save the injury phrase list"
ON_MAIN = "github.ref == 'refs/heads/main'"


def _names():
    return [name for name, _ in deploy._steps("deploy")]


def _script(name: str) -> str:
    lines = deploy._step("deploy", name)
    start = next(i for i, line in enumerate(lines) if line.strip() == "run: |")
    return "\n".join(line[10:] for line in lines[start + 1 :] if not line.lstrip().startswith("#"))


def test_a_call_may_pass_the_token_as_the_last_optional_secret():
    on = deploy._section("on")
    call = on[on.index("  workflow_call:") + 1 : on.index("  workflow_dispatch:")]
    secrets = call[call.index("    secrets:") + 1 :]

    keys = deploy._keys(secrets, 6)
    assert set(keys[:4]) == deploy.SECRETS and keys[4:] == ["YOUTUBE_API_KEY", TOKEN]
    assert secrets[secrets.index(f"      {TOKEN}:") + 1].strip() == "required: false"


def test_the_scheduled_jobs_pass_the_token_by_name():
    for job in ("refresh", "deploy-credits"):
        lines = scheduled._job(job)
        secrets = lines[lines.index("    secrets:") + 1 :]
        assert secrets[-1] == f"      {TOKEN}: ${{{{ secrets.{TOKEN} }}}}"


def test_the_token_reaches_only_the_translation_step_as_the_variable_claude_code_reads():
    where = {name: re.findall(r"secrets\.(\w+)", "\n".join(lines)) for name, lines in deploy._steps("deploy")}

    assert [name for name, found in where.items() if TOKEN in found] == [TRANSLATE]
    assert where[TRANSLATE] == [TOKEN]
    step = deploy._step("deploy", TRANSLATE)
    assert f"          {TOKEN}: ${{{{ secrets.{TOKEN} }}}}" in step
    assert deploy.TEXT.count(f"secrets.{TOKEN}") == 1


def test_the_token_is_never_printed_or_written_to_a_file():
    script = _script(TRANSLATE)

    assert [line for line in script.splitlines() if f"${TOKEN}" in line] == [f'if [ -z "${TOKEN}" ]; then']
    assert "set -x" not in deploy.TEXT and "env |" not in deploy.TEXT and "printenv" not in deploy.TEXT


def test_the_translation_runs_after_the_data_export_and_before_the_site_build_only_on_main():
    names = _names()

    assert names.index("2. Build the site data") < names.index("Set up Node (version from web/package.json)")
    assert names.index("Set up Node (version from web/package.json)") < names.index(RESTORE)
    assert names.index(RESTORE) < names.index(INSTALL) < names.index(TRANSLATE) < names.index(CHANGED) < names.index(SAVE)
    assert names.index(SAVE) < names.index("3. Build the site")
    for name in (RESTORE, INSTALL, TRANSLATE):
        assert f"        if: {ON_MAIN}" in deploy._step("deploy", name), name
    assert f"        if: {ON_MAIN} && steps.phrases.outcome != 'skipped'" in deploy._step("deploy", CHANGED)
    assert f"        if: {ON_MAIN} && steps.phrase-list.outputs.changed == 'true'" in deploy._step("deploy", SAVE)


def test_no_failure_of_the_translation_stops_the_deploy():
    for name in (INSTALL, TRANSLATE, SAVE):
        step = deploy._step("deploy", name)
        assert "        continue-on-error: true" in step, name
    assert "        timeout-minutes: 15" in deploy._step("deploy", TRANSLATE)
    assert "        timeout-minutes: 5" in deploy._step("deploy", INSTALL)


def test_claude_code_is_installed_pinned_before_the_token_is_in_reach():
    install = deploy._step("deploy", INSTALL)

    assert "secrets." not in "\n".join(install)
    assert re.search(r"npm install --global @anthropic-ai/claude-code@\d+\.\d+\.\d+$", "\n".join(install), re.M)


def test_the_phrase_list_has_its_own_cache_entry_apart_from_the_league_cache():
    restore, save = "\n".join(deploy._step("deploy", RESTORE)), "\n".join(deploy._step("deploy", SAVE))

    for step in (restore, save):
        assert "path: ${{ runner.temp }}/injury-phrases\n" in step + "\n"
        assert "key: injury-phrases-${{ github.run_id }}" in step
        assert "league-cache" not in step
    assert "restore-keys: injury-phrases-" in restore
    assert "uses: actions/cache/restore@" in restore and "uses: actions/cache/save@" in save
    assert "injury-phrases" not in "\n".join(deploy._step("deploy", "Save the league cache"))


def test_the_claude_code_runs_get_no_tools():
    command = phrase_translation.CLAUDE_COMMAND

    assert command[command.index("--tools") + 1] == ""
    assert "--strict-mcp-config" in command and "--disable-slash-commands" in command
    assert not any(flag in command for flag in ("--allowedTools", "--allowed-tools", "--mcp-config", "--add-dir",
                                                "--dangerously-skip-permissions", "--permission-mode"))
    assert "claude" not in _script(TRANSLATE).replace("CLAUDE_CODE_OAUTH_TOKEN", "")


# --- The step's script, run ------------------------------------------------------------------------


def _run(tmp_path: Path, token: str, elfantasy: str) -> tuple[subprocess.CompletedProcess, Path, Path]:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    (bin_dir / "elfantasy").write_text(f"#!/usr/bin/env bash\necho \"elfantasy $*\" >> \"$RUNNER_TEMP/calls\"\n{elfantasy}\n")
    (bin_dir / "elfantasy").chmod(0o755)
    summary, output = tmp_path / "summary.md", tmp_path / "output"
    env = {
        "PATH": f"{bin_dir}:{os.environ['PATH']}", "RUNNER_TEMP": str(tmp_path), TOKEN: token,
        "PHRASE_LIST": str(tmp_path / "injury-phrases" / "phrases.json"),
        "GITHUB_STEP_SUMMARY": str(summary), "GITHUB_OUTPUT": str(output),
    }
    translate = subprocess.run(["bash", "-e", "-c", _script(TRANSLATE)], env=env, capture_output=True, text=True)
    changed = subprocess.run(["bash", "-e", "-c", _script(CHANGED)], env=env, capture_output=True, text=True)
    assert changed.returncode == 0, changed.stderr
    return translate, summary, output


def test_without_the_secret_the_step_is_skipped_and_says_so(tmp_path):
    done, summary, output = _run(tmp_path, "", "exit 0")

    assert done.returncode == 0
    assert not (tmp_path / "calls").exists()
    assert "not translated" in summary.read_text() and TOKEN in summary.read_text()
    assert not output.exists() or "changed=true" not in output.read_text()


def test_with_the_secret_it_translates_into_the_site_data_and_notes_a_changed_list(tmp_path):
    write = 'mkdir -p "$(dirname "$PHRASE_LIST")"; echo "{\\"phrases\\": {}}" > "$PHRASE_LIST"'
    done, _, output = _run(tmp_path, "sk-ant-oat-test", write)

    assert done.returncode == 0, done.stderr
    assert (tmp_path / "calls").read_text().split() == [
        "elfantasy", "translate-phrases", "--site-data", f"{tmp_path}/site-data", "--saved", f"{tmp_path}/injury-phrases/phrases.json"]
    assert "changed=true" in output.read_text()
    assert "sk-ant-oat-test" not in done.stdout + done.stderr


def test_an_unchanged_list_is_not_saved_again(tmp_path):
    (tmp_path / "injury-phrases").mkdir()
    (tmp_path / "injury-phrases" / "phrases.json").write_text('{"phrases": {}}')

    done, _, output = _run(tmp_path, "sk-ant-oat-test", "exit 0")

    assert done.returncode == 0
    assert not output.exists() or "changed=true" not in output.read_text()


def test_a_failed_translation_still_saves_what_it_approved_before_it_failed(tmp_path):
    write = 'mkdir -p "$(dirname "$PHRASE_LIST")"; echo "{\\"phrases\\": {}}" > "$PHRASE_LIST"; exit 1'
    done, _, output = _run(tmp_path, "sk-ant-oat-test", write)

    assert done.returncode == 1
    assert "changed=true" in output.read_text()
