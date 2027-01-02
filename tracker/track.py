#!/usr/bin/env python3
"""Frontier model release tracker.

Polls official Google / OpenAI / Anthropic pages, detects new model releases and
deprecations, updates site/data.json + site/feed.xml, and sends notifications.
Runs anywhere Python runs (GitHub Actions cron by default). No Claude session needed.

Usage:
  python tracker/track.py               # normal run
  python tracker/track.py --bootstrap   # first run: remember everything that exists now, add nothing
  python tracker/track.py --dry-run     # print what would change, write nothing, notify nobody
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html
import json
import os
import re
import sys
import time
from email.utils import format_datetime, parsedate_to_datetime
from pathlib import Path
from defusedxml import ElementTree as ET  # rejects entity-expansion (billion laughs) payloads

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tables  # noqa: E402  (benchmark tables on announcement pages)
import translate  # noqa: E402  (Korean for the news text)
from plain import bench, facts, head_ko, plain_ko, title_ko  # noqa: E402  (plain-language Korean title and summary, no AI service)

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
STATE = ROOT / "tracker" / "state.json"
KST = dt.timezone(dt.timedelta(hours=9))
UA = {"User-Agent": "Mozilla/5.0 (compatible; frontier-radar/1.0; +https://github.com)"}

# ---------------------------------------------------------------- sources
SOURCES = [
    # dated changelog pages: split into sections by "Month D, YYYY"
    {"id": "gem-changelog", "name": "Gemini API changelog", "vendor": "google", "kind": "dated", "url": "https://aistudio.google.com/docs/changelog"},
    {"id": "claude-rn", "name": "Claude Platform 릴리스 노트", "vendor": "anthropic", "kind": "dated", "url": "https://platform.claude.com/docs/en/release-notes/overview"},
    {"id": "openai-rn", "name": "OpenAI 모델 릴리스 노트", "vendor": "openai", "kind": "dated", "url": "https://help.openai.com/en/articles/9624314-model-release-notes"},
    # news feeds
    {"id": "openai-news", "name": "OpenAI News RSS", "vendor": "openai", "kind": "rss", "url": "https://openai.com/news/rss.xml"},
    {"id": "google-ai", "name": "Google AI 블로그 RSS", "vendor": "google", "kind": "rss", "url": "https://blog.google/technology/ai/rss/"},
    {"id": "deepmind", "name": "Google DeepMind 블로그 RSS", "vendor": "google", "kind": "rss", "url": "https://deepmind.google/blog/rss.xml"},
    # what changes in the apps: one entry per headline (Duet, Explore, Skydive, usage limits...)
    {"id": "chatgpt-rn", "name": "ChatGPT 릴리스 노트", "vendor": "openai", "kind": "notes", "style": "headings", "product": "ChatGPT",
     "url": "https://help.openai.com/en/articles/6825453-chatgpt-release-notes"},
    {"id": "claude-changelog", "name": "Claude 변경 기록", "vendor": "anthropic", "kind": "notes", "style": "dated-titles", "product": "Claude",
     "url": "https://claude.com/changelog", "pages": 4},
    # the companies' official YouTube channels
    {"id": "openai-yt", "name": "OpenAI YouTube", "vendor": "openai", "kind": "atom", "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCXZCJLdBC09xxGZ6gcdrc6A"},
    {"id": "anthropic-yt", "name": "Anthropic YouTube", "vendor": "anthropic", "kind": "atom", "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCrDwWp7EBBv4NwvScIpBDOA"},
    {"id": "deepmind-yt", "name": "Google DeepMind YouTube", "vendor": "google", "kind": "atom", "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCP7jMXSY2xbc3KCAE0MHQ-A"},
    # the OpenAI API changelog, read as the Markdown the docs site serves (".md")
    {"id": "openai-api", "name": "OpenAI API 변경 기록", "vendor": "openai", "kind": "md", "url": "https://developers.openai.com/api/docs/changelog.md"},
    # model lifecycle tables: a retirement date appearing for a lineup model, and a new model's row as a safety net
    {"id": "openai-life", "name": "OpenAI 모델 지원 종료 표", "vendor": "openai", "kind": "lifecycle", "url": "https://developers.openai.com/api/docs/deprecations.md"},
    {"id": "claude-life", "name": "Claude 모델 지원 종료 표", "vendor": "anthropic", "kind": "lifecycle", "url": "https://platform.claude.com/docs/en/about-claude/model-deprecations.md"},
    {"id": "gemini-life", "name": "Gemini 모델 지원 종료 표", "vendor": "google", "kind": "lifecycle", "url": "https://aistudio.google.com/docs/deprecations.md"},
    # what changes in the Gemini app ("2026.12.15", a headline, then "What: ...")
    {"id": "gemini-rn", "name": "Gemini 앱 릴리스 노트", "vendor": "google", "kind": "notes", "style": "what-heads", "product": "Gemini",
     "url": "https://gemini.google/release-notes/"},
    # Anthropic has no news feed: watch article links on the news index
    {"id": "anthropic-news", "name": "Anthropic News", "vendor": "anthropic", "kind": "links", "url": "https://www.anthropic.com/news", "base": "https://www.anthropic.com"},
]
# the sources read before the tracker remembered which sources it knows (state.json without "sources")
LEGACY_SOURCES = ("gem-changelog", "claude-rn", "openai-rn", "openai-news", "google-ai", "deepmind", "chatgpt-rn", "claude-changelog",
                  "openai-yt", "anthropic-yt", "deepmind-yt", "anthropic-news")
MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"
DATE_RE = re.compile(rf"\b({MONTHS}) (\d{{1,2}}), (20\d\d)\b")
SHORT = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec"
ANY_DATE_RE = re.compile(rf"\b({MONTHS}|{SHORT})\.? (\d{{1,2}}), (20\d\d)\b")


def any_iso(m: re.Match) -> str:
    """The ISO date a match names; '' for a date that does not exist (February 30), so one typo never fails a source."""
    try:
        return dt.date(int(m.group(3)), [x[:3] for x in MONTHS.split("|")].index(m.group(1)[:3].title()) + 1, int(m.group(2))).isoformat()
    except ValueError:
        return ""
# Gemini tiers are named after chemical elements (Hydrogen, Helium, Carbon, Neon, Argon...), with or without a version
ELEMENTS = ("Hydrogen|Helium|Lithium|Beryllium|Boron|Carbon|Nitrogen|Oxygen|Fluorine|Neon|Sodium|Magnesium|Aluminium|Aluminum|Silicon|"
            "Phosphorus|Sulfur|Chlorine|Argon|Potassium|Calcium|Scandium|Titanium|Vanadium|Chromium|Manganese|Iron|Cobalt|Nickel|Copper|"
            "Zinc|Gallium|Germanium|Arsenic|Selenium|Bromine|Krypton|Rubidium|Strontium|Yttrium|Zirconium|Niobium|Molybdenum|"
            "Technetium|Ruthenium|Rhodium|Palladium|Silver|Cadmium|Indium|Tin|Antimony|Tellurium|Iodine|Xenon")
# OpenAI names tiers after sky bodies (Sol, Terra, Luna, Astra...), Anthropic after literary forms (Haiku, Sonnet, Opus...)
SKY = "Sol|Helios|Terra|Gaia|Luna|Selene|Astra|Stella|Nova|Vega|Sirius|Polaris|Orion|Mars|Venus|Jupiter|Saturn|Mercury|Neptune|Comet|Aurora"
LIT = "Opus|Sonnet|Haiku|Fable|Mythos|Ode|Elegy|Ballad|Villanelle|Tanka|Senryu|Saga|Epic|Legend|Parable|Tale|Myth|Magnum"
NAME_RE = re.compile(
    rf"(GPT[-‑ ]?\d[\w.\-]*(?: (?:{SKY}|Cyber|Chat|Pro|mini|nano|Codex|Live|Rosalind)\b)*"
    r"|gpt-[\w.\-]+|\bo\d(?:-[\w]+)?\b"
    rf"|Gemini(?: \d[\d.]*)?(?: (?:Pro|Flash|Flash-Lite|Ultra|{ELEMENTS}|Omni|Decision|Robotics|Nano)\b)+(?: [\d.]+)?(?: Flash)?"
    r"|gemini-[\w.\-]+|Gemma \d[\w.]*|Genie \d|Veo \d[\w.]*|Imagen \d[\w.]*|GPT Image [\d.]+"
    rf"|Claude (?:{LIT}) \d[\d.]*|claude-(?:{LIT.lower()})-\d[\d\-]*|Claude \d[\d.]*(?: (?:{LIT})\b)?"
    # not "Claude 3D Builds" (a product), nor "Claude 4 and later models" (every model since then)
    r"(?![\d.]*\w)(?! (?:and|or) (?:later|newer|above|up)\b))", re.I)
LAUNCH_WORDS = (r"\bintroduc(?:e|es|ed|ing)\b|launch|releas|now available|generally available|\bGA\b|preview|experimental|rolling out|new model"
                r"|available (?:in|on|to)|\bmeet\b|announc|unveil|say hello|\b(?:is|are) here\b|\bdebut|available today|now live")
ACTION_RE = re.compile(LAUNCH_WORDS + r"|introduc"
                       r"|deprecat|retir|sunset|shut ?down|discontinu|routes? (?:\w+ )?to\b|will be removed|removal of", re.I)
RETIRE_RE = re.compile(r"deprecat|retir|sunset|shut ?down|discontinu|routes? (?:\w+ )?to\b|will be removed|removal of", re.I)
# a launch has to be announced as one: a note that only changes settings of a model (e.g. "update each agent that sets
# speed on Claude Opus 4.8") is not a new model
# pricing notes ("introductory pricing ended", "standard pricing") are a change, not a launch
PRICE_RE = re.compile(r"\bpric(?:e|es|ing)\b|\brate limits?\b|\bdiscount", re.I)
LAUNCH_RE = re.compile(LAUNCH_WORDS, re.I)
# specialised variants and product features (decision, research, image, voice, video, world, security, chat tab...):
# reported briefly as a feature, not as a new model
FEATURE_RE = re.compile(r"\b(decision|rosalind|research|image|imagen|genie|omni|live|voice|audio|tts|realtime|transcribe|cyber"
                        r"|chat|codex|embedding|robotics|veo|health\w*|configs?|fast mode|banana|lyria|flow)\b|gpt-image", re.I)
# a model made for images, video, speech or embeddings is a specialised one, whatever its name
MEDIA_RE = re.compile(r"\b(?:for|supports?) (?:image|video|music|speech|audio) (?:generation|editing)|\bimage generation and editing\b|\btext-to-(?:speech|image|video)\b", re.I)


MAX_BYTES = 8 * 1024 * 1024  # an official page or feed is far smaller; anything bigger is refused


def get(url: str, **kw) -> requests.Response:
    if not url.startswith("https://"):
        raise ValueError(f"refusing non-https url: {url[:80]}")
    r = requests.get(url, headers={**UA, **kw.pop("headers", {})}, timeout=40, stream=True, **kw)
    r.raise_for_status()
    body = b""
    for chunk in r.iter_content(65536):
        body += chunk
        if len(body) > MAX_BYTES:
            r.close()
            raise ValueError(f"response over {MAX_BYTES} bytes: {url[:80]}")
    r._content = body
    return r


def safe_url(u: str | None) -> str | None:
    """Only plain https links to the vendors' own sites reach the page."""
    if not u or not re.match(r"^https://[A-Za-z0-9.-]+(/[^\s\"'<>]*)?$", u):
        return None
    host = u.split("/")[2].lower()
    ok = ("openai.com", "anthropic.com", "claude.com", "google.com", "google", "deepmind.google", "blog.google", "googleblog.com")
    return u if any(host == h or host.endswith("." + h) for h in ok) else None


def unmark(t: str) -> str:
    """Markdown from changelog pages read as text: [label](link) -> label, **bold** and `code` -> plain."""
    t = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", t)
    return re.sub(r"\*\*|__|`", "", t)


def clean(t: str, n: int) -> str:
    """Plain text only: no control characters, bounded length."""
    return re.sub(r"[\x00-\x1f\x7f]", " ", t or "").strip()[:n]


def html_text(s: str) -> str:
    s = re.sub(r"(?is)<(script|style|svg)[^>]*>.*?</\1>", " ", s)
    s = re.sub(r"(?i)<br\s*/?>|</(p|li|h\d|div|tr)>", "\n", s)
    s = re.sub(r"<[^>]+>", " ", s)
    s = html.unescape(s)
    s = re.sub(r"[ \t ]+", " ", s)
    return re.sub(r"\n\s*\n+", "\n", s).strip()


def iso(m: re.Match) -> str:
    return any_iso(m)


def key_of(*parts: str) -> str:
    return hashlib.sha1("|".join(parts).encode()).hexdigest()[:16]


# ---------------------------------------------------------------- collectors
def collect_dated(src):
    text = html_text(get(src["url"]).text)
    # a date opens a section only when it starts a line (dates inside sentences are deadlines, not headers)
    marks = [m for m in DATE_RE.finditer(text)
             if re.fullmatch(r"#*\s*", text[text.rfind("\n", 0, m.start()) + 1: m.start()])
             and len(text[m.end(): (text.find("\n", m.end()) + 1 or len(text))].strip()) < 40]
    out = []
    for i, m in enumerate(marks):
        body = text[m.end(): marks[i + 1].start() if i + 1 < len(marks) else m.end() + 3000].strip()
        if len(body) < 30:
            continue
        # changelogs hold several bullets per date: one candidate per bullet/line
        # markdown changelogs (Gemini) use bullets that wrap over lines; HTML notes (Claude, OpenAI) use one paragraph per line
        parts = re.split(r"\n\s*(?:\*|•|-)\s+", body) if re.search(r"\n\s*\*\s+", body) else body.split("\n")
        for chunk in parts[:16]:
            chunk = re.sub(r"\s+", " ", chunk).strip()
            if len(chunk) < 25:
                continue
            title = re.split(r"(?<=[.:])\s", re.sub(r"[*`]", "", chunk), maxsplit=1)[0][:160]
            out.append({"key": key_of(src["id"], iso(m), chunk[:200]), "vendor": src["vendor"], "source": src["id"],
                        "date": iso(m), "title": title, "text": chunk[:1500], "url": src["url"]})
    return out


SHORT_MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec"
NOTE_DATE_RE = re.compile(rf"^((?:{MONTHS})|(?:{SHORT_MONTHS}))\.? (\d{{1,2}}), (20\d\d)\s*(.*)$")
NOTE_DOT_RE = re.compile(r"^(20\d\d)\.(\d\d)\.(\d\d)$")  # Gemini app release notes: "2026.12.15"
# Claude changelog tags: an entry for the apps names a Claude product; one only for the developer platform does not
CLAUDE_APP_TAG = re.compile(r"\bClaude\b(?! Platform| Managed| API)|Claude Code|Claude Duet|Claude Science|Claude Tag|Artifacts|Voice|Claude Individual")


# app news the owner does not follow: Claude for Microsoft 365 (Excel, Word, PowerPoint, Outlook) and Claude Cowork
# and weekly roundups ("Also shipped this week: December 7–11"), which only list items already reported one by one
SKIP_NEWS_RE = re.compile(r"Microsoft 365|\b(?:Claude )?for (?:Microsoft )?(?:Excel|Word|PowerPoint|Outlook)\b|\bin (?:Excel|Word|PowerPoint|Outlook)\b|\bCowork\b"
                          r"|^(?:also )?shipped this week\b|^(?:this|last) week in\b|^week in review\b", re.I)


def collect_notes(src):
    """Product release notes: one candidate per headline, with the lines under it."""
    lines = []
    for n in range(1, src.get("pages", 1) + 1):  # a paged changelog: about two weeks over its first pages
        page = html_text(get(src["url"] + (f"?page={n}" if n > 1 else "")).text)
        lines += [x for x in (re.sub(r"\s+", " ", y).strip() for y in page.split("\n")) if x]
    out, date, cur = [], None, None

    def flush():
        nonlocal cur
        if cur and cur["body"]:
            body = cur["body"][:8]
            if src["id"] == "claude-changelog" and (not CLAUDE_APP_TAG.search(body[-1]) or body[-1].startswith("Admin controls")
                                                   or SKIP_NEWS_RE.search(cur["title"] + " " + body[-1])):
                cur = None
                return
            if src["id"] == "claude-changelog":  # the last line is the entry's tags ("Beta Claude Claude Tag +4"), not prose
                body = body[:-1] or body
            out.append({"key": key_of(src["id"], cur["date"], cur["title"]), "vendor": src["vendor"], "source": src["id"],
                        "date": cur["date"], "title": cur["title"][:160], "text": (cur["title"] + ". " + " ".join(body))[:1500],
                        "url": src["url"], "app": src.get("product", "")})
        cur = None

    for i, line in enumerate(lines):
        d = NOTE_DOT_RE.match(line)
        if d:
            flush()
            date = f"{d.group(1)}-{d.group(2)}-{d.group(3)}"
            continue
        m = NOTE_DATE_RE.match(line)
        if m:
            mon = m.group(1)[:3].title()
            date = f"{m.group(3)}-{SHORT_MONTHS.split('|').index(mon) + 1:02d}-{int(m.group(2)):02d}"
            if m.group(4) and src.get("style") == "dated-titles":  # "Dec 17, 2026 Claude Sheets is now generally available"
                flush()
                cur = {"date": date, "title": m.group(4), "body": []}
            elif src.get("style") == "headings":
                flush()
            continue
        if date is None or line.startswith(("©", "View more", "Was this article helpful")):
            continue
        nxt = lines[i + 1] if i + 1 < len(lines) else ""
        if src.get("style") == "what-heads":  # a headline is the line right above its "What:" line
            if nxt.startswith("What:") and len(line) <= 160:
                flush()
                cur = {"date": date, "title": line, "body": []}
            elif cur is not None and not line.startswith("Why:"):
                cur["body"].append(re.sub(r"^What:\s*", "", line))
            continue
        if (src.get("style") == "headings" and len(line) <= 90 and not re.search(r"[.!?:;,)]$", line)
                and len(nxt) > len(line) and not NOTE_DATE_RE.match(nxt)):
            flush()
            cur = {"date": date, "title": line, "body": []}
        elif cur is not None:
            cur["body"].append(line)
        if len(out) >= 120:
            break
    flush()
    return out


def collect_md(src):
    """A changelog served as Markdown: "## December, 2026", then one "### Dec 18" section per entry (or both one level
    deeper, as OpenAI moved them in December 2026), whose first line
    is its tags ("Feature · Model: gpt-live-1.2 · API: ...") and the rest its text."""
    out, year, date, buf = [], None, None, []

    def flush():
        if date and buf:
            tags = buf[0] if re.match(r"^(Feature|Update|Deprecation|Fix|Change)\b", buf[0]) else ""
            body = unmark(" ".join(buf[1:] if tags else buf)).strip()
            if len(body) >= 25:
                title = re.split(r"(?<=[.!?])\s", body, maxsplit=1)[0][:160]
                out.append({"key": key_of(src["id"], date, body[:200]), "vendor": src["vendor"], "source": src["id"],
                            "date": date, "title": title, "text": f"{title} {body[len(title):]} {tags}".strip()[:1500], "url": src["url"][:-3]})
    for raw in get(src["url"]).text.splitlines():
        line = raw.strip()
        y = re.match(rf"^#{{2,3}}\s+(?:{MONTHS}),?\s+(20\d\d)\s*$", line)
        if y:
            flush(); buf = []; date = None; year = y.group(1)
            continue
        h = re.match(rf"^#{{3,4}}\s+({SHORT}|{MONTHS})\.?\s+(\d{{1,2}})\s*$", line)
        if h and year:
            flush(); buf = []
            date = any_iso(re.match(r"(\w+) (\d+) (\d+)", f"{h.group(1)} {h.group(2)} {year}"))
            continue
        if line.startswith("#"):
            flush(); buf = []; date = None
            continue
        if line and date:
            buf.append(re.sub(r"^[-*]\s+", "", line))
        if len(out) >= 80:
            break
    flush()
    return out


def pretty(model_id: str) -> str:
    """An API id read as a name: claude-opus-5-5 -> Claude Opus 5.5, gemini-4-hydrogen -> Gemini 4 Hydrogen, gpt-6.2-sol -> GPT-6.2 Sol."""
    n = re.sub(r"-(?:20\d{6}|\d{4}-\d\d-\d\d)$", "", model_id.strip("`").lower())
    if n.startswith("gpt-"):
        head, _, rest = n[4:].partition("-")
        return "GPT-" + head + "".join(" " + w.title() for w in rest.split("-") if w)
    n = re.sub(r"(\d)-(\d)", r"\1.\2", n)
    return " ".join(w if re.match(r"\d", w) else w.title() for w in n.split("-"))


def _cells(row: str) -> list[str]:
    if row.lstrip().startswith("|"):
        return [unmark(html_text(c)).strip() for c in row.strip().strip("|").split("|")]
    return [unmark(html_text(c)).strip() for c in re.findall(r"(?is)<t[hd][^>]*>(.*?)</t[hd]>", row)]


PROVISIONAL_DATE_RE = re.compile(
    r"\b(?:not sooner|no earlier than|not before|to be announced|tbd|no shutdown|n/a|tentative|"
    r"earliest|estimat(?:e|ed)|provisional|approximate(?:ly)?)\b", re.I)


def log_skip(c, reason):
    """Keep Actions diagnostics to one line per decision, without the source body or URL."""
    print(f"[skip] {c['source']} {c['date']} {clean(c['title'], 120)} | {reason}")


def collect_lifecycle(src):
    """A model lifecycle (deprecations) table. Each row: the model, and its release date, state and retirement date where
    the table has them. A row yields a retirement when it carries a real retirement date (not "not sooner than", "to be
    announced", "no shutdown date"), and a release when it has a release date; a table with neither (Claude's) yields
    each row as a model that exists, so a model whose launch no other source reported still shows up."""
    page = get(src["url"]).text
    rows = [r for r in page.splitlines() if r.strip().startswith("|")] + re.findall(r"(?is)<tr[^>]*>.*?</tr>", page)
    out, head, today = [], [], dt.datetime.now(KST).date().isoformat()
    # Resolve conflicting rows before comparing against state. Notice date, not shutdown date,
    # establishes precedence. A dated notice wins over an undated one. Keep the first on ties.
    notices = {}
    for row in rows:
        cells = _cells(row)
        if not cells or all(re.fullmatch(r":?-+:?", c) for c in cells if c):
            continue
        raw = row  # backticks (ids) and digits (dates) survive in the raw row
        if not re.search(r"`|\d", raw):  # a header row (no ids, no dates): remember what each column holds
            head = [c.lower() for c in cells]
            continue
        ids = [i for c in cells[:2] for i in re.findall(r"(?<![\w.-])((?:gpt|gemini|claude)-[\w.\-]*\w|o\d(?:-[\w]+)?)(?![\w.-])", c, re.I)]
        if not ids:  # a model outside the three families' naming (tts-1, whisper-1): not tracked
            continue
        col = lambda *words: next((i for i, h in enumerate(head) if any(w in h for w in words)), None)
        def date_in(i):
            if i is None or i >= len(cells) or PROVISIONAL_DATE_RE.search(cells[i]):
                return None
            m = ANY_DATE_RE.search(cells[i])
            return any_iso(m) if m else None
        name, mid = pretty(ids[0]), ids[0]
        state = cells[col("state", "status")] if col("state", "status") is not None and col("state", "status") < len(cells) else ""
        repl = cells[col("replacement")] if col("replacement") is not None and col("replacement") < len(cells) else ""
        due_col = col("shutdown", "retire")
        rdate, out_date = date_in(col("release")), date_in(due_col)
        base = {"vendor": src["vendor"], "source": src["id"], "url": src["url"][:-3], "lifecycle": True}
        due_text = cells[due_col] if due_col is not None and due_col < len(cells) else ""
        if PROVISIONAL_DATE_RE.search(state):
            out_date = None
        if not out_date and ANY_DATE_RE.search(due_text):
            reason = "provisional" if PROVISIONAL_DATE_RE.search(due_text + " " + state) else "invalid"
            log_skip({**base, "date": today, "title": mid}, f"{reason} shutdown date: {clean(due_text, 80)}")
        if out_date and not re.search(r"\bactive\b", state, re.I):
            day = dt.date.fromisoformat(out_date)
            text = (f"{name} ({mid}) is deprecated. Shutdown date: {day.strftime('%B')} {day.day}, {day.year}."
                    + (f" Recommended replacement: {repl}." if repl and not ANY_DATE_RE.search(repl) else ""))
            notice = date_in(col("notice", "announc", "deprecation date", "deprecated on")) or ""
            if not notice and "deprecated" in head:
                notice = date_in(head.index("deprecated")) or ""
            item = {**base, "key": key_of(src["id"], mid, "retire", out_date), "date": today,
                    "row": key_of(src["id"], mid), "due": out_date, "title": f"{name} deprecated", "text": text}
            if mid not in notices:
                notices[mid] = (notice, len(out))
                out.append(item)
            else:
                prior, index = notices[mid]
                if notice > prior:
                    notices[mid] = (notice, index)
                    item, out[index] = out[index], item
                if item["due"] == out[index]["due"]:
                    log_skip(item, f"duplicate shutdown date {item['due']}")
                else:
                    reason = "older notice" if notice and prior and notice != prior else "missing or tied notice date"
                    log_skip(item, f"{reason}: dropped {item['due']}, kept {out[index]['due']}")
        if rdate:
            out.append({**base, "key": key_of(src["id"], mid, "release"), "date": rdate, "title": f"{name} released",
                        "text": f"{name} ({mid}) released."})
        elif col("release") is None and re.search(r"\bactive\b", state, re.I):
            out.append({**base, "key": key_of(src["id"], mid, "row"), "date": today, "title": f"{name} released",
                        "text": f"{name} ({mid}) is now available."})
    return out


def collect_atom(src):
    """A YouTube channel's feed (Atom): title, link, date and description of each video."""
    ns = {"a": "http://www.w3.org/2005/Atom", "m": "http://search.yahoo.com/mrss/"}
    root = ET.fromstring(get(src["url"]).content)
    out = []
    for e in root.findall("a:entry", ns):
        title = (e.findtext("a:title", namespaces=ns) or "").strip()
        link = (e.find("a:link", ns).get("href") if e.find("a:link", ns) is not None else "") or ""
        date = (e.findtext("a:published", namespaces=ns) or "")[:10] or dt.datetime.now(KST).date().isoformat()
        desc = e.findtext("m:group/m:description", namespaces=ns) or ""
        out.append({"key": key_of(src["id"], link or title), "vendor": src["vendor"], "source": src["id"],
                    "date": date, "title": title, "text": f"{title}. {desc}"[:1500], "url": link})
    return out


def collect_rss(src):
    root = ET.fromstring(get(src["url"]).content)
    out = []
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        desc = html_text(it.findtext("description") or "")
        try:
            date = parsedate_to_datetime(it.findtext("pubDate")).astimezone(KST).date().isoformat()
        except Exception:
            date = dt.datetime.now(KST).date().isoformat()
        out.append({"key": key_of(src["id"], link or title), "vendor": src["vendor"], "source": src["id"],
                    "date": date, "title": title, "text": f"{title}. {desc}"[:1500], "url": link})
        if len(out) >= 60:
            break
    return out


def collect_links(src):
    page = get(src["url"]).text
    out, seen = [], set()
    for href, inner in re.findall(r'href="(/news/[a-z0-9\-]+)"[^>]*>(.*?)</a>', page, re.S):
        if href in seen:
            continue
        seen.add(href)
        title = html_text(inner)[:200] or href.rsplit("/", 1)[-1].replace("-", " ")
        out.append({"key": key_of(src["id"], href), "vendor": src["vendor"], "source": src["id"],
                    "date": dt.datetime.now(KST).date().isoformat(), "title": title,
                    "text": title + " " + href.rsplit("/", 1)[-1].replace("-", " "), "url": src["base"] + href})
    return out


COLLECT = {"dated": collect_dated, "rss": collect_rss, "links": collect_links, "notes": collect_notes, "atom": collect_atom,
           "md": collect_md, "lifecycle": collect_lifecycle}


ELEMENT_MODEL_RE = re.compile(rf"(?:Gemini(?: \d[\d.]*)? |gemini-(?:[\d.]+-)?)(?:{ELEMENTS})\b", re.I)


def _is_model(name: str) -> bool:
    """A model name: one with a version number ('Gemini 4 Neon', 'gpt-6.2-sol') or a Gemini element tier without one
    ('Gemini Helium', 'gemini-helium'); 'gemini-api' or 'Gemini app' is a product, not a model."""
    return bool(re.search(r"\d", name) or ELEMENT_MODEL_RE.match(name))


def _model_in(text: str) -> bool:
    return any(_is_model(m.group(0)) for m in NAME_RE.finditer(text))


# "Succeeding gemini-4-hydrogen", "successor to GPT-6.2 Sol", "replaces Claude Haiku 5": the model a launch takes over from
SUCCEEDS_RE = re.compile(r"\b(?:succeed(?:s|ing)?|successor to|replac(?:es|ing))\s+(?:the\s+)?", re.I)


def successor_of(data, ev, text: str) -> list[str]:
    """The lineup models a launch says it succeeds, named as this site names them."""
    out = []
    for m in SUCCEEDS_RE.finditer(text):
        n = NAME_RE.match(text, m.end())
        if not n or not _is_model(n.group(0)):
            continue
        want = _parts(n.group(0))
        for e in data["events"]:
            if e["vendor"] == ev["vendor"] and e["type"] == "launch":
                for name in expand(e["model"]):
                    if _parts(name) == want and name not in out and _parts(name) != _parts(ev["model"]):
                        out.append(name)
    return out


DATE_META_RE = re.compile(r'"datePublished"\s*:\s*"(20\d\d-\d\d-\d\d)|article:published_time"\s+content="(20\d\d-\d\d-\d\d)')


def page_date(url: str) -> str | None:
    """The publication date an article page states about itself (feeds sometimes carry a wrong one)."""
    try:
        m = DATE_META_RE.search(get(url).text)
    except Exception:  # noqa: BLE001
        return None
    return (m.group(1) or m.group(2)) if m else None


# product features announced in the companies' own news (no model name): "Bringing dots to more people in ChatGPT",
# "Introducing ChatGPT Pulse", "Codex is now available in ...". Customer stories in the same feeds are left out.
PRODUCT_RE = re.compile(r"\b(ChatGPT|Codex|Sora|Operator|Atlas|Gemini(?: app| CLI| Code Assist| Live)?|NotebookLM|AI Studio|Antigravity|Jules|Flow|"
                        r"Claude(?: Code| for \w+| app)?|Claude\.ai)\b")
FEATURE_TITLE_RE = re.compile(r"^(introducing|bringing|meet|announcing|launching|new in)\b|\b(is|are) now (available|live|rolling out)\b"
                              r"|\brolling out\b|\bcomes? to\b|\bnow (in|on) \w|\bexpands? (to|in)\b", re.I)
STORY_RE = re.compile(r"^how\b|\b(uses?|using|builds?|built|powers?|helps?|scales?|transforms?|case study|customers?|partners? with|partnership)\b", re.I)


FEED_IDS = ("openai-news", "google-ai", "deepmind", "anthropic-news", "openai-yt", "anthropic-yt", "deepmind-yt")


# A video is often titled by what you do in it ("Preview iOS apps in Codex Cloud"); its description says whether that is
# new ("You can now ..."). Tutorials, interviews and customer stories stay out.
VIDEO_PRODUCT_RE = re.compile(PRODUCT_RE.pattern + r"|\b(Skydive|Nano Banana|Lyria|Veo|Genie|Duet)\b")
VIDEO_NEWS_RE = re.compile(r"\byou can now\b|\b(?:is|are) (?:now )?here\b|\b(?:is|are) (?:now |also )?rolling out\b|\b(?:is|are) now (?:available|live|in beta)\b"
                           r"|\bnow available\b|\bstarting today\b", re.I)
VIDEO_SKIP_RE = re.compile(r"^how\b|\bhow to\b|^why\b|\?|behind the scenes|get the most|\bpodcast\b|\bepisode\b|\bep\. ?\d|\btips\b|\buses?\b|\bcustomers?\b"
                           r"|^(?:the )?making\b|\bfor developers\b|look back|holiday", re.I)


def video_product(c) -> str:
    """The product an official video shows something new in; '' for any other video."""
    t = c["title"]
    m = VIDEO_PRODUCT_RE.search(t)
    if not c["source"].endswith("-yt") or not m or VIDEO_SKIP_RE.search(t) or _model_in(t):
        return ""
    return m.group(0) if VIDEO_NEWS_RE.search(c["text"][:500]) else ""


def product_news(c) -> bool:
    """A product feature announced in the companies' own news or videos: the title announces it ("Introducing ...",
    "Meet ...", "... is now available") and names one of their products, or opens with Introducing/Meet/Announcing."""
    t = c["title"]
    return bool(c["source"] in FEED_IDS and FEATURE_TITLE_RE.search(t) and not STORY_RE.search(t)
                and (PRODUCT_RE.search(t) or re.match(r"(introducing|meet|announcing)\b", t, re.I)))


def relevant(c) -> bool:
    if SKIP_NEWS_RE.search(c["title"]):
        return False
    if c.get("app"):  # every headline in the apps' own release notes is news
        return True
    if c["source"] in FEED_IDS:
        # news feeds carry customer stories that mention models: the title itself must announce something
        title = c["title"]
        price_note = PRICE_RE.search(title) and not STORY_RE.search(title)
        return bool(_model_in(title) and (ACTION_RE.search(title) or price_note)) or product_news(c) or bool(video_product(c))
    head = c["title"] + " " + c["text"][:400]
    return bool(_model_in(head) and (ACTION_RE.search(head) or PRICE_RE.search(c["title"])))


def norm(model: str) -> str:
    return re.sub(r"[^a-z0-9]", "", model.lower().replace("claude", "").replace("gemini", "gem"))


# ---------------------------------------------------------------- merge into site data
def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:48]


def feature_name(title: str) -> str:
    """What a product announcement is about: 'Bringing dots to more people in ChatGPT' -> 'ChatGPT dots'."""
    t = unmark(title).strip(" .:")
    m = re.match(r"(?:introducing|bringing|meet|announcing|launching|new in)\s+(.+?)(?:\s+(?:to|in|on|with|across)\b|:|\s[—–-]\s|[—–]|$)", t, re.I)
    name = (m.group(1) if m else re.split(r"\s+(?:is|are|comes?|expands?|now|rolling)\b", t, maxsplit=1, flags=re.I)[0]).strip(" .,:")
    name = re.sub(r"^(the|a|an)\s+", "", name, flags=re.I)
    prod = PRODUCT_RE.search(t)
    if prod and prod.group(0).lower() not in name.lower():
        name = f"{prod.group(0)} {name}"
    return name[:60] or t[:60]


def to_event(c):
    if not c.get("app") and not product_news(c) and video_product(c):  # told like a headline of that product's own notes
        c = {**c, "app": video_product(c)}
    if c.get("app") and not _model_in(c["title"]):  # a headline in an app's release notes: a feature of that app
        c = {**c, "title": unmark(c["title"]).strip(" :"), "text": unmark(c["text"])}
        head = c["title"]
        ev = {"id": f"{c['vendor'][0]}-{slug(head)[:40]}-{c['date'][5:].replace('-', '')}", "date": c["date"], "vendor": c["vendor"],
              "type": "feature", "change": "end" if RETIRE_RE.search(head) else "add", "app": c["app"], "model": clean(head, 80),
              "title": clean(head, 120), "summary": clean(c["text"], 240), "status": "auto", "src": None, "url": safe_url(c.get("url"))}
        full = clean(c["text"], 2000)
        ev["orig"] = {"title": head, "summary": full if len(full) <= 420 else full[:420].rsplit(" ", 1)[0].rstrip(" ,.;:") + "…"}
        ev["summary"] = clean(plain_ko(ev, c["text"], NAME_RE), 300)
        ev["title"] = clean(title_ko(ev, c["text"]), 120)
        ev["plainAuto"] = True
        return ev
    if not _model_in(c["title"]) and product_news(c):  # a product feature, not a model
        c = {**c, "title": unmark(c["title"]).strip(" :"), "text": unmark(c["text"])}
        name = feature_name(c["title"])
        ev = {"id": f"{c['vendor'][0]}-{slug(name)}-{c['date'][5:].replace('-', '')}", "date": c["date"], "vendor": c["vendor"],
              "type": "feature", "change": "add", "model": clean(name, 80), "title": clean(c["title"], 120), "summary": clean(c["text"], 240),
              "status": "auto", "src": None, "url": safe_url(c.get("url"))}
        full = clean(c["text"], 2000)
        ev["orig"] = {"title": ev["title"], "summary": full if len(full) <= 420 else full[:420].rsplit(" ", 1)[0].rstrip(" ,.;:") + "…"}
        ev["summary"] = clean(plain_ko(ev, c["title"] + ". " + c["text"], NAME_RE), 300)
        ev["title"] = clean(title_ko(ev, c["text"]), 120)
        ev["plainAuto"] = True
        return ev
    in_title = [m.group(0) for m in NAME_RE.finditer(unmark(c["title"]))]
    found = [m.group(0) for m in NAME_RE.finditer(c["title"] + " " + c["text"])]
    # the model the headline names comes first: "Gemini Helium GA ... Succeeding gemini-4-hydrogen" is about Helium
    model = next((m for m in in_title if _is_model(m)), None) or next((m for m in found if _is_model(m)), found[0] if found else c["title"])
    c = {**c, "title": unmark(c["title"]).strip(" :"), "text": unmark(c["text"])}
    head = c["title"] + " " + c["text"][:300]
    typ = ("retire" if RETIRE_RE.search(head) else "update" if (PRICE_RE.search(c["title"]) and not LAUNCH_RE.search(c["title"])) or (PRICE_RE.search(head) and not LAUNCH_RE.search(head))
           else "launch" if LAUNCH_RE.search(head) else "retire" if RETIRE_RE.search(c["text"]) else "other")
    extra = {}
    if typ in ("launch", "retire") and (FEATURE_RE.search(model) or (typ == "launch" and MEDIA_RE.search(head))):
        extra = {"change": "end" if typ == "retire" else "add"}
        typ = "feature"
    ev = {
        "id": f"{c['vendor'][0]}-{slug(model)}-{c['date'][5:].replace('-', '')}",
        "date": c["date"], "vendor": c["vendor"], "type": typ, **extra, "model": clean(model, 80),
        "title": clean(c["title"], 120),
        "summary": clean(c["text"], 240),
        "status": "auto", "src": None, "url": safe_url(c.get("url")),
    }
    # the page reads in Korean: a headline and summary written from the official text (no AI service);
    # the English original stays with the record as the official wording
    full = clean(c["text"], 2000)
    cut = full if len(full) <= 420 else full[:420].rsplit(" ", 1)[0].rstrip(" ,.;:") + "…"
    ev["orig"] = {"title": ev["title"], "summary": cut}
    ev["summary"] = clean(plain_ko(ev, c["text"], NAME_RE), 300)
    ev["title"] = clean(title_ko(ev, c["text"]), 120)
    ev["plainAuto"] = True
    if typ == "launch":  # price and context as data, for the comparison page
        f = facts(c["title"] + " " + c["text"])
        if f:
            ev["facts"] = f
    return ev


def expand(model: str) -> list[str]:
    """One record can name several models: 'GPT-6.2 Astra / Sol' -> GPT-6.2 Astra, GPT-6.2 Sol."""
    parts = [p.strip() for p in re.split(r"\s*/\s*", re.sub(r"\s*\(([^)]+)\)", r" \1", model)) if p.strip()]
    if not parts:
        return [model]
    first, out = parts[0], [parts[0]]
    for p in parts[1:]:
        if re.match(r"(claude|gpt|gemini|genie)\b", p, re.I):
            out.append(p)
        elif re.search(r"\d", p):
            out.append(first.split(" ")[0] + " " + p)
        elif " " not in first and "-" in first:
            out.append(first[:first.rfind("-") + 1] + p)
        else:
            out.append(" ".join(first.split(" ")[:-1] + [p]))
    return out


def launched_here(data, ev) -> bool:
    """A retirement is news only for a model this site has a launch record for; older models stay off the page."""
    kinds = ("feature",) if ev["type"] == "feature" else ("launch",)
    parts = _parts
    names = [parts(n) for e in data["events"] if e["vendor"] == ev["vendor"] and e["type"] in kinds for n in expand(e["model"])]
    return any(len(a) >= 2 and any(a <= b or b <= a for b in names if b) for a in (parts(n) for n in expand(ev["model"])))


DATE_SUFFIX_RE = re.compile(r"[-_ ]?(?:20\d\d-?\d\d-?\d\d|\d{4}$)")  # gpt-6-2025-08-07, claude-opus-4-5-20251101, gpt-4-0613


def _parts(n: str) -> frozenset:  # name parts, with API ids read as names: claude-opus-5-5 -> {opus, 5.5}
    n = re.sub(r"(\d)-(\d)", r"\1.\2", DATE_SUFFIX_RE.sub("", n.lower())).replace("claude", "")
    return frozenset(re.findall(r"[a-z]+|\d+(?:\.\d+)?", n))


def _tier(n: str):
    """A model's name without its version, and the version: 'GPT-6.3 Astra' -> ({gpt, astra}, (6, 3))."""
    p = _parts(n)
    nums = [tuple(int(y) for y in x.split(".")) for x in p if re.fullmatch(r"\d+(?:\.\d+)?", x)]
    return frozenset(x for x in p if not re.fullmatch(r"[\d.]+", x)), (max(nums) if nums else None)


def superseded(data, ev, *, ignore_same_day=False) -> bool:
    """A 'launch' of a version older than one already on the site (Opus 4.8 while Opus 5.5 is here) is old news."""
    split = _tier
    have = [split(n) for e in data["events"] if e["vendor"] == ev["vendor"] and e["type"] == "launch"
            and not (ignore_same_day and e["date"] == ev["date"]) for n in expand(e["model"])]
    for n in expand(ev["model"]):
        words, v = split(n)
        bare = words <= {"gpt", "gemini"}  # "Claude 4", "GPT-5": a whole generation, old once any newer model is here
        if v is None or not any((bare or w == words) and hv is not None and hv > v for w, hv in have):
            return False
    return True


KEEP_DAYS = 30    # how long a record stays once it is no longer about the current lineup
GRACE_DAYS = 30   # a retirement stays this long after the date it takes effect
FRESH_DAYS = 3    # feature news dated earlier than this when first seen (a changelog entry posted late, a backfill) is
                  # recorded on the site without an alert; model launches and retirements always alert


def prune(data, today: str) -> list[str]:
    """Let old records go: anything older than KEEP_DAYS, except the launch of a model still in the lineup (nothing newer
    in its family, no successor launched) and a retirement whose date is still ahead or only just passed. Returns the ids removed."""
    t = dt.date.fromisoformat(today)
    old = (t - dt.timedelta(days=KEEP_DAYS)).isoformat()
    grace = (t - dt.timedelta(days=GRACE_DAYS)).isoformat()
    due = {}
    for u in data.get("upcoming", []):
        if u.get("src"):
            due[u["src"]] = max(due.get(u["src"], ""), u["date"])
    for e in data["events"]:  # the deadline stays with the record once the upcoming item has passed and left the list
        d = max(due.get(e["id"], ""), due.get(e.get("src") or "", "") if e["type"] == "retire" or e.get("change") == "end" else "")
        if d > e.get("due", ""):
            e["due"] = d

    def keep(e):
        if e["date"] >= old:
            return True
        if e["type"] == "launch":  # a lineup model stays, even once a successor is out (Hydrogen after Helium), until it retires
            return not superseded(data, e)
        if e["type"] == "retire" or e.get("change") == "end":
            return e.get("due", "") >= grace
        return False
    gone = [e["id"] for e in data["events"] if not keep(e)]
    if gone:
        g = set(gone)
        # A notice expires, but a launch can stay indefinitely. A shared launch may lose just one model.
        retired = {(e["vendor"], _parts(n)) for e in data["events"] if e["id"] in g and e["type"] == "retire"
                   for n in expand(e["model"])}
        for e in data["events"]:
            if e["type"] == "launch":
                names = [n for n in expand(e["model"]) if (e["vendor"], _parts(n)) in retired]
                if names:
                    e["retiredModels"] = sorted(set(e.get("retiredModels", [])) | set(names))
        data["events"] = [e for e in data["events"] if e["id"] not in g]
        for k in g:  # a source entry made for that record alone goes with it
            data["sources"].pop(k, None)
    return gone


VENDOR_NAME = {"openai": "OpenAI", "google": "Google", "anthropic": "Anthropic"}
NEWS_IDS = FEED_IDS
ARTICLE_RE = re.compile(r"^https://(?:openai\.com/(?:index|research)/|www\.anthropic\.com/(?:news|research)/|(?:deepmind\.google|blog\.google)/)")


def announcement_url(vendor: str, name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return {"anthropic": f"https://www.anthropic.com/news/{s}", "openai": f"https://openai.com/index/introducing-{s}"}.get(vendor, "")


# a launch text calling the model its maker's flagship: "our new flagship model"
FLAGSHIP_RE = re.compile(r"\b(?:our|a|the)\s+(?:(?:new|newest|latest|next)\s+)?flagship\b", re.I)


def crown(data) -> list[str]:
    """Keep the flagship cards current. A newer version in a card's own line (GPT-6.3 Astra after GPT-6.2 Astra) takes the
    card over; a new line gets one when the official text calls it the flagship. Cards made here are refreshed on every
    run, since prices and tables can arrive later. Returns the models that became a flagship."""
    cards, new = data.setdefault("flagships", []), []
    launches = [(e, n) for e in sorted(data["events"], key=lambda x: x["date"]) if e["type"] == "launch" for n in expand(e["model"])]
    for ev, name in launches:
        if any(f["vendor"] == ev["vendor"] and _parts(f["model"]) == _parts(name) for f in cards):
            continue
        words, v = _tier(name)
        line = [f for f in cards if f["vendor"] == ev["vendor"] and _tier(f["model"])[0] == words]
        older = next((f for f in line if v and _tier(f["model"])[1] and _tier(f["model"])[1] < v), None)
        if older:
            top = any(e.get("flagship") and _parts(expand(e["model"])[0]) == _parts(older["model"]) for e, _ in launches)
            prev = older["model"]
        elif not line and ev.get("status") == "auto" and FLAGSHIP_RE.search(" ".join((ev.get("orig") or {}).values())):
            top = True
            prev = next((f["model"] for f in sorted(cards, key=lambda f: f["date"], reverse=True) if f["vendor"] == ev["vendor"]), "")
        else:
            continue
        card = {"vendor": ev["vendor"], "model": name, "date": ev["date"], "prev": re.sub(r"^Claude ", "", prev), "auto": True, "notes": []}
        if older:
            cards[cards.index(older)] = card
        else:
            cards.append(card)
        if top:
            ev["flagship"] = True
        new.append(name)
    for f in cards:
        ev = next((e for e, n in launches if f.get("auto") and e["vendor"] == f["vendor"] and _parts(n) == _parts(f["model"])), None)
        if not ev:
            continue
        x = ev.get("facts") or {}
        f.update({"in": x.get("in"), "out": x.get("out"), "ctx": x.get("ctx") or "미기재", "src": f"{ev['id']}-tables" if f"{ev['id']}-tables" in data["sources"] else ev.get("src")})
        pairs = {}
        for t in data["benchTables"]:
            names = [_parts(m[0]) for m in t["models"]]
            want = _parts(f["prev"])
            if _parts(f["model"]) in names and want in names:
                a, b = names.index(want), names.index(_parts(f["model"]))
                for label, unit, vals in t["rows"]:
                    if unit == "%" and vals[a] is not None and vals[b] is not None:
                        pairs.setdefault(label, [label, "", vals[a], vals[b]])
        if pairs:
            f["pairs"] = list(pairs.values())
        rows = data.get("prices", [])
        if f["in"] is not None and f["out"] is not None and not any(_parts(r[0]) == _parts(f["model"]) for r in rows):
            at = next((i for i, r in enumerate(rows) if r[1] == f["vendor"] and _parts(r[0]) == _parts(f["prev"])), len(rows))
            rows.insert(at, [f["model"], f["vendor"], f["in"], f["out"]])
    # the price of an older version goes once its launch record has gone
    data["prices"] = [r for r in data.get("prices", []) if any(e["vendor"] == r[1] and _parts(n) == _parts(r[0]) for e, n in launches)
                      or not any(f["vendor"] == r[1] and _tier(f["model"])[0] == _tier(r[0])[0] and _tier(f["model"])[1] != _tier(r[0])[1] for f in cards)]
    return new


def announcement_tables(data, cands, today: str) -> list[str]:
    """For a model launched in the last two weeks with no benchmark table here, find its announcement page (the launch's
    own link, or a post in the companies' news feeds naming it) and read the benchmark tables printed there. Each page
    is read once (the record remembers it). Returns the labels of the tables added."""
    added = []
    since = (dt.date.fromisoformat(today) - dt.timedelta(days=14)).isoformat()
    for ev in data["events"]:
        if ev["type"] != "launch" or ev["date"] < since or ev.get("benchFrom"):
            continue
        name = expand(ev["model"])[0]
        if any(any(m[0].lower() == name.lower() for m in t["models"]) for t in data["benchTables"]):
            continue
        own = (data["sources"].get(ev.get("src") or "") or {}).get("url") or ""
        urls = [own] if ARTICLE_RE.match(own) else []
        key = re.sub(r"^claude ", "", name.lower().replace("‑", "-"))  # "Introducing Opus 5.6 and Sonnet 5.6"
        urls += [c["url"] for c in cands if c["source"] in NEWS_IDS and c.get("url") and c["vendor"] == ev["vendor"]
                 and key in c["title"].lower().replace("‑", "-") and abs((dt.date.fromisoformat(c["date"]) - dt.date.fromisoformat(ev["date"])).days) <= 7]
        urls = [u for u in dict.fromkeys(urls) if safe_url(u)]
        try:
            if not urls:  # not in the feeds: the address the companies give such a page, when there is one
                guess = announcement_url(ev["vendor"], name)
                if not guess or key not in (page := get(guess).text).lower().replace("‑", "-"):
                    continue
                urls = [guess]
        except Exception:  # noqa: BLE001  (no such page yet: looked for again on the next run)
            continue
        url = urls[0]
        ev["benchFrom"] = url
        try:
            page = get(url).text
            for k, v in facts(re.sub(r"\s+", " ", html_text(page))).items():
                if k != "bench":
                    ev.setdefault("facts", {}).setdefault(k, v)
            found = tables.parse(page, name)
            # a page can launch several models: their tables come along, each once
            launched = [n for e in data["events"] if e["type"] == "launch" and e["vendor"] == ev["vendor"] and e["date"] == ev["date"] for n in expand(e["model"])]
            for other in launched:
                found += [t for t in tables.parse(page, other) if t not in found]
        except Exception as e:  # noqa: BLE001
            print(f"[warn] tables {url}: {e}", file=sys.stderr)
            continue
        if not found:  # no table on the page: the scores its text states, as the launch's own facts
            b = bench(re.sub(r"\s+", " ", html_text(page)))
            if b:
                ev.setdefault("facts", {}).setdefault("bench", {}).update(b)
                added.append(f"{name} (본문 점수 {len(b)}개)")
            continue
        sk = f"{ev['id']}-tables"
        data["sources"][sk] = {"title": f"{name} 발표", "url": url}
        for i, t in enumerate(found):
            own = [n for n in launched if any(m[0].lower() == n.lower() for m in t["models"])] or [name]
            label = f"{VENDOR_NAME.get(ev['vendor'], ev['vendor'])} 발표 · {'·'.join(re.sub(r'^(Claude|Gemini) (?=\D)', '', n) for n in own)}"
            if any(x["label"] == label for x in data["benchTables"]):
                label += f" ({i + 1})"
            data["benchTables"].append({"label": label, "vendor": ev["vendor"], "src": sk, "auto": True, **t,
                                        "note": "발표 페이지의 표를 추적기가 자동으로 옮겼어요. effort 같은 측정 조건은 원문을 확인하세요."})
            added.append(label)
    return added


def retirement_dates(c):
    if c.get("due"):  # a lifecycle table provides an explicit shutdown date, including today
        return [c["due"]]
    # "Moved from A to B" replaces A, even when B is earlier.
    text = c["text"]
    matches = list(ANY_DATE_RE.finditer(text))
    for old, new in zip(matches, matches[1:]):
        if re.search(r"\bfrom\s*$", text[:old.start()], re.I) and text[old.end():new.start()].strip().lower() == "to":
            if any_iso(new):
                return [any_iso(new)]
    dates = {any_iso(m) for m in matches}
    return sorted(d for d in dates if d > c["date"])[:2]


def merge(data, cands):
    added = []
    window = {"launch": 4, "update": 4, "feature": 14, "retire": 45}

    def kind(e):
        return "retire" if e.get("change") == "end" else e["type"]

    def matches(ev, kinds):
        # Compare whole names, including the version and variant. Handle aliases and shared launches.
        want = {_parts(n) for n in expand(ev["model"])}
        for e in data["events"]:
            if e["vendor"] != ev["vendor"] or kind(e) not in kinds:
                continue
            if ev["type"] == "feature":
                if e["type"] == "feature" and norm(e["model"]) == norm(ev["model"]):
                    yield e
            elif any(_parts(n) in want for n in expand(e["model"])):
                yield e

    ids = {e["id"] for e in data["events"]}
    for c in sorted(cands, key=lambda x: x["date"]):
        ev = to_event(c)
        if ev["type"] == "other":
            log_skip(c, "no tracked event type")
            continue
        if c.get("lifecycle"):
            if ev["type"] == "feature":
                log_skip(c, "feature excluded from model lifecycle")
                continue
            if ev["type"] == "launch" and any(matches(ev, ("launch", "feature", "retire"))):
                log_skip(c, "model already recorded")
                continue
        if ev["type"] == "launch":
            rep_ = successor_of(data, ev, unmark(c["title"] + " " + c["text"]))
            if rep_:
                ev["replaces"] = rep_
        dates = []
        if kind(ev) == "retire":
            if not launched_here(data, ev):
                log_skip(c, "no matching launch or feature record")
                continue
            # Use the catalog spelling so a notice about an API id attaches to the right card.
            if ev["type"] == "retire":
                ev["model"] = next((n for e in matches(ev, ("launch",)) for n in expand(e["model"])
                                    if _parts(n) == _parts(ev["model"])), ev["model"])
            dates = retirement_dates(c)
            if dates:
                ev["due"] = dates[-1]

        previous = max(matches(ev, (kind(ev),)), key=lambda e: e["date"], default=None)
        if previous:
            days = (dt.date.fromisoformat(ev["date"]) - dt.date.fromisoformat(previous["date"])).days
            if kind(ev) == "retire":
                refs = {previous["id"], previous.get("src")} - {None, ""}
                scheduled = sorted(u["date"] for u in data["upcoming"] if u.get("src") in refs)
                old_due = scheduled[-1] if scheduled else previous.get("due")
                if days < 0 or (dates and dates[-1] == old_due):
                    log_skip(c, "older retirement notice" if days < 0 else f"unchanged deadline {old_due}")
                    continue
                if not dates and (old_due or days <= window["retire"]):
                    log_skip(c, "retirement reminder without a new deadline")
                    continue
                if dates:
                    # Keep bookmarks and pending alerts attached to this notice. Replace stale text and dates together.
                    ev["id"] = previous["id"]
                    if old_due:
                        ev["title"] = f"{ev['model']} 종료 일정 변경 · {old_due} → {ev['due']}"
                        ev["summary"] = f"{ev['model']}의 새 종료일은 {ev['due']}입니다."
                    data["upcoming"] = [u for u in data["upcoming"] if u.get("src") not in refs]
                    data["events"].remove(previous)
                    data["sources"].pop(previous["id"], None)
                    ids.remove(previous["id"])
                    if previous in added:
                        print(f"[skip] {previous['id']} {previous['date']} | replaced by revised deadline from {c['source']}")
                        added.remove(previous)
            elif abs(days) <= window[kind(ev)]:
                log_skip(c, f"duplicate {kind(ev)} within {window[kind(ev)]} days")
                if ev["type"] == "launch":
                    for k in ("replaces", "facts"):
                        if ev.get(k) and not previous.get(k):
                            previous[k] = ev[k]
                continue
        if ev["type"] == "launch" and superseded(data, ev, ignore_same_day=True):
            log_skip(c, "newer version already launched")
            continue
        if ev["type"] == "launch" and previous:
            # a model launched here before is not launched again: this is a change to it
            ev["type"] = "update"
            ev["summary"] = clean(plain_ko({**ev, "title": ev["orig"]["title"]}, ev["orig"]["summary"], NAME_RE), 300)
            ev["title"] = clean(title_ko({**ev, "title": ev["orig"]["title"]}, ev["orig"]["summary"]), 120)
        while ev["id"] in ids:
            ev["id"] += "x"
        if ev["url"]:
            data["sources"][ev["id"]] = {"title": clean(c["title"], 120), "url": ev["url"]}
            ev["src"] = ev["id"]
        ev.pop("url")
        data["events"].append(ev)
        ids.add(ev["id"])
        added.append(ev)
        for d in dates:
            data["upcoming"].append({"date": d, "vendor": ev["vendor"], "title": f"{ev['model']} 변경 적용",
                                     "detail": ev["summary"][:80], "src": ev["id"]})
    return added


# ---------------------------------------------------------------- outputs
def write_feed(data, site_url):
    items = sorted(data["events"], key=lambda e: e["date"], reverse=True)[:40]
    parts = [f"<item><title>{html.escape(e['title'])}</title><link>{html.escape(site_url + '#' + e['vendor'])}</link>"
             f"<guid isPermaLink=\"false\">{e['id']}</guid><pubDate>{format_datetime(dt.datetime.fromisoformat(e['date'] + 'T09:00:00+09:00'))}</pubDate>"
             f"<description>{html.escape(e['summary'])}</description></item>" for e in items]
    (SITE / "feed.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>프런티어 모델 레이더</title>'
        f"<link>{html.escape(site_url)}</link><description>Gemini·ChatGPT·Claude 새 모델, 기능, 퇴역 소식</description>{''.join(parts)}</channel></rss>",
        encoding="utf-8")


def translate_new(data, limit: int = 40) -> int:
    """Korean for records that keep an English original: the headline (when no rule said it already) and the body.
    A record the service could not translate is tried again on a later run. Returns how many were translated."""
    done = 0
    for e in sorted(data["events"], key=lambda x: x["date"], reverse=True):
        if done >= limit:
            break
        o = e.get("orig")
        if not o or e.get("ko"):
            continue
        time.sleep(1.0)  # gently: one request at a time
        keep = (() if e.get("app") else (e.get("model", ""),)) + (("dot", "dots") if e.get("vendor") == "openai" else ())
        if e.get("app") and head_ko(e["model"]):  # the names the headline rule kept in English stay English in the body
            keep += tuple(re.findall(r"[A-Za-z][\w.+-]*(?: (?:and |for |in |on |of )?[A-Z][\w.+-]*)*", e["title"].split(" · ", 1)[-1]))
        text = o.get("summary") or o.get("title") or ""
        head = (o.get("title") or "").rstrip(".")
        if head and len(o["title"]) < 115 and text.startswith(head) and len(text) > len(head) + 20:  # the body repeats the headline first: skip it
            text = text[len(head):].lstrip(" .:—-")
        text = re.sub(r"(?<=[.…!?])\s[^.…!?]*\+\d+ Products?\b.*$", "", text)  # a changelog tag line
        body = translate.ko(text, keep)
        if not body:
            continue
        k = {"body": body}
        if e.get("app") and not head_ko(e["model"]):  # a headline the rules could not say: its translation
            time.sleep(1.0)
            t = translate.ko(o["title"], keep)
            if t:
                k["title"] = t.rstrip(".")
                e["title"] = clean(f"{e['app']} {'기능 종료' if e.get('change') == 'end' else '업데이트'} · {k['title']}", 120)
                if e["model"] in e.get("summary", ""):
                    e["summary"] = clean(e["summary"].replace(f"“{e['model']}”", f"“{k['title']}”"), 300)
        e["ko"] = k
        done += 1
    return done


def compose(added):
    """The alert: a Korean headline, then each item's Korean title and summary (the same text the site shows).
    Model launches and retirements first; features and changes after them, at most five, the rest counted."""
    models = [e for e in added if e["type"] in ("launch", "retire")]
    feats = [e for e in added if e["type"] not in ("launch", "retire")]
    who = lambda e: VENDOR_NAME.get(e["vendor"], e["vendor"])
    short = lambda t, n: t if len(t) <= n else t[:n].rsplit(" ", 1)[0] + "…"
    # an app headline is already quoted in its summary: the line says only whose update it is
    # the Korean title, then the summary unless it only repeats the headline
    item = lambda e: f"• {e['date'][5:].replace('-', '.')} · {e['title']}" + (  # one company per message: no name per line
        "" if e.get("app") and (e["model"] in e.get("summary", "") or (e.get("ko") or {}).get("title", "\0") in e.get("summary", ""))
        else f"\n  {short(e.get('summary', ''), 160)}")
    lines = [item(e) for e in models[:10]] + [item(e) for e in feats[:5]]
    if len(feats) > 5:
        lines.append(f"• 기능·변경 {len(feats) - 5}건 더 있어요. 사이트에서 확인하세요.")
    if models:
        head = ", ".join(e["model"] for e in models[:3]) + (f" 외 {len(models) - 3}건" if len(models) > 3 else "")
        title = f"새 AI 모델 소식: {head}" + (f" (+기능·변경 {len(feats)}건)" if feats else "")
    else:
        title = f"{who(feats[0])} 기능·변경 소식 {len(feats)}건" if len(feats) > 1 else f"{who(feats[0])} 기능·변경: {feats[0].get('app') or feats[0]['model']}"
    return title, "\n".join(lines), not models


def scrub(text) -> str:
    """An error message without the secrets it may carry in a URL (the ntfy topic, the bot token, the webhook)."""
    text = str(text)
    for k in ("NTFY_TOPIC", "TELEGRAM_BOT_TOKEN", "WEBHOOK_URL", "TELEGRAM_CHAT_ID"):
        v = os.environ.get(k)
        if v and len(v) >= 4:
            text = text.replace(v, "***")
    return text


def notify_text(title, body, site_url):
    """A plain low-priority message on ntfy (source health); other channels are left out of these."""
    if not os.environ.get("NTFY_TOPIC"):
        return False
    server = os.environ.get("NTFY_SERVER", "https://ntfy.sh").rstrip("/")
    try:
        return requests.post(f"{server}/{os.environ['NTFY_TOPIC']}", data=body.encode(),
                             headers={"Title": title.encode(), "Click": site_url, "Tags": "warning", "Priority": "low"}, timeout=20).ok
    except Exception as e:  # noqa: BLE001
        print(f"[warn] ntfy: {scrub(e)}", file=sys.stderr)
        return False


def alert_worthy(added, today=None):
    """What is worth an alert now: every launch and retirement, and feature news from the last FRESH_DAYS days."""
    cut = ((today or dt.datetime.now(KST).date()) - dt.timedelta(days=FRESH_DAYS)).isoformat()
    return [e for e in added if e["type"] in ("launch", "retire") or e["date"] >= cut]


def notify(added, site_url, test=False):
    """Send alerts; return the names of channels that accepted the message."""
    sent = []
    if not added:
        return sent
    title, body, quiet = compose(added)
    if test:
        title = "[테스트] " + title
    if os.environ.get("NTFY_TOPIC"):
        server = os.environ.get("NTFY_SERVER", "https://ntfy.sh").rstrip("/")
        try:
            r = requests.post(f"{server}/{os.environ['NTFY_TOPIC']}", data=body.encode(),
                              headers={"Title": title.encode(), "Click": site_url, "Tags": "sparkles" if quiet else "rocket", "Priority": "low" if quiet else "default"}, timeout=20)
            if r.ok:
                sent.append("ntfy")
        except Exception as e:  # noqa: BLE001
            print(f"[warn] ntfy: {scrub(e)}", file=sys.stderr)
    if os.environ.get("TELEGRAM_BOT_TOKEN") and os.environ.get("TELEGRAM_CHAT_ID"):
        try:
            r = requests.post(f"https://api.telegram.org/bot{os.environ['TELEGRAM_BOT_TOKEN']}/sendMessage",
                              json={"chat_id": os.environ["TELEGRAM_CHAT_ID"], "text": f"{title}\n{body}\n{site_url}"}, timeout=20)
            if r.ok:
                sent.append("telegram")
        except Exception as e:  # noqa: BLE001
            print(f"[warn] telegram: {scrub(e)}", file=sys.stderr)
    if os.environ.get("WEBHOOK_URL"):
        u = os.environ["WEBHOOK_URL"]
        payload = {"content": f"**{title}**\n{body}\n{site_url}"} if "discord" in u else {"text": f"*{title}*\n{body}\n{site_url}"}
        try:
            if requests.post(u, json=payload, timeout=20).ok:
                sent.append("webhook")
        except Exception as e:  # noqa: BLE001
            print(f"[warn] webhook: {scrub(e)}", file=sys.stderr)
    return sent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bootstrap", action="store_true", help="remember current items without adding events")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--test-alert", action="store_true", help="send the newest record as a test alert, change nothing")
    args = ap.parse_args()
    site_url = os.environ.get("SITE_URL", "")

    data = json.loads((SITE / "data.json").read_text(encoding="utf-8"))
    if args.test_alert:  # what an alert looks like, with the newest record; nothing is written
        # each company's newest two records, one message per company, as a real run sends them
        for v in ("openai", "google", "anthropic"):
            newest = sorted((e for e in data["events"] if e["vendor"] == v), key=lambda e: e["date"])[-2:]
            if newest:
                print(f"test alert ({v}) via:", notify(newest, site_url, test=True) or "no channel set")
        return
    state = json.loads(STATE.read_text()) if STATE.exists() else {"seen": []}
    seen = set(state["seen"])
    known_sources = set(state.get("sources") or [])
    health = state.get("health") or {}
    bootstrap = args.bootstrap or not STATE.exists()

    cands, errors, watch = [], [], []
    for src in SOURCES:
        row = {k: src[k] for k in ("id", "vendor", "name", "kind", "url")}
        for attempt in (1, 2, 3):  # official sites sometimes time out once; retry before calling it an error
            try:
                got = COLLECT[src["kind"]](src)
                cands += got
                row.update(ok=True, items=len(got))
                row.pop("error", None)
                break
            except Exception as e:  # noqa: BLE001
                row.update(ok=False, items=0, error=clean(str(e), 160))
                if attempt == 3:
                    errors.append(f"{src['id']}: {row['error']}")
                else:
                    time.sleep(5 * attempt)
        watch.append(row)
    # a source added to SOURCES since the last run: what it lists now is its past, remembered without news
    if "sources" not in state:  # state written before sources were remembered: these were already being read
        known_sources = set(LEGACY_SOURCES)
    quiet = {r["id"] for r in watch if r.get("ok") and r["id"] not in known_sources}
    if quiet:
        print(f"new source(s), remembered quietly: {', '.join(sorted(quiet))}")
        seen |= {c["key"] for c in cands if c["source"] in quiet}
    # A table can restore an earlier deadline. Its key is already in seen, but the row changed again.
    deadlines = state.get("deadlines", {})
    fresh = []
    for c in cands:
        changed = False
        if c.get("lifecycle") and c.get("row") and c.get("due"):
            old = deadlines.get(c["row"])
            changed = old is not None and old != c["due"] and c["source"] not in quiet
            deadlines[c["row"]] = c["due"]
        if c["key"] not in seen or changed:
            fresh.append(c)
    rel = []
    for c in fresh:
        if relevant(c):
            rel.append(c)
        else:
            log_skip(c, "not relevant to tracked products or actions")
    print(f"collected {len(cands)} items, {len(fresh)} unseen, {len(rel)} model-related; errors: {errors or 'none'}")

    added = []
    if not bootstrap:
        cutoff = (dt.datetime.now(KST).date() - dt.timedelta(days=14)).isoformat()
        for c in rel:  # a news feed can carry a wrong date (DeepMind's RSS put a Dec 18 post on Dec 8): the page says
            if c["source"] in FEED_IDS and c.get("url") and LAUNCH_RE.search(c["title"]) and _model_in(c["title"]):
                d = page_date(c["url"])
                if d and d != c["date"] and abs((dt.date.fromisoformat(d) - dt.date.fromisoformat(c["date"])).days) <= 40:
                    c["date"] = d
            if c["date"] < cutoff:
                log_skip(c, "outside 14-day window")
        added = merge(data, [c for c in rel if c["date"] >= cutoff])
    if not bootstrap and not args.dry_run:
        n = translate_new(data)
        if n:
            print(f"  ~ translated {n} record(s) into Korean")
    for e in added:
        print(f"  + {e['date']} [{e['vendor']}] {e['type']}: {e['title']}")
    if not bootstrap:
        for label in announcement_tables(data, cands, dt.datetime.now(KST).date().isoformat()):
            print(f"  + benchmark table: {label}")
        for name in crown(data):
            print(f"  * new flagship: {name}")

    today = dt.datetime.now(KST).date().isoformat()
    gone = prune(data, today)
    if gone:
        print(f"  - let go of {len(gone)} old record(s): {', '.join(gone)}")
    data["upcoming"] = sorted([u for u in data["upcoming"] if u["date"] >= today], key=lambda u: u["date"])
    data["updated"] = today
    data["checked"] = dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M KST")
    data["errors"] = errors
    data["watch"] = watch

    # a source that failed or came back empty three runs in a row (about nine hours) is reported once
    sick = []
    for r in watch:
        h = health.get(r["id"], {"bad": 0, "told": False})
        if r.get("ok") and r.get("items"):
            h = {"bad": 0, "told": False}
        else:
            h["bad"] += 1
            if h["bad"] >= 3 and not h["told"]:
                sick.append(f"• {r['name']}: {r.get('error') or '항목 0개 (페이지 구조가 바뀌었을 수 있어요)'}")
                h["told"] = True
        health[r["id"]] = h

    if args.dry_run:
        print("dry run: nothing written" + (f"; would report sources: {sick}" if sick else ""))
        return
    # alerts that no channel accepted last time go out with this run's
    pending = [e for e in data["events"] if e["id"] in set(state.get("pending") or []) and e["id"] not in {a["id"] for a in added}]
    # one message per company, so a run with news from all three is three short alerts, not one long mixed one;
    # a company's message that no channel accepted is retried on the next run on its own
    sent, unsent = [], []
    for v in ("openai", "google", "anthropic"):
        group = [e for e in pending + alert_worthy(added) if e["vendor"] == v]
        if group:
            ch = notify(group, site_url)
            sent += [c for c in ch if c not in sent]
            if not ch:
                unsent += group
    channels = any(os.environ.get(k) for k in ("NTFY_TOPIC", "TELEGRAM_BOT_TOKEN", "WEBHOOK_URL"))
    state["pending"] = [e["id"] for e in unsent] if channels else []
    if sick:
        notify_text("추적기 출처 확인 필요", "\n".join(sick) + "\n세 번 연속 실패하거나 비어 있었어요. 다음 성공 때까지 다시 알리지 않아요.", site_url)
    if added:
        data.setdefault("alerts", []).insert(0, {"at": data["checked"], "count": len(added), "channels": sent,
                                                 "items": [e["id"] for e in added][:20]})
        data["alerts"] = data["alerts"][:100]
    (SITE / "data.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    write_feed(data, site_url)
    STATE.write_text(json.dumps({"seen": sorted(seen | {c["key"] for c in cands}), "sources": sorted(known_sources | {r["id"] for r in watch if r.get("ok")}),
                                 "health": health, "deadlines": deadlines, "pending": state.get("pending") or []}, indent=0))
    if bootstrap:
        print(f"bootstrap: remembered {len(cands)} items; next runs report only new ones")


if __name__ == "__main__":
    main()
