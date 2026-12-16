"""Benchmark tables read from a model's official announcement page.

The companies publish results as HTML <table>s: a header row of model names, then one row per benchmark. A cell holds a
score and sometimes something beside it: a cost ("71.7%" / "$15.94"), a setting ("Xhigh effort"), a condition shared by
the row ("no tools", "Offline subset"), or the name of another model whose score it is ("76.3%" / "Mythos 5.2"). Only
printed numbers are taken and nothing is inferred: a score marked for another model goes to that model, a variant
("without safeguards") is dropped, a cell without a number stays empty, and a table that does not name the new model in
its header is ignored.
"""
from __future__ import annotations

import re
from html.parser import HTMLParser

SCORE_RE = re.compile(r"^\s*(\d{1,4}(?:\.\d+)?)\s*(%?)\s*(.*)$")
MODEL_RE = re.compile(r"^\(?\s*((?:Claude )?(?:Haiku|Sonnet|Opus|Fable|Mythos) \d[\d.]*|GPT-?[\d.]+(?: \w+)?|Gemini \d[\d.]*(?: \w+)?)\s*\)?$", re.I)
ROW_NOTES = {"no tools": "도구 없음", "with tools": "도구", "offline subset": "offline subset", "offline set": "offline set", "partial": "partial"}
FOOT_RE = re.compile(r"[¹²³⁴⁵⁶⁷⁸⁹⁰†‡*]+")
CLAUDE = re.compile(r"^(Haiku|Sonnet|Opus|Fable|Mythos)\b")


class _Tables(HTMLParser):
    """Every table as rows of cells. A cell is {tag, cls, parts: [(span class, text)]}; parts split at <br>, <span> and
    <small>; footnotes (<sup>) and cells or rows hidden from readers are left out."""

    SPLIT = ("br", "span", "small", "p", "div", "li")

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self._t, self._row, self._cell = [], None, None, None
        self._skip_row, self._depth, self._sup, self._cls = False, 0, 0, []

    def _cut(self, cls=""):
        if self._cell is not None:
            self._cell["parts"].append([cls, ""])

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table":
            self._depth += 1
            if self._depth == 1:
                self._t = []
        elif self._t is None:
            return
        elif tag == "tr":
            self._row, self._skip_row = [], a.get("aria-hidden") == "true"
        elif tag in ("td", "th") and self._row is not None:
            self._cell = {"tag": tag, "cls": a.get("class") or "", "parts": [["", ""]], "hidden": a.get("aria-hidden") == "true",
                          "rowspan": int(a.get("rowspan") or a.get("rowSpan") or 1)}
        elif tag == "sup":
            self._sup += 1
        elif tag in self.SPLIT:
            self._cut(a.get("class") or "")

    def handle_endtag(self, tag):
        if tag == "table":
            self._depth -= 1
            if self._depth == 0 and self._t is not None:
                self.tables.append(self._t)
                self._t = None
        elif tag == "sup":
            self._sup = max(0, self._sup - 1)
        elif tag in ("td", "th") and self._cell is not None:
            c = self._cell
            c["parts"] = [(k, re.sub(r"\s+", " ", t).strip()) for k, t in c["parts"] if t.strip()]
            if not c["hidden"] and "gap" not in c["cls"] and "corner" not in c["cls"]:
                self._row.append(c)
            self._cell = None
        elif tag in self.SPLIT:
            self._cut()
        elif tag == "tr" and self._row is not None:
            if not self._skip_row and self._row:
                self._t.append(self._row)
            self._row = None

    def handle_data(self, data):
        if self._cell is not None and not self._sup:
            self._cell["parts"][-1][1] += data


def _name(h: str) -> str:
    h = re.sub(r"\s*For reference\s*$", "", FOOT_RE.sub("", h)).strip(" ()")
    return "Claude " + h if CLAUDE.match(h) else h


def _vendor(name: str) -> str:
    n = name.lower()
    return "openai" if n.startswith("gpt") else "google" if n.startswith(("gemini", "gemma")) else "anthropic"


def _label(cell) -> str:
    parts = cell["parts"]
    named = [t for k, t in parts if "benchmark" in k.lower()]
    t = FOOT_RE.sub("", (named or [parts[0][1] if parts else ""])[0]).strip().replace("’", "'")
    # the same wording the site's other tables use, so that equal measurements meet
    return re.sub(r"\s*\(with tools\)", " (도구)", re.sub(r"\s*\(no tools\)", " (도구 없음)", t, flags=re.I), flags=re.I)


def _scores(cell):
    """[(value, unit, note, other model or '')] in reading order."""
    out = []
    for _, text in cell["parts"]:
        m = SCORE_RE.match(text.replace("‑", "-"))
        if m and not text.lstrip().startswith("$"):
            rest = m.group(3).strip()
            mm = MODEL_RE.match(rest) if rest else None
            out.append([float(m.group(1)), "%" if m.group(2) else None, "" if mm else rest.lower(), _name(mm.group(1)) if mm else ""])
        elif out and not text.lstrip().startswith("$"):  # the part after a score: a note, or whose score it is
            mm = MODEL_RE.match(text.strip())
            if mm:
                out[-1][3] = _name(mm.group(1))
            elif not out[-1][2]:
                out[-1][2] = text.strip().lower()
    return out


def parse(html: str, model: str) -> list[dict]:
    """Benchmark tables on a page that name `model` in their header, as {models, rows} in the site's format."""
    p = _Tables()
    p.feed(html)
    found = []
    for t in p.tables:
        if len(t) < 3:
            continue
        head = t[0]
        names = [_name(" ".join(x for _, x in c["parts"])) for c in head]
        if names and not MODEL_RE.match(names[0]):  # "Benchmark" or an empty corner over the row labels
            names = names[1:]
        names = [n for n in names if n]
        if not names or not any(model.lower() == n.lower() or model.lower().endswith(n.lower()) for n in names):
            continue
        cols, rows, label = list(names), [], ""
        for r in t[1:]:
            has_label = r[0]["tag"] == "th" and not SCORE_RE.match(" ".join(x for _, x in r[0]["parts"]))
            if has_label:
                label, cells = _label(r[0]), r[1:]
            else:
                cells = r  # the second line of a label that spans two rows
            if not label or len(cells) < len(names):
                continue
            vals, notes = {}, []  # notes: one per score kept
            for name, cell in zip(names, cells[:len(names)]):
                for v, unit, note, other in _scores(cell):
                    if "without safeguards" in note or "safeguards off" in note:
                        continue  # a variant of the model, not the model as offered
                    who = other or name
                    if who not in cols:
                        cols.append(who)
                    vals.setdefault(who, (v, unit))
                    notes.append(note)
            if not vals:
                continue
            # a note becomes part of the benchmark's name only when every score in the row carries it
            one = notes[0] if notes and all(n == notes[0] for n in notes) else ""
            one = re.sub(r"\s*effort$", "", one)
            suffix = ROW_NOTES.get(one) or (one if one in ("xhigh", "max", "high", "medium", "low") else "")
            unit = "%" if any(u == "%" for _, u in vals.values()) else ("Elo" if all(v >= 500 for v, _ in vals.values()) else "점")
            rows.append([label + (f" ({suffix})" if suffix else ""), unit, [vals[c][0] if c in vals else None for c in cols]])
        # rows written before a column was added are padded
        rows = [[a, u, v + [None] * (len(cols) - len(v))] for a, u, v in rows]
        if len(rows) >= 2:
            found.append({"models": [[n, _vendor(n)] for n in cols], "rows": rows})
    return found
