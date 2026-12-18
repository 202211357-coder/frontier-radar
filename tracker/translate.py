"""English to Korean for the news text, through Google Translate's public web endpoint (no key).

Only the official, public text of a record is sent (its headline and the first part of its body), nothing about the
site's owner. The endpoint is not an official API and can stop answering: then a record simply keeps its English text and
is tried again on a later run, so tracking never depends on it.

Names stay as they are written: product, feature, model and plan names, code identifiers and camel-case brands are swapped
for placeholders before the text is sent and put back after, so "Claude Conjectures" never becomes "클로드 추측" and the
ChatGPT "dot" never becomes "점" in one item and "도트" in the next.
"""
from __future__ import annotations

import json
import re
import time

import requests

URL = "https://translate.googleapis.com/translate_a/single"
UA = {"User-Agent": "frontier-radar/1.0 (+https://github.com)"}

BRANDS = r"(?:Claude|ChatGPT|Gemini|Codex|GPT|Sora|Anthropic|OpenAI|Google|DeepMind|Microsoft|Apple|Slack|Notion|Figma)"
# names that are always kept as written
GLOSSARY = [
    "Apple Watch", "iPhone", "iPad", "Mac", "macOS", "iOS", "Android", "Windows", "Chrome", "Linux",
    "Free", "Plus", "Pro", "Max", "Team", "Enterprise", "Business", "Edu",
    "VS Code", "API", "SDK", "MCP", "CLI", "IDE", "Wi-Fi", "Opus", "Sonnet", "Haiku", "Fable", "Mythos",
]
TERM_RES = [
    # a brand followed by capitalised words or a version: "Claude Conjectures", "Gemini Live Duplex 1", "GPT-6.3 Astra"
    re.compile(rf"\b{BRANDS}(?:[- ](?:[A-Z]\w*|\d+)(?:\.\d+)*)*"),
    # the glossary, as whole words (case kept)
    re.compile(r"\b(?:" + "|".join(re.escape(g) for g in sorted(GLOSSARY, key=len, reverse=True)) + r")\b"),
    # code identifiers and versions: gemini-4-argon, tool_name, v1beta, `x`
    re.compile(r"`[^`]{1,60}`|\b[a-z]\w*(?:[-_.]\w+)*_\w+\b|\b(?=[\w.-]*\d)[a-z][\w.]*(?:-[\w.]*\w)+\b|\bv\d+\w*\b"),
    # camel-case or all-caps brands: WebRTC, QuickBooks, FPS
    re.compile(r"\b[A-Z][a-z]+[A-Z]\w*\b|\b[A-Z]{2,}\w*\b"),
]
TOKEN = re.compile(r"ZQ\s?(\d+)\s?ZQ")


def _protect(text: str, keep: tuple[str, ...]) -> tuple[str, list[str]]:
    """Swap every name for ZQ<n>ZQ (a token the translator leaves alone), the record's own names first."""
    spans: list[tuple[int, int]] = []
    pats = [re.compile(r"(?<![\w-])" + re.escape(k) + r"(?![\w-])", re.I) for k in sorted({k for k in keep if k}, key=len, reverse=True)]
    for rx in pats + TERM_RES:
        for m in rx.finditer(text):
            a, b = m.span()
            if b > a and not any(a < y and x < b for x, y in spans):
                spans.append((a, b))
    names: list[str] = []
    out, last = [], 0
    for a, b in sorted(spans):
        name = text[a:b]
        if name not in names:
            names.append(name)
        out.append(text[last:a] + f"ZQ{names.index(name)}ZQ")
        last = b
    out.append(text[last:])
    return "".join(out), names


# Korean particles after a kept name follow how the name is read: "Mac을", "Claude를", "dot이", "Live 1을"
PARTICLES = {"을": ("을", "를"), "를": ("을", "를"), "이": ("이", "가"), "가": ("이", "가"), "은": ("은", "는"),
             "는": ("은", "는"), "과": ("과", "와"), "와": ("과", "와"), "으로": ("으로", "로"), "로": ("으로", "로")}
PARTICLE_RE = r"(으로|로|을|를|은|는|이|가|과|와)(?![가-힣])"


def _final(name: str) -> str:
    """'b' when the name, read in Korean, ends in a final consonant, 'l' for ㄹ, '' otherwise (a rough reading)."""
    w = name.strip().rstrip(".)`'\"")
    if not w:
        return ""
    if w[-1].isdigit():
        return {"1": "l", "7": "l", "8": "l", "0": "b", "3": "b", "6": "b"}.get(w[-1], "")
    if re.search(r"[A-Z]{2,}$", w):  # an acronym is read letter by letter
        return {"L": "l", "R": "l", "M": "b", "N": "b"}.get(w[-1], "")
    lw = w.lower()
    if lw.endswith(("l", "le")) and not lw.endswith(("ble", "ple", "tle", "gle", "dle", "kle")):
        return "l"
    if lw.endswith(("m", "n", "ng")):
        return "b"
    if re.search(r"[aeiou](?:ck|[kptc])$", lw) or lw.endswith("ck"):
        return "b"
    return ""


def _josa(name: str, particle: str) -> str:
    has, no = PARTICLES[particle]
    end = _final(name)
    if particle in ("으로", "로"):
        return "로" if end in ("", "l") else "으로"
    return has if end else no


def _restore(text: str, names: list[str]) -> str | None:
    if any(int(n) >= len(names) for n in TOKEN.findall(text)):
        return None
    text = re.sub(r"ZQ\s?(\d+)\s?ZQ" + PARTICLE_RE, lambda m: names[int(m.group(1))] + _josa(names[int(m.group(1))], m.group(2)), text)
    return TOKEN.sub(lambda m: names[int(m.group(1))], text)


def _call(q: str, timeout: int) -> str | None:
    for wait in (0, 4, 10):  # the endpoint refuses bursts: back off and try again
        if wait:
            time.sleep(wait)
        try:
            r = requests.get(URL, params={"client": "gtx", "sl": "en", "tl": "ko", "dt": "t", "q": q}, headers=UA, timeout=timeout)
            if r.status_code != 200 or not r.text.startswith("["):
                continue
            data = json.loads(r.text)
            return "".join(seg[0] for seg in (data[0] or []) if seg and isinstance(seg[0], str)).strip()
        except Exception:  # noqa: BLE001
            continue
    return None


ENGLISH_RUN = re.compile(r"(?:\b[A-Za-z][a-z']*\b[ ,]+){4,}[A-Za-z]")


def _left_english(out: str, names: list[str]) -> bool:
    """True when a sentence came back untranslated (four plain English words in a row, names aside)."""
    for n in sorted(names, key=len, reverse=True):
        out = out.replace(n, "#")
    return bool(ENGLISH_RUN.search(out))


def _one(text: str, keep: tuple[str, ...], timeout: int, strict: bool = True) -> str | None:
    q, names = _protect(text, keep)
    out = _call(q, timeout)
    if not out:
        return None
    out = _restore(out, names)
    if strict and out and _left_english(out, names):
        return None
    return out


def ko(text: str, keep: tuple[str, ...] = (), timeout: int = 20) -> str | None:
    """The Korean text with every name kept as written, or None when the service did not answer usefully."""
    text = re.sub(r"\s+", " ", text or "").strip()[:1800]
    if not text:
        return None
    out = _one(text, keep, timeout)
    if out is None:  # a sentence was left in English: send the sentences one by one
        parts = [p for p in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9])", text) if p]
        if len(parts) > 1:
            done = []
            for part in parts:
                time.sleep(0.8)
                done.append(_one(part, keep, timeout, strict=False) or part)
            out = " ".join(done)
        else:
            out = _one(text, keep, timeout, strict=False)
    # a reply in Korean, of a sensible length, as plain text
    if not out or not re.search(r"[가-힣]", out) or len(out) > 4 * len(text) + 50:
        return None
    return re.sub(r"[\x00-\x1f\x7f<>]", " ", out).strip()
