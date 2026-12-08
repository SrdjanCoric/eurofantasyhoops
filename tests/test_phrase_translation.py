"""``elfantasy translate-phrases``: injury wording shown as written, translated during the scheduled build.

The site data comes from the real producers: injury entries copied from the committed sample export
with note parts from :func:`injury_list.note_parts`, and the news feed from :func:`news_feed.build`
through the helpers of ``test_news_feed``; both are checked against their schemas. Claude Code is
replaced by fakes that answer as the translator and the reviewer would; nothing reaches a model.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import jsonschema
import pytest

import test_site_data
from elfantasy import cli, phrase_translation as pt
from elfantasy import injury_list as il
from test_news_feed import entry, feed, injuries_doc, player, previous, row

SCHEMA = json.loads((test_site_data.SCHEMAS / "injury-phrases.schema.json").read_text(encoding="utf-8"))
LANGS = ["es", "sr", "el"]


def source_wording(text: str) -> dict:
    """Note parts whose reason is the source's injury field as written."""
    return il.note_parts("out", [16], False, reason="injury", injury_type=text, type_from_field=True)


def owners_note(text: str) -> dict:
    return il.note_parts("out", [16], False, own_note=text, reason="injury", injury_type="Knee")


def site_dir(tmp_path: Path, *parts: dict, news_parts: tuple[dict, ...] = ()) -> Path:
    """A site-data folder with one injury entry per note parts and one news item per news parts."""
    out = tmp_path / "site-data"
    out.mkdir(parents=True)
    entries = [entry(f"{i:06d}", "out", note_parts=p) for i, p in enumerate(parts)]
    (out / "injuries.json").write_text(json.dumps(injuries_doc(*entries)), encoding="utf-8")
    people = [player(f"9{i:05d}", f"Player {i}") for i in range(len(news_parts))]
    news = feed(previous({p["code"]: row("fit") for p in people}),
                [entry(p["code"], "out", note_parts=parts) for p, parts in zip(people, news_parts)], people=people)
    assert len(news["items"]) == len(news_parts)
    (out / "news.json").write_text(json.dumps(news), encoding="utf-8")
    (out / pt.FILE).write_text(json.dumps(pt.EMPTY), encoding="utf-8")
    return out


class Model:
    """Claude Code as the translator or the reviewer: answers from a table, records every prompt."""

    def __init__(self, answer):
        self.answer = answer
        self.prompts: list[str] = []

    def __call__(self, prompt: str) -> str:
        self.prompts.append(prompt)
        answer = self.answer(prompt)
        if isinstance(answer, Exception):
            raise answer
        return answer if isinstance(answer, str) else json.dumps(answer, ensure_ascii=False)


def translator(versions: dict[str, str] | None = None):
    """Answers with the given versions for the languages asked, or "<lang>: <phrase>"."""
    def answer(prompt):
        asked = [lang for lang in LANGS if f'"{lang}"' in prompt.split("Answer")[-1]]
        phrase = json.loads(prompt.rsplit("\n", 1)[-1])
        return {lang: (versions or {}).get(lang, f"{lang}: {phrase}") for lang in asked}
    return Model(answer)


def reviewer(verdicts: dict[str, str] | None = None):
    def answer(prompt):
        versions = json.loads(prompt.rsplit("\n", 1)[-1])
        return {lang: (verdicts or {}).get(lang, "approve") for lang in versions}
    return Model(answer)


def run(folder: Path, saved: Path, translate=None, review=None) -> tuple[Model, Model, list[str]]:
    translate = translate or translator()
    review = review or reviewer()
    said: list[str] = []
    pt.run(folder, saved, translate=translate, review=review, say=said.append)
    return translate, review, said


def shown(folder: Path) -> dict[str, dict]:
    doc = json.loads((folder / pt.FILE).read_text(encoding="utf-8"))
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    return {p["key"]: {lang: p[lang] for lang in LANGS} for p in doc["phrases"]}


def saved_list(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))["phrases"]


# --- Which phrases are new ------------------------------------------------------------------------


def test_the_phrases_are_the_sources_own_wording_and_the_owners_notes_from_injuries_then_news(tmp_path):
    folder = site_dir(
        tmp_path,
        source_wording("plantar fasciitis"),
        il.note_parts("out", [16], False, reason="injury", injury_type="Knee", type_from_field=True),
        owners_note("Rested after a long trip."),
        source_wording("Plantar  Fasciitis."),
        news_parts=(source_wording("Sore toe after a dunk"), owners_note("Rested after a long trip.")),
    )

    assert pt.found(folder) == ["Plantar fasciitis", "Rested after a long trip.", "Sore toe after a dunk"]


def test_a_phrase_key_is_lower_case_single_spaced_without_a_full_stop_as_the_site_keys_it():
    assert pt.phrase_key("  Knee   DISCOMFORT. ") == "knee discomfort"
    assert pt.phrase_key("Out after surgery. Back in March.") == "out after surgery. back in march"


def test_the_committed_reviewed_lists_are_read_for_every_language():
    lists = pt.committed()

    assert sorted(lists) == sorted(LANGS)
    assert lists["sr"]["knee injury"] == "povreda kolena"
    assert lists["es"]["knee discomfort"] == "molestias en la rodilla"
    assert lists["el"]["ankle injury"] == "τραυματισμός στον αστράγαλο"
    for lang, phrases in lists.items():
        ts = (pt.WEB_LIB / f"injury-phrases-{lang}.ts").read_text(encoding="utf-8")
        entries = [line for line in ts.splitlines() if line.startswith('  "') and '": "' in line]
        assert len(phrases) == len(entries) > 10, lang


def test_the_never_translated_terms_are_read_from_the_sites_list():
    terms = pt.never_translated()

    assert {"PIR", "Euroleague", "Dunkest", "Starts L3"} <= set(terms)


def test_a_phrase_in_every_committed_list_is_never_sent_and_one_in_some_is_sent_for_the_rest(tmp_path, monkeypatch):
    lists = {"es": {"knee injury": "lesión en la rodilla"}, "sr": {"knee injury": "povreda kolena", "sore toe": "bol u prstu"},
             "el": {"knee injury": "τραυματισμός στο γόνατο"}}
    monkeypatch.setattr(pt, "committed", lambda: lists)
    folder = site_dir(tmp_path, source_wording("Knee injury"), source_wording("Sore toe"))

    translate, review, _ = run(folder, tmp_path / "saved.json")

    assert len(translate.prompts) == 1
    assert '"Sore toe"' in translate.prompts[0]
    assert sorted(saved_list(tmp_path / "saved.json")["sore toe"]) == ["el", "es", "text"]
    assert shown(folder) == {"sore toe": {"es": "es: Sore toe", "sr": None, "el": "el: Sore toe"}}


def test_a_saved_version_is_never_sent_again(tmp_path):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))
    saved = tmp_path / "saved.json"
    run(folder, saved, review=reviewer({"sr": "reject"}))

    translate, _, _ = run(folder, saved)
    assert len(translate.prompts) == 1
    assert '"sr"' in translate.prompts[0].split("Answer")[-1]
    assert '"es"' not in translate.prompts[0].split("Answer")[-1]

    translate, review, _ = run(folder, saved)
    assert translate.prompts == review.prompts == []
    assert shown(folder)["plantar fasciitis"] == {"es": "es: Plantar fasciitis", "sr": "sr: Plantar fasciitis", "el": "el: Plantar fasciitis"}


@pytest.mark.parametrize("content", [None, "not json", '{"phrases": []}', '{"phrases": {"x": "y"}}'])
def test_a_lost_or_unreadable_saved_list_translates_the_phrases_again(tmp_path, content):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))
    saved = tmp_path / "cache" / "phrases.json"
    if content is not None:
        saved.parent.mkdir()
        saved.write_text(content, encoding="utf-8")

    translate, _, _ = run(folder, saved)

    assert len(translate.prompts) == 1
    assert sorted(saved_list(saved)["plantar fasciitis"]) == ["el", "es", "sr", "text"]


# --- Translate, then review ---------------------------------------------------------------------


def test_the_translator_is_asked_for_each_language_in_json_with_the_terms_and_names_kept(tmp_path):
    folder = site_dir(tmp_path, owners_note("Rested by Euroleague doctors."))

    translate, _, _ = run(folder, tmp_path / "saved.json")

    (prompt,) = translate.prompts
    assert "Spanish (Spain)" in prompt and "Serbian (Latin script" in prompt and "Greek" in prompt
    assert '{"es": "…", "sr": "…", "el": "…"}' in prompt
    assert "PIR" in prompt and "Starts L3" in prompt and "name" in prompt
    assert "Plantar fasciitis" in prompt
    assert prompt.rsplit("\n", 1)[-1] == json.dumps("Rested by Euroleague doctors.", ensure_ascii=False)


def test_the_reviewer_sees_only_the_phrase_and_the_versions_and_answers_per_language(tmp_path):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"), source_wording("Sore toe"))

    _, review, _ = run(folder, tmp_path / "saved.json")

    first = review.prompts[0]
    assert '"approve"' in first and '"reject"' in first
    assert json.dumps("Plantar fasciitis") in first and "Sore toe" not in first
    assert json.loads(first.rsplit("\n", 1)[-1]) == {lang: f"{lang}: Plantar fasciitis" for lang in LANGS}


def test_only_approved_versions_are_saved_and_shown_each_language_on_its_own(tmp_path):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))
    saved = tmp_path / "saved.json"

    run(folder, saved, review=reviewer({"es": "approve", "sr": "reject", "el": "approve"}))

    assert saved_list(saved) == {"plantar fasciitis": {"text": "Plantar fasciitis", "es": "es: Plantar fasciitis", "el": "el: Plantar fasciitis"}}
    assert shown(folder) == {"plantar fasciitis": {"es": "es: Plantar fasciitis", "sr": None, "el": "el: Plantar fasciitis"}}


def test_a_version_is_saved_without_its_closing_full_stop_as_the_site_adds_one(tmp_path):
    folder = site_dir(tmp_path, owners_note("Rested after a long trip."))

    run(folder, tmp_path / "saved.json", translate=translator({"es": "Descansó tras un largo viaje.", "sr": " Odmara. ", "el": "Ξεκουράζεται"}))

    assert shown(folder)["rested after a long trip"] == {"es": "Descansó tras un largo viaje", "sr": "Odmara", "el": "Ξεκουράζεται"}


# --- The situation table --------------------------------------------------------------------------

BAD_ANSWERS = [
    ("not JSON", "Here you go: es = lesión"),
    ("JSON in a code fence", '```json\n{"es": "a", "sr": "b", "el": "c"}\n```'),
    ("a list", '["a", "b", "c"]'),
]


@pytest.mark.parametrize(("why", "answer"), BAD_ANSWERS)
def test_a_translator_answer_that_is_not_json_in_the_stated_shape_fails_every_language(tmp_path, why, answer):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))

    _, review, said = run(folder, tmp_path / "saved.json", translate=Model(lambda prompt: answer))

    assert review.prompts == []
    assert shown(folder) == {}
    assert any("Plantar fasciitis" in line and "failed" in line for line in said)


@pytest.mark.parametrize(
    "version", ["", "   ", "x" * 301, 7, None], ids=["empty", "blank", "over 300 characters", "a number", "null"])
def test_an_empty_too_long_or_missing_version_fails_that_language_only(tmp_path, version):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))
    answer = {"es": version, "sr": "povreda", "el": "τραυματισμός"}

    _, review, _ = run(folder, tmp_path / "saved.json", translate=Model(lambda prompt: answer))

    assert json.loads(review.prompts[0].rsplit("\n", 1)[-1]) == {"sr": "povreda", "el": "τραυματισμός"}
    assert shown(folder) == {"plantar fasciitis": {"es": None, "sr": "povreda", "el": "τραυματισμός"}}


def test_a_version_of_exactly_300_characters_is_kept(tmp_path):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))

    run(folder, tmp_path / "saved.json", translate=translator({"es": "x" * 300}))

    assert shown(folder)["plantar fasciitis"]["es"] == "x" * 300


@pytest.mark.parametrize(
    ("answer", "approved"),
    [('{"es": "approve", "sr": "yes"}', ["es"]), ("approve all", []), ('{"es": "approve", "sr": "approve", "el": true}', ["es", "sr"]),
     ('["approve", "approve", "approve"]', [])],
)
def test_a_reviewer_answer_other_than_approve_for_a_language_saves_nothing_for_it(tmp_path, answer, approved):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))

    run(folder, tmp_path / "saved.json", review=Model(lambda prompt: answer))

    expected = {lang: f"{lang}: Plantar fasciitis" if lang in approved else None for lang in LANGS}
    assert shown(folder).get("plantar fasciitis") == (expected if approved else None)


@pytest.mark.parametrize("side", ["translator", "reviewer"])
def test_claude_code_failing_shows_the_phrase_as_written_and_tries_again_next_run(tmp_path, side):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))
    saved = tmp_path / "saved.json"
    broken = Model(lambda prompt: pt.AskFailed("Claude Code exited with status 1"))

    _, _, said = run(folder, saved, **({"translate": broken} if side == "translator" else {"review": broken}))

    assert shown(folder) == {}
    assert any("Claude Code exited with status 1" in line for line in said)
    translate, _, _ = run(folder, saved)
    assert len(translate.prompts) == 1 and shown(folder)["plantar fasciitis"]["sr"] == "sr: Plantar fasciitis"


def test_a_rejected_version_is_tried_again_next_run(tmp_path):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))
    saved = tmp_path / "saved.json"
    run(folder, saved, review=reviewer({lang: "reject" for lang in LANGS}))
    assert shown(folder) == {}

    translate, _, _ = run(folder, saved)

    assert len(translate.prompts) == 1
    assert shown(folder)["plantar fasciitis"] == {lang: f"{lang}: Plantar fasciitis" for lang in LANGS}


def test_one_phrase_failing_does_not_stop_the_next(tmp_path):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"), source_wording("Sore toe"))
    first = translator()
    flaky = Model(lambda prompt: pt.AskFailed("timed out") if prompt.endswith('"Plantar fasciitis"') else first.answer(prompt))

    run(folder, tmp_path / "saved.json", translate=flaky)

    assert list(shown(folder)) == ["sore toe"]


# --- At most 20 a run -----------------------------------------------------------------------------


def test_at_most_20_phrases_are_sent_a_run_rejected_or_not_and_the_rest_wait(tmp_path, monkeypatch):
    monkeypatch.setattr(pt, "committed", lambda: {"es": {}, "sr": {f"injury {i}": "povreda" for i in range(25)}, "el": {}})
    folder = site_dir(tmp_path, *[source_wording(f"Injury {i}") for i in range(25)])
    saved = tmp_path / "saved.json"

    translate, review, _ = run(folder, saved, review=reviewer({"es": "reject"}))

    assert pt.PER_RUN == 20
    assert len(translate.prompts) == len(review.prompts) == 20
    assert [json.loads(p.rsplit("\n", 1)[-1]) for p in translate.prompts] == [f"Injury {i}" for i in range(20)]

    translate, _, _ = run(folder, saved)
    assert [json.loads(p.rsplit("\n", 1)[-1]) for p in translate.prompts] == [f"Injury {i}" for i in range(20)]
    translate, _, _ = run(folder, saved)
    assert [json.loads(p.rsplit("\n", 1)[-1]) for p in translate.prompts] == [f"Injury {i}" for i in range(20, 25)]


# --- What is shown --------------------------------------------------------------------------------


def test_the_site_file_holds_only_saved_phrases_still_in_the_data(tmp_path):
    saved = tmp_path / "saved.json"
    run(site_dir(tmp_path / "a", source_wording("Plantar fasciitis"), source_wording("Sore toe")), saved)

    folder = site_dir(tmp_path / "b", source_wording("Sore toe"))
    translate, _, _ = run(folder, saved)

    assert translate.prompts == []
    assert list(shown(folder)) == ["sore toe"]
    assert sorted(saved_list(saved)) == ["plantar fasciitis", "sore toe"]


def test_the_empty_site_file_matches_its_schema():
    jsonschema.Draft202012Validator(SCHEMA).validate(pt.EMPTY)
    assert pt.EMPTY == {"phrases": []}


# --- Claude Code --------------------------------------------------------------------------------


class Completed:
    def __init__(self, stdout="", returncode=0):
        self.stdout, self.returncode, self.stderr = stdout, returncode, "secret-looking error"


def test_claude_code_runs_with_no_tools_no_servers_and_only_the_token_from_an_empty_folder(monkeypatch):
    calls = []

    def fake(argv, **kwargs):
        calls.append((argv, kwargs, list(Path(kwargs["cwd"]).iterdir())))
        return Completed(json.dumps({"type": "result", "subtype": "success", "is_error": False, "result": '{"es": "a"}'}))

    monkeypatch.setattr(subprocess, "run", fake)
    monkeypatch.setenv("CLAUDE_CODE_OAUTH_TOKEN", "sk-ant-oat-test")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "other-secret")

    assert pt.claude("Translate this") == '{"es": "a"}'

    ((argv, kwargs, folder),) = calls
    assert argv == pt.CLAUDE_COMMAND
    assert argv[argv.index("--tools") + 1] == ""
    assert "--strict-mcp-config" in argv and "--disable-slash-commands" in argv and "--no-session-persistence" in argv
    assert argv[argv.index("--output-format") + 1] == "json"
    assert kwargs["input"] == "Translate this"
    assert kwargs["timeout"] == pt.TIMEOUT
    assert set(kwargs["env"]) <= {"PATH", "HOME", "CLAUDE_CODE_OAUTH_TOKEN"}
    assert kwargs["env"]["CLAUDE_CODE_OAUTH_TOKEN"] == "sk-ant-oat-test"
    assert folder == [] and Path(kwargs["cwd"]) != Path.cwd()


@pytest.mark.parametrize(
    "outcome",
    [
        Completed("", returncode=1),
        Completed(json.dumps({"type": "result", "is_error": True, "result": "Invalid API key"})),
        Completed("not json"),
        subprocess.TimeoutExpired(["claude"], 90),
        FileNotFoundError("claude"),
    ],
    ids=["exit status", "error result", "unreadable output", "timeout", "not installed"],
)
def test_claude_code_failing_or_timing_out_raises_ask_failed_without_its_output(monkeypatch, outcome):
    def fake(argv, **kwargs):
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(subprocess, "run", fake)
    monkeypatch.setenv("CLAUDE_CODE_OAUTH_TOKEN", "sk-ant-oat-test")

    with pytest.raises(pt.AskFailed) as failed:
        pt.claude("Translate this")
    assert "secret-looking" not in str(failed.value) and "sk-ant" not in str(failed.value)


def test_a_missing_token_fails_without_running_claude_code(monkeypatch):
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: pytest.fail("ran Claude Code"))
    monkeypatch.delenv("CLAUDE_CODE_OAUTH_TOKEN", raising=False)

    with pytest.raises(pt.AskFailed, match="CLAUDE_CODE_OAUTH_TOKEN"):
        pt.claude("Translate this")


# --- The command ----------------------------------------------------------------------------------


def test_the_command_continues_and_exits_0_when_every_run_fails(tmp_path, monkeypatch, capsys):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))
    monkeypatch.delenv("CLAUDE_CODE_OAUTH_TOKEN", raising=False)

    assert cli.main(["translate-phrases", "--site-data", str(folder), "--saved", str(tmp_path / "cache" / "phrases.json")]) == 0

    assert shown(folder) == {}
    assert "CLAUDE_CODE_OAUTH_TOKEN" in capsys.readouterr().out


def test_the_command_saves_and_shows_approved_versions(tmp_path, monkeypatch):
    folder = site_dir(tmp_path, source_wording("Plantar fasciitis"))
    translate, review = translator(), reviewer()
    monkeypatch.setattr(pt, "claude", lambda prompt: (review if prompt.startswith(pt.REVIEW_START) else translate)(prompt))

    assert cli.main(["translate-phrases", "--site-data", str(folder), "--saved", str(tmp_path / "cache" / "phrases.json")]) == 0

    assert len(translate.prompts) == len(review.prompts) == 1
    assert shown(folder)["plantar fasciitis"]["el"] == "el: Plantar fasciitis"
    assert "plantar fasciitis" in saved_list(tmp_path / "cache" / "phrases.json")

