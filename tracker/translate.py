"""English to Korean for the news text, through Google Translate's public web endpoint (no key).

Only the official, public text of a record is sent (its headline and the first part of its body), nothing about the
site's owner. The endpoint is not an official API and can stop answering: then a record simply keeps its English text and
is tried again on a later run, so tracking never depends on it.
"""
from __future__ import annotations

import json
import re

import requests

URL = "https://translate.googleapis.com/translate_a/single"
UA = {"User-Agent": "frontier-radar/1.0 (+https://github.com)"}


def ko(text: str, timeout: int = 20) -> str | None:
    """The Korean text, or None when the service did not answer usefully."""
    text = re.sub(r"\s+", " ", text or "").strip()[:1800]
    if not text:
        return None
    try:
        r = requests.get(URL, params={"client": "gtx", "sl": "en", "tl": "ko", "dt": "t", "q": text}, headers=UA, timeout=timeout)
        r.raise_for_status()
        data = json.loads(r.text)
        out = "".join(seg[0] for seg in (data[0] or []) if seg and isinstance(seg[0], str)).strip()
    except Exception:  # noqa: BLE001
        return None
    # a reply in Korean, of a sensible length, as plain text
    if not out or not re.search(r"[가-힣]", out) or len(out) > 4 * len(text) + 50:
        return None
    return re.sub(r"[\x00-\x1f\x7f<>]", " ", out).strip()
