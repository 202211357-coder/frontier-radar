"""Regression tests for the tracker's reading of official announcements. No network.

Each case is a headline the companies have used, or will plausibly use, and what the site must make of it.
Run: python -m unittest discover -s tracker -v
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import track  # noqa: E402
import translate  # noqa: E402


def cand(title, text="", source="openai-news", vendor="openai", date=None, **kw):
    text = text or title
    return {"key": track.key_of(source, title), "vendor": vendor, "source": source, "date": date or "2026-12-18",
            "title": title, "text": f"{title}. {text}" if text != title else title, "url": "https://openai.com/index/x/", **kw}


def ev(c):
    return track.to_event(c)


def data(*events):
    return {"events": list(events), "sources": {}, "upcoming": [], "benchTables": []}


def launch(model, vendor, date="2026-11-18", **kw):
    return {"id": f"x-{model}", "date": date, "vendor": vendor, "type": "launch", "model": model, "title": model, "summary": "", **kw}


class Names(unittest.TestCase):
    def test_naming_families(self):
        for text, name in [("Introducing GPT-6.4 Nova", "GPT-6.4 Nova"), ("GPT-6.2 Sol", "GPT-6.2 Sol"), ("gpt-6.3-astra", "gpt-6.3-astra"),
                           ("Meet Gemini Lithium", "Gemini Lithium"), ("Gemini 5 Neon", "Gemini 5 Neon"), ("gemini-helium", "gemini-helium"),
                           ("Claude Opus 6", "Claude Opus 6"), ("Claude Ode 1 is here", "Claude Ode 1"), ("claude-haiku-5-5", "claude-haiku-5-5")]:
            self.assertEqual(track.NAME_RE.search(text).group(0), name, text)

    def test_products_are_not_models(self):
        for t in ["Gemini app gets a new look", "Gemini Notebook is here", "Claude Code is now available on Windows", "ChatGPT for Mac"]:
            self.assertFalse(track._model_in(t), t)

    def test_pretty_ids(self):
        self.assertEqual(track.pretty("claude-opus-5-5"), "Claude Opus 5.5")
        self.assertEqual(track.pretty("claude-opus-4-5-20251101"), "Claude Opus 4.5")
        self.assertEqual(track.pretty("gemini-4-hydrogen"), "Gemini 4 Hydrogen")
        self.assertEqual(track.pretty("gpt-6.2-sol"), "GPT-6.2 Sol")
        self.assertEqual(track.pretty("`gemini-helium`"), "Gemini Helium")


class Launches(unittest.TestCase):
    def check(self, c, typ, model=None):
        self.assertTrue(track.relevant(c), c["title"])
        e = ev(c)
        self.assertEqual(e["type"], typ, c["title"])
        if model:
            self.assertEqual(e["model"], model, c["title"])
        return e

    def test_launch_wordings(self):
        self.check(cand("Introducing GPT-6.4 Nova"), "launch", "GPT-6.4 Nova")
        self.check(cand("Meet Gemini Lithium", source="deepmind", vendor="google"), "launch", "Gemini Lithium")
        self.check(cand("Say hello to Claude Opus 6", source="anthropic-news", vendor="anthropic"), "launch", "Claude Opus 6")
        self.check(cand("Claude Sonnet 6 is here", source="anthropic-yt", vendor="anthropic"), "launch", "Claude Sonnet 6")
        self.check(cand("Announcing Gemini 5 Neon", source="google-ai", vendor="google"), "launch", "Gemini 5 Neon")

    def test_headline_model_wins(self):  # the Helium GA note names Hydrogen in its text
        c = cand("Gemini Helium (gemini-helium) generally available (GA):", "Released Gemini Helium on both tiers. Succeeding gemini-4-hydrogen, Helium is fast.",
                 source="gem-changelog", vendor="google")
        e = self.check(c, "launch", "Gemini Helium")
        d = data(launch("Gemini 4 Hydrogen", "google"))
        self.assertEqual(track.successor_of(d, e, c["text"]), ["Gemini 4 Hydrogen"])

    def test_not_launches(self):
        # a settings note about an existing model
        self.assertEqual(ev(cand("Update each agent that sets speed on Claude Opus 4.8", source="claude-rn", vendor="anthropic"))["type"], "other")
        # a price note
        self.assertEqual(ev(cand("Introductory pricing for Gemini 4 Carbon ended", "The introductory pricing period for Gemini 4 Carbon ended on November 30.",
                                 source="gem-changelog", vendor="google"))["type"], "update")
        # customer stories in news feeds
        self.assertFalse(track.relevant(cand("How Acme uses GPT-6.2 Sol to answer customers")))

    def test_specialised_models_are_features(self):
        for c in [cand("Gemini Nano Banana 3 generally available", "Released for image generation and editing.", source="gem-changelog", vendor="google"),
                  cand("Introducing GPT-6.4 Codex"), cand("gpt-live-1.2 is now available", source="openai-api")]:
            self.assertEqual(ev(c)["type"], "feature", c["title"])

    def test_retirements(self):
        e = ev(cand("gemini-4-argon is deprecated", "API requests route to gemini-4-carbon from December 15, 2026.", source="gem-changelog", vendor="google"))
        self.assertEqual(e["type"], "retire")


class AppNews(unittest.TestCase):
    def test_app_headlines(self):
        c = cand("Skydive in ChatGPT for Mac", "Skydive lets ChatGPT show you how.", source="chatgpt-rn", app="ChatGPT")
        self.assertTrue(track.relevant(c))
        self.assertEqual(ev(c)["type"], "feature")

    def test_product_news_without_a_model(self):
        c = cand("Bringing dots to more people in ChatGPT")
        self.assertTrue(track.relevant(c))
        self.assertEqual(ev(c)["type"], "feature")

    def test_skipped_products(self):
        for t in ["Claude for Excel adds charts", "Cowork usage tags", "Request full Microsoft 365 files", "Also shipped this week: December 7–11"]:
            self.assertFalse(track.relevant(cand(t, source="claude-changelog", vendor="anthropic", app="Claude")), t)


class Merge(unittest.TestCase):
    def test_kinds_do_not_swallow_each_other(self):  # a price note and a retirement of one model, the same day
        d = data(launch("Gemini 4 Argon", "google", "2026-10-01"))
        cs = [cand("Introductory pricing for Gemini 4 Argon ended", source="gem-changelog", vendor="google", date="2026-12-01"),
              cand("gemini-4-argon is deprecated", "Requests route to gemini-4-carbon from December 15, 2026.", source="gem-changelog", vendor="google", date="2026-12-01")]
        added = track.merge(d, cs)
        self.assertEqual(sorted(e["type"] for e in added), ["retire", "update"])
        self.assertEqual(d["upcoming"][0]["date"], "2026-12-15")

    def test_same_launch_twice_is_one(self):
        d = data()
        added = track.merge(d, [cand("Introducing Gemini Helium", source="deepmind", vendor="google"),
                                cand("Gemini Helium (gemini-helium) generally available (GA):", "Released Gemini Helium.", source="gem-changelog", vendor="google")])
        self.assertEqual([e["type"] for e in added], ["launch"])

    def test_lifecycle_row_fills_a_gap_only(self):
        row = cand("Gemini Lithium released", "Gemini Lithium (gemini-lithium) released.", source="gemini-life", vendor="google", lifecycle=True)
        self.assertEqual([e["model"] for e in track.merge(data(), [row])], ["Gemini Lithium"])
        self.assertEqual(track.merge(data(launch("Gemini Lithium", "google", "2026-12-10")), [row]), [])

    def test_lifecycle_retirement_of_a_lineup_model_only(self):
        txt = "{n} ({i}) is deprecated. Shutdown date: March 1, 2027."
        row = cand("Claude Opus 5.5 deprecated", txt.format(n="Claude Opus 5.5", i="claude-opus-5-5"), source="claude-life", vendor="anthropic", lifecycle=True)
        old = cand("Claude Opus 4.5 deprecated", txt.format(n="Claude Opus 4.5", i="claude-opus-4-5"), source="claude-life", vendor="anthropic", lifecycle=True)
        d = data(launch("Claude Opus 5.5", "anthropic"))
        added = track.merge(d, [row, old])
        self.assertEqual([(e["type"], e["model"]) for e in added], [("retire", "Claude Opus 5.5")])
        self.assertEqual(d["upcoming"][0]["date"], "2027-03-01")

    def test_succeeded_model_stays_until_it_retires(self):  # Helium succeeds Hydrogen; Hydrogen has no shutdown date
        d = data(launch("Gemini 4 Hydrogen", "google", "2026-11-01"), launch("Gemini Helium", "google", "2026-12-18", replaces=["Gemini 4 Hydrogen"]))
        self.assertEqual(track.prune(d, "2027-03-01"), [])

    def test_newer_version_of_a_family_ages_out(self):
        d = data(launch("Gemini 4 Neon", "google", "2026-10-01"), launch("Gemini 5 Neon", "google", "2026-12-18"))
        self.assertEqual(track.prune(d, "2026-12-19"), ["x-Gemini 4 Neon"])


class ReviewFixes(unittest.TestCase):  # each case failed before its fix
    def test_versions_compare_per_part(self):
        d = data(launch("Claude Opus 5.9", "anthropic"))
        self.assertFalse(track.superseded(d, ev(cand("Introducing Claude Opus 5.10", source="anthropic-news", vendor="anthropic"))))
        self.assertTrue(track.superseded(data(launch("Claude Opus 5.10", "anthropic")), launch("Claude Opus 5.9", "anthropic")))

    def test_dated_ids_are_not_versions(self):
        self.assertEqual(track._parts("gpt-6-2025-08-07"), track._parts("gpt-6"))
        self.assertFalse(track.superseded(data(launch("gpt-6-2025-08-07", "openai")), launch("GPT-6.1", "openai")))

    def test_words_with_o_digit_are_not_models(self):
        for t in ["Cut CO2 reporting time with ChatGPT", "Use proto3 schemas in the API"]:
            self.assertFalse(track.NAME_RE.search(t), t)
        self.assertTrue(track.NAME_RE.search("Introducing o5-mini"))

    def test_impossible_dates_do_not_fail_a_source(self):
        self.assertEqual(track.any_iso(track.ANY_DATE_RE.search("February 30, 2027")), "")

    def test_hyphenated_feature_names(self):
        self.assertEqual(track.feature_name("Introducing mid-conversation instructions in the Gemini API"), "Gemini mid-conversation instructions")
        self.assertEqual(track.feature_name("Introducing Pulse - your morning brief in ChatGPT"), "ChatGPT Pulse")

    def test_notes_and_prices_of_specialised_models_are_not_new_features(self):
        self.assertEqual(ev(cand("Rate limits for gpt-live-1.2 doubled", source="openai-api"))["type"], "update")
        self.assertEqual(ev(cand("Introducing GPT-6.4 Nova at a lower price"))["type"], "launch")

    def test_common_words_are_not_retirements(self):
        e = ev(cand("Removed the file size limit for Gemini 4 Neon", "Improved tool routing as well.", source="gem-changelog", vendor="google"))
        self.assertNotEqual(e["type"], "retire")

    def test_retirement_stays_its_grace_period_after_the_deadline(self):
        old = {"id": "r1", "date": "2026-10-01", "vendor": "google", "type": "retire", "model": "Gemini 4 Argon", "title": "", "summary": ""}
        d = data(launch("Gemini 4 Argon", "google", "2026-09-01"), old)
        d["upcoming"] = [{"date": "2026-12-15", "vendor": "google", "title": "", "src": "r1"}]
        self.assertNotIn("r1", track.prune(d, "2026-12-10"))
        d["upcoming"] = []  # the deadline passed and the upcoming item left the list
        self.assertNotIn("r1", track.prune(d, "2026-12-20"))
        self.assertIn("r1", track.prune(d, "2027-01-20"))

    def test_a_retirement_reminder_is_not_a_second_retirement(self):
        d = data(launch("Gemini 4 Argon", "google", "2026-10-01"))
        first = cand("gemini-4-argon is deprecated", "Shutdown December 15, 2026.", source="gem-changelog", vendor="google", date="2026-12-01")
        again = cand("Reminder: gemini-4-argon is deprecated", "Shutdown December 15, 2026.", source="gem-changelog", vendor="google", date="2026-12-12")
        self.assertEqual(len(track.merge(d, [first, again])), 1)

    def test_same_day_distinct_models_and_price(self):
        for vendor, a, b in [("anthropic", "Claude Opus 5.1", "Claude Opus 5.10"), ("openai", "GPT-6", "GPT-6 mini")]:
            for pair in ([a, b], [b, a]):
                added = track.merge(data(), [cand("Introducing " + name, vendor=vendor) for name in pair])
                self.assertEqual([e["model"] for e in added], pair)
        price = cand("GPT-6.4 Nova pricing update")
        self.assertTrue(track.relevant(price))
        self.assertFalse(track.relevant(cand("How Acme uses GPT-6.4 Nova for pricing")))
        new = cand("Introducing GPT-6.4 Nova")
        for pair in ([price, new], [new, price]):
            self.assertCountEqual([e["type"] for e in track.merge(data(), pair)], ["launch", "update"])

    def test_same_api_alias_is_one_launch(self):
        added = track.merge(data(), [cand("Introducing Claude Opus 5.10", vendor="anthropic"),
                                     cand("Introducing claude-opus-5-10", vendor="anthropic")])
        self.assertEqual([e["type"] for e in added], ["launch"])

    def test_expired_retirement_marks_only_its_own_model(self):
        d = data(launch("GPT-6.2 Astra / Sol", "openai"))
        track.merge(d, [cand("gpt-6.2-sol is deprecated", "Shutdown January 1, 2027.")])
        track.prune(d, "2027-01-01")
        d["upcoming"] = []
        track.prune(d, "2027-02-01")
        track.prune(d, "2027-02-02")
        self.assertEqual([e["type"] for e in d["events"]], ["launch"])
        self.assertEqual(d["events"][0]["retiredModels"], ["GPT-6.2 Sol"])

    def test_deadline_changes_replace_schedule_and_alert_once(self):
        d = data(launch("Gemini 4 Argon", "google"))
        def notice(day, due, table=False):
            return cand("gemini-4-argon is deprecated", "Shutdown date: " + due + ".",
                        source="gemini-life" if table else "gem-changelog", vendor="google",
                        date="2026-12-" + day, lifecycle=table)
        track.merge(d, [notice("01", "December 15, 2026")])
        track.prune(d, "2026-12-02")
        for day, due, iso, table in [("05", "January 15, 2027", "2027-01-15", False),
                                     ("07", "December 20, 2026", "2026-12-20", True)]:
            change = notice(day, due, table)
            added = track.merge(d, [change])
            self.assertEqual(len(added), 1)
            self.assertEqual(track.alert_worthy(added), added)
            self.assertEqual(track.merge(d, [change]), [])
            track.prune(d, "2026-12-08")
            self.assertEqual([u["date"] for u in d["upcoming"]], [iso])
            self.assertEqual([e["due"] for e in d["events"] if e["type"] == "retire"], [iso])
            self.assertIn(due, added[0]["orig"]["summary"])
            self.assertEqual(d["upcoming"][0]["src"], added[0]["id"])
        self.assertEqual(track.merge(d, [notice("04", "March 1, 2027")]), [])

    def test_earlier_deadline_quoted_alongside_old_date(self):
        d = data(launch("GPT-6", "openai"))
        first = cand("GPT-6 is deprecated", "Shutdown January 15, 2027.")
        change = cand("GPT-6 is deprecated", "Shutdown moved from January 15, 2027 to December 20, 2026.", date="2026-12-19")
        added = track.merge(d, [first, change])
        self.assertEqual([e["due"] for e in added], ["2026-12-20"])
        self.assertEqual([u["date"] for u in d["upcoming"]], ["2026-12-20"])
        self.assertIn("2026-12-20", track.compose(added)[1])

    def test_reminder_without_deadline_does_not_cancel_schedule(self):
        d = data(launch("GPT-6", "openai"))
        first = cand("GPT-6 is deprecated", "Shutdown January 1, 2027.")
        again = cand("Reminder: GPT-6 is deprecated", date="2026-12-19")
        self.assertEqual(len(track.merge(d, [first, again])), 1)
        self.assertEqual([u["date"] for u in d["upcoming"]], ["2027-01-01"])

    def test_secrets_are_scrubbed(self):
        with mock.patch.dict(os.environ, {"NTFY_TOPIC": "fmr-secret-topic"}):
            self.assertEqual(track.scrub("POST https://ntfy.sh/fmr-secret-topic failed"), "POST https://ntfy.sh/*** failed")


class Flagships(unittest.TestCase):
    def site(self):
        d = data({"id": "o-62", "date": "2026-11-17", "vendor": "openai", "type": "launch", "flagship": True, "model": "GPT-6.2 Astra / Sol"},
                 {"id": "a-f", "date": "2026-11-09", "vendor": "anthropic", "type": "launch", "flagship": True, "model": "Claude Fable 5.2"})
        d["flagships"] = [{"vendor": "openai", "model": "GPT-6.2 Astra", "date": "2026-11-17", "prev": "GPT-6 Astra", "in": 8, "out": 40},
                          {"vendor": "anthropic", "model": "Claude Opus 5.5", "date": "2026-09-22", "prev": "Opus 5", "in": 4, "out": 20}]
        d["prices"] = [["GPT-6.2 Astra", "openai", 8, 40], ["Claude Opus 5.5", "anthropic", 4, 20]]
        d["benchTables"] = [{"label": "t", "models": [["Claude Opus 5.6", "anthropic"], ["Claude Opus 5.5", "anthropic"]],
                             "rows": [["Terminal-Bench 4.1", "%", [73.0, 69.2]], ["Harvey LAB", "Elo", [2219, 2031]]]}]
        return d

    def launch(self, d, model, **kw):
        d["events"].append({"id": "n", "date": "2026-12-11", "vendor": "openai", "type": "launch", "status": "auto", "model": model, "src": "n", **kw})

    def test_newer_version_takes_over(self):
        d = self.site()
        self.launch(d, "GPT-6.3 Astra", facts={"in": 8.0, "out": 40.0})
        self.assertEqual(track.crown(d), ["GPT-6.3 Astra"])
        self.assertTrue(d["events"][-1]["flagship"])
        self.assertEqual([(f["model"], f["prev"]) for f in d["flagships"]][0], ("GPT-6.3 Astra", "GPT-6.2 Astra"))
        self.assertEqual([r[0] for r in d["prices"]][:2], ["GPT-6.3 Astra", "GPT-6.2 Astra"])  # 6.2 is still offered
        self.assertEqual(track.crown(d), [])

    def test_second_line_keeps_the_top_model(self):  # Opus 5.6 renews the Opus card; Fable stays Anthropic's flagship
        d = self.site()
        self.launch(d, "Claude Opus 5.6", vendor="anthropic", facts={"in": 4.0, "out": 20.0})
        track.crown(d)
        self.assertNotIn("flagship", d["events"][-1])
        card = d["flagships"][1]
        self.assertEqual((card["model"], card["prev"], card["pairs"]), ("Claude Opus 5.6", "Opus 5.5", [["Terminal-Bench 4.1", "", 69.2, 73.0]]))
        self.assertNotIn("Claude Opus 5.5", [r[0] for r in d["prices"]])  # no launch record any more

    def test_new_line_needs_the_official_word(self):
        d = self.site()
        self.launch(d, "GPT-7 Nova", orig={"title": "GPT-7 Nova", "summary": "GPT-7 Nova is our new flagship model."})
        self.launch(d, "GPT-7 Luna", id="m", orig={"title": "GPT-7 Luna", "summary": "GPT-7 Luna is a small, fast model."})
        self.assertEqual(track.crown(d), ["GPT-7 Nova"])


class NotAModel(unittest.TestCase):
    def test_generation_and_product_names(self):
        for t in ("Introducing Claude 3D Builds, now in beta", "We’ve launched thinking titles in beta on Claude 4 and later models."):
            self.assertFalse(track._model_in(t), t)
        self.assertTrue(track._model_in("Introducing Claude 6 Opus"))
        d = data({"id": "x", "date": "2026-12-21", "vendor": "anthropic", "type": "launch", "model": "Claude Opus 5.6"})
        self.assertTrue(track.superseded(d, {"id": "y", "date": "2026-12-22", "vendor": "anthropic", "type": "launch", "model": "Claude 4"}))
        self.assertFalse(track.superseded(d, {"id": "y", "date": "2026-12-22", "vendor": "anthropic", "type": "launch", "model": "Claude 6"}))


class Videos(unittest.TestCase):
    def video(self, title, text):
        return {"source": "openai-yt", "vendor": "openai", "date": "2026-12-30", "title": title, "text": f"{title}. {text}", "url": "https://www.youtube.com/watch?v=x"}

    def test_feature_demo_is_news(self):
        c = self.video("Preview iOS apps in Codex Cloud", "You can now prototype and preview iPhone apps from your iPhone.")
        self.assertTrue(track.relevant(c))
        ev = track.to_event(c)
        self.assertEqual((ev["type"], ev["app"]), ("feature", "Codex"))
        self.assertNotIn("Preview iOS apps 추가", ev["title"])

    def test_other_videos_are_not(self):
        for t, x in (("Get the most out of GPT-6.3 Astra", "It’s available in ChatGPT, Codex, and the API."),
                     ("Create live music videos with Skydive", "A live visualizer, with Skydive in ChatGPT"),
                     ("How Qodo uses Codex", "You can now read the full story."),
                     ("What happens when writing code gets easy?", "Before ChatGPT launched, the founders were asking.")):
            self.assertFalse(track.relevant(self.video(t, x)), t)


class TableLabels(unittest.TestCase):
    def test_benchmark_under_its_category(self):
        row = lambda a, b, x, y: f"<tr><th><span>{a}</span><span>{b}</span></th><td>{x}</td><td>{y}</td></tr>"
        html = ("<table><tr><td></td><th>Opus 5.6</th><th>Opus 5.5</th></tr>" + row("Agentic coding", "FrontierCode 2.0", "57.6%", "47.3%")
                + row("Agentic coding", "Terminal-Bench 4.1", "73.0%", "69.2%") + row("Robotics", "RoboDojo Sim", "82.2%", "39.4%")
                + row("Materials science", "Internal benchmark", "56.6", "46.3") + "</table>")
        got = track.tables.parse(html, "Claude Opus 5.6")
        self.assertEqual([r[0] for r in got[0]["rows"]], ["FrontierCode 2.0", "Terminal-Bench 4.1", "RoboDojo Sim", "Materials science (내부 평가)"])


class Alerts(unittest.TestCase):
    def test_late_feature_news_is_not_alerted(self):  # a changelog entry dated 10 days back, first seen today
        today = dt.date(2026, 12, 19)
        evs = [{"id": "a", "type": "feature", "date": "2026-12-09"}, {"id": "b", "type": "feature", "date": "2026-12-18"},
               {"id": "c", "type": "launch", "date": "2026-12-01"}, {"id": "d", "type": "retire", "date": "2026-12-02"}]
        self.assertEqual([e["id"] for e in track.alert_worthy(evs, today)], ["b", "c", "d"])


class Collectors(unittest.TestCase):
    def fake(self, body):
        class R:
            text = body
        track_get = track.get
        track.get = lambda url, **kw: R()
        self.addCleanup(setattr, track, "get", track_get)

    def test_markdown_changelog(self):
        self.fake("# Changelog\n\n## December, 2026\n\n### Dec 18\n\nFeature · Model: gpt-6.4-nova · API: v1/responses\n\n"
                  "[GPT-6.4 Nova](https://x) is available in the Responses API for coding.\n\n### Dec 15\n\nUpdate\n\nReleased OpenAI Java SDK 5.0 with fixes.\n")
        got = track.collect_md({"id": "openai-api", "vendor": "openai", "url": "https://developers.openai.com/api/docs/changelog.md"})
        self.assertEqual([(c["date"], c["title"][:24]) for c in got], [("2026-12-18", "GPT-6.4 Nova is availabl"), ("2026-12-15", "Released OpenAI Java SDK")])
        self.assertEqual(ev(got[0])["type"], "launch")
        self.assertFalse(track.relevant(got[1]))

    def test_markdown_changelog_one_level_deeper(self):  # OpenAI's page since December 2026: tips first, then the dated log
        self.fake("# Updates\n\n## What's new\n\n### GPT-6.3 Astra\n\nSend a recording to the Responses API and ask about it.\n\n"
                  "## Changelog\n\n### December, 2026\n\n#### Dec 18\n\nFeature · Model: gpt-6.4-nova\n\n"
                  "GPT-6.4 Nova is available in the Responses API.\n\n### November, 2026\n\n#### Nov 24\n\nFix\n\nFixed a bug in streaming responses.\n")
        got = track.collect_md({"id": "openai-api", "vendor": "openai", "url": "https://developers.openai.com/api/docs/changelog.md"})
        self.assertEqual([c["date"] for c in got], ["2026-12-18", "2026-11-24"])

    def test_lifecycle_tables(self):
        self.fake("| API model name | Current state | Deprecated | Tentative retirement date |\n| :-- | :-- | :-- | :-- |\n"
                  "| claude-opus-6 | Active | N/A | Not sooner than December 1, 2027 |\n"
                  "| claude-opus-5-5 | Deprecated | December 1, 2026 | March 1, 2027 |\n"
                  "| Shutdown date | Affected model | Status |\n| --- | --- | --- |\n| **Jan 6, 2027** | `tts-1` | Deprecated |\n")
        got = track.collect_lifecycle({"id": "claude-life", "vendor": "anthropic", "url": "https://platform.claude.com/x.md"})
        self.assertEqual(sorted(c["title"] for c in got), ["Claude Opus 5.5 deprecated", "Claude Opus 6 released"])
        notice = next(c for c in got if "deprecated" in c["title"])
        self.assertIn("March 1, 2027", notice["text"])
        self.assertEqual(notice["due"], "2027-03-01")
        self.assertTrue(notice["row"])

    def test_estimate_cannot_override_final_shutdown(self):
        self.fake("| Shutdown date | Affected model | Notice date |\n"
                  "| Mar 26, 2026 | gpt-4-0314 | Sep 26, 2025 |\n"
                  "| Jun 13, 2024 Earliest estimate | gpt-4-0314 | Jun 13, 2023 |\n")
        with redirect_stdout(StringIO()) as log:
            got = track.collect_lifecycle({"id": "openai-life", "vendor": "openai", "url": "https://developers.openai.com/x.md"})
        self.assertEqual([c["due"] for c in got], ["2026-03-26"])
        self.assertIn("gpt-4-0314", log.getvalue())
        self.assertIn("provisional", log.getvalue())

    def test_qualified_dates_do_not_hide_release(self):
        for qualifier in ("Earliest estimate", "Estimated", "No earlier than", "Not before", "Tentative", "TBD"):
            with self.subTest(qualifier=qualifier):
                self.fake("| Model | Release date | Shutdown date |\n"
                          f"| gemini-4-neon | May 1, 2026 | {qualifier} January 1, 2027 |\n")
                got = track.collect_lifecycle({"id": "gemini-life", "vendor": "google", "url": "https://aistudio.google.com/x.md"})
                self.assertEqual([c["title"] for c in got], ["Gemini 4 Neon released"])

    def test_newest_notice_wins_even_when_shutdown_moves_earlier(self):
        src = {"id": "openai-life", "vendor": "openai", "url": "https://developers.openai.com/x.md"}
        old = "| March 1, 2027 | gpt-6-sol | September 1, 2026 |\n"
        new = "| January 1, 2027 | gpt-6-sol | October 1, 2026 |\n"
        other = "| April 1, 2027 | gpt-6-mini | October 1, 2026 |\n"
        for rows in (old + new, new + old):
            self.fake("| Shutdown date | Affected model | Notice date |\n" + rows + other)
            with redirect_stdout(StringIO()) as log:
                got = track.collect_lifecycle(src)
            self.assertCountEqual([c["due"] for c in got], ["2027-01-01", "2027-04-01"])
            self.assertIn("older notice", log.getvalue())

    def test_provisional_status_and_tied_notices(self):
        self.fake("| Shutdown date | Affected model | Status | Notice date |\n"
                  "| March 1, 2027 | gpt-6-sol | Tentative | Nov 1, 2026 |\n"
                  "| April 1, 2027 | gpt-6-sol | Deprecated | Oct 1, 2026 |\n"
                  "| May 1, 2027 | gpt-6-sol | Deprecated | Oct 1, 2026 |\n")
        got = track.collect_lifecycle({"id": "openai-life", "vendor": "openai", "url": "https://developers.openai.com/x.md"})
        self.assertEqual([c["due"] for c in got], ["2027-04-01"])

    def test_dated_notice_beats_undated_html_row(self):
        self.fake("<tr><th>API model name</th><th>Deprecated</th><th>Retirement date</th></tr>"
                  "<tr><td>claude-opus-5-5</td><td>November 1, 2026</td><td>March 1, 2027</td></tr>"
                  "<tr><td>claude-opus-5-5</td><td>N/A</td><td>February 1, 2027</td></tr>")
        got = track.collect_lifecycle({"id": "claude-life", "vendor": "anthropic", "url": "https://platform.claude.com/x.md"})
        self.assertEqual([c["due"] for c in got], ["2027-03-01"])

    def test_gemini_app_notes(self):
        self.fake("<p>Release Notes</p><p>2026.12.15</p><p>Try computer use in the Gemini app for Mac</p><p>What: Offload desktop chores.</p>"
                  "<p>Rolling out in English.</p><p>Why: Work spans apps.</p><p>2026.12.14</p><p>Meet the new Gemini agent</p><p>What: One conversation.</p>")
        got = track.collect_notes({"id": "gemini-rn", "vendor": "google", "style": "what-heads", "product": "Gemini", "url": "https://gemini.google/release-notes/"})
        self.assertEqual([(c["date"], c["title"]) for c in got], [("2026-12-15", "Try computer use in the Gemini app for Mac"), ("2026-12-14", "Meet the new Gemini agent")])
        self.assertNotIn("Why", got[0]["text"])


class FullRun(unittest.TestCase):
    """The whole run, offline: collect, merge, alert, prune, write. Catches what rule tests miss (a name clash in main)."""

    def run_main(self, items, state, args=()):
        tmp = Path(tempfile.mkdtemp())
        (tmp / "site").mkdir()
        (tmp / "site" / "data.json").write_text(json.dumps(data(launch("GPT-6.2 Sol", "openai", "2026-11-01"))), encoding="utf-8")
        (tmp / "state.json").write_text(json.dumps(state))
        src = {"id": "openai-rn", "vendor": "openai", "name": "test", "kind": "fake", "url": "https://help.openai.com/x"}
        sent, self.calls = [], []
        offline = mock.Mock(side_effect=OSError("offline"))
        with mock.patch.object(track, "SOURCES", [src]), mock.patch.dict(track.COLLECT, {"fake": lambda s: items}), \
                mock.patch.object(track, "SITE", tmp / "site"), mock.patch.object(track, "STATE", tmp / "state.json"), \
                mock.patch.object(track, "get", offline), mock.patch.object(track.translate, "ko", lambda *a, **k: None), \
                mock.patch.object(track, "notify", lambda added, url, test=False: self.calls.append([e["vendor"] for e in added]) or sent.extend(added) or ["ntfy"]), \
                mock.patch.object(track.time, "sleep", lambda s: None), mock.patch.dict(os.environ, {"NTFY_TOPIC": "x"}), \
                mock.patch.object(sys, "argv", ["track.py", *args]):
            track.main()
        return json.loads((tmp / "site" / "data.json").read_text(encoding="utf-8")), json.loads((tmp / "state.json").read_text()), sent

    def test_new_launch_and_late_feature(self):
        today = dt.datetime.now(track.KST).date()
        new = cand("Introducing GPT-6.4 Nova", source="openai-rn", date=today.isoformat())
        late = cand("Skydive in ChatGPT for Mac", source="openai-rn", app="ChatGPT", date=(today - dt.timedelta(days=8)).isoformat())
        d, st, sent = self.run_main([new, late], {"seen": [], "sources": ["openai-rn"]})
        self.assertEqual(sorted(e["type"] for e in d["events"]), ["feature", "launch", "launch"])
        self.assertEqual([e["model"] for e in sent], ["GPT-6.4 Nova"])  # the late feature is on the site, not alerted
        self.assertEqual(set(st["seen"]), {new["key"], late["key"]})
        self.assertEqual(st["pending"], [])

    def test_bad_historical_deadline_corrected_once_without_alert(self):
        src = {"id": "openai-rn", "vendor": "openai", "url": "https://developers.openai.com/x.md"}
        page = ("| Shutdown date | Affected model | Notice date |\n"
                "| Mar 26, 2026 | gpt-4-0314 | Sep 26, 2025 |\n"
                "| Jun 13, 2024 Earliest estimate | gpt-4-0314 | Jun 13, 2023 |\n")
        with mock.patch.object(track, "get", return_value=mock.Mock(text=page)):
            items = track.collect_lifecycle(src)
        row = track.key_of(src["id"], "gpt-4-0314")
        state = {"seen": [c["key"] for c in items], "sources": [src["id"]], "deadlines": {row: "2024-06-13"}}
        with redirect_stdout(StringIO()) as first:
            d, st, sent = self.run_main(items, state)
        self.assertEqual(st["deadlines"][row], "2026-03-26")
        self.assertEqual((len(d["events"]), sent), (1, []))
        self.assertIn("no matching launch", first.getvalue())
        self.assertIn("GPT-4 0314", first.getvalue())
        with redirect_stdout(StringIO()) as repeat:
            _, st2, sent = self.run_main(items, st)
        self.assertIn("0 unseen", repeat.getvalue())
        self.assertEqual((st2["deadlines"], sent), (st["deadlines"], []))

    def test_skip_reasons_in_collection_and_merge(self):
        today = dt.datetime.now(track.KST).date()
        items = [cand("Unrelated article", source="openai-rn", date=today.isoformat()),
                 cand("Introducing GPT-6.4 Nova", source="openai-rn", date=(today - dt.timedelta(days=20)).isoformat()),
                 cand("Introducing GPT-6.3 Astra", source="openai-rn", date=today.isoformat()),
                 cand("Meet GPT-6.3 Astra", source="openai-rn", date=today.isoformat())]
        with redirect_stdout(StringIO()) as log:
            _, _, sent = self.run_main(items, {"seen": [], "sources": ["openai-rn"]})
        self.assertEqual(len(sent), 1)
        for reason in ("not relevant", "outside 14-day window", "duplicate launch"):
            self.assertIn(reason, log.getvalue())
        self.assertIn("openai-rn", log.getvalue())

    def test_restored_table_deadline_is_fresh_even_if_seen(self):
        today = dt.datetime.now(track.KST).date()
        due = (today + dt.timedelta(days=30)).isoformat()
        row = cand("GPT-6.2 Sol deprecated", source="openai-rn", date=today.isoformat(), lifecycle=True, row="sol", due=due)
        state = {"sources": ["openai-rn"], "seen": [row["key"]], "deadlines": {"sol": (today + dt.timedelta(days=60)).isoformat()}}
        d, st, sent = self.run_main([row], state)
        self.assertEqual([e["due"] for e in sent], [due])
        self.assertEqual(st["deadlines"], {"sol": due})
        self.assertEqual([u["date"] for u in d["upcoming"]], [due])
        self.assertEqual(self.run_main([row], st)[2], [])

    def test_news_test_does_not_collect_or_write(self):
        state = {"seen": [], "sources": ["openai-rn"]}
        d, st, sent = self.run_main([cand("Introducing GPT-6.4 Nova")], state, ["--test-alert"])
        self.assertEqual(st, state)
        self.assertEqual(d, data(launch("GPT-6.2 Sol", "openai", "2026-11-01")))
        self.assertEqual(sent, d["events"])

    def test_one_alert_per_company(self):
        today = dt.datetime.now(track.KST).date().isoformat()
        items = [cand("Introducing GPT-6.4 Nova", source="openai-rn", date=today),
                 cand("Skydive in ChatGPT for Mac", source="openai-rn", app="ChatGPT", date=today),
                 cand("Explore is now in beta", source="openai-rn", vendor="anthropic", app="Claude", date=today)]
        self.run_main(items, {"seen": [], "sources": ["openai-rn"]})
        self.assertEqual(self.calls, [["openai", "openai"], ["anthropic"]])

    def test_a_new_source_starts_quietly(self):
        d, st, sent = self.run_main([cand("Introducing GPT-6.4 Nova", source="openai-rn")], {"seen": [], "sources": ["other"]})
        self.assertEqual((len(d["events"]), sent), (1, []))
        self.assertIn("openai-rn", st["sources"])


class Workflow(unittest.TestCase):
    def test_test_alerts_are_isolated_from_writes_and_deploy(self):
        workflow = (Path(__file__).resolve().parents[1] / ".github/workflows/track.yml").read_text(encoding="utf-8")
        track_job, rest = workflow.split("\n  track:\n", 1)[1].split("\n  test-news:\n", 1)
        news, rest = rest.split("\n  deploy:\n", 1)
        deploy, failure = rest.split("\n  notify-failure:\n", 1)
        self.assertIn("    if: github.event_name != 'push' && !inputs.test_news_alert && !inputs.test_failure_alert\n", track_job)
        self.assertIn("run: python tracker/track.py\n", track_job)
        self.assertIn("git push", track_job)
        self.assertIn("    if: inputs.test_news_alert\n", news)
        self.assertIn("contents: read", news)
        self.assertIn("run: python tracker/track.py --test-alert\n", news)
        self.assertNotIn("run: python tracker/track.py\n", news)
        self.assertNotIn("git push", news)
        self.assertIn("    if: always() && (github.event_name == 'push' || needs.track.result == 'success')\n", deploy)
        self.assertIn("    if: failure() || inputs.test_failure_alert\n", failure)


class Translation(unittest.TestCase):
    def test_names_are_kept(self):
        q, names = translate._protect("Your dot on Apple Watch. Use gemini-4-argon with Claude Code in VS Code.", ("dot",))
        self.assertEqual(names, ["dot", "Apple Watch", "gemini-4-argon", "Claude Code", "VS Code"])
        self.assertNotIn("Apple", q)

    def test_particles(self):
        self.assertEqual([n + translate._josa(n, p) for n, p in [("Mac", "를"), ("Claude", "을"), ("dot", "가"), ("Claude Code", "으로")]],
                         ["Mac을", "Claude를", "dot이", "Claude Code로"])


if __name__ == "__main__":
    unittest.main()
