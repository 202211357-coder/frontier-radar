"""Plain-language Korean summaries for new items, written without any AI service.

The sentence is assembled from what the official text states: whether it is a launch, preview or retirement,
the model's tier (read from its codename), where it can be used, its price, context window, the date a change
takes effect and the model it recommends instead. Nothing is guessed: a fact the text does not state is left out.
"""
from __future__ import annotations

import re

VENDOR = {"google": ("Google", "이"), "openai": ("OpenAI", "가"), "anthropic": ("Anthropic", "이")}
MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"
DATE_RE = re.compile(rf"\b({MONTHS}) (\d{{1,2}}), (20\d\d)\b")

# tier from codename words (whole words only: "Gemini" must not count as "mini")
TIER = [
    (re.compile(r"\b(flash|mini|nano|lite|hydrogen|haiku|terra|luna)\b", re.I), "빠르고 저렴한"),
    (re.compile(r"\b(pro|ultra|opus|astra|fable|carbon|mythos|max)\b", re.I), "최상위"),
    (re.compile(r"\b(sol|sonnet|neon|argon)\b", re.I), "성능과 비용의 균형을 맞춘"),
]
KIND = [
    (re.compile(r"\b(tts|voice|audio|speech|live|transcribe)\b", re.I), "음성"),
    (re.compile(r"\b(video|omni|veo)\b", re.I), "영상 생성"),
    (re.compile(r"\b(image|imagen)\b", re.I), "이미지 생성"),
    (re.compile(r"\bembedding", re.I), "검색용 임베딩"),
    (re.compile(r"\b(genie|world model)\b", re.I), "월드"),
    (re.compile(r"\b(cyber|security)\b", re.I), "보안 특화"),
    (re.compile(r"\b(robotics?)\b", re.I), "로봇 제어"),
]
PLACES = [
    (re.compile(r"\bChatGPT\b"), "ChatGPT"), (re.compile(r"\bCodex\b"), "Codex"), (re.compile(r"Gemini app|Gemini 앱"), "Gemini 앱"),
    (re.compile(r"AI Studio"), "AI Studio"), (re.compile(r"Vertex"), "Vertex AI"), (re.compile(r"Antigravity"), "Antigravity"),
    (re.compile(r"Claude Code"), "Claude Code"), (re.compile(r"claude\.ai|Claude apps?"), "Claude 앱"),
    (re.compile(r"Bedrock|Amazon Web Services|AWS"), "AWS"), (re.compile(r"Microsoft Foundry|Azure"), "Microsoft Foundry"), (re.compile(r"\bAPI\b"), "API"),
]
PRICE_RES = [
    re.compile(r"\$(\d+(?:\.\d+)?)\s*(?:per|/)\s*(?:1M|million|MTok|M)\b[^$]{0,60}?input[^$]{0,80}?\$(\d+(?:\.\d+)?)\s*(?:per|/)?[^$.]{0,40}?output", re.I),
    re.compile(r"\$(\d+(?:\.\d+)?)\s*(?:USD )?per (?:1M|million|MTok)\s*(?:of )?input[^$]{0,30}\$(\d+(?:\.\d+)?)\s*(?:USD )?per (?:1M|million|MTok)\s*(?:of )?output", re.I),
    re.compile(r"\$(\d+(?:\.\d+)?) for input,(?: \$[\d.]+ for cached input,)? and \$(\d+(?:\.\d+)?) for output", re.I),
    re.compile(r"\$(\d+(?:\.\d+)?)\s*input[^$]{0,30}\$(\d+(?:\.\d+)?)\s*output", re.I),
    re.compile(r"\$(\d+(?:\.\d+)?)\s*/\s*\$(\d+(?:\.\d+)?)\s*(?:per|/)\s*(?:1M|million|MTok)", re.I),
]
CTX_RE = re.compile(r"\b(1M|1 million|one million|[\d,]{3,9}|\d+[Kk])[- ](?:token)[- ]context", re.I)
SUCCEED_RE = re.compile(r"(?:replaces|replacing|successor to|succeeds|upgrade (?:to|from|over)|migrat\w* from)\s+(?:the\s+)?([A-Za-z][\w.\-]*(?: [A-Za-z0-9][\w.\-]*){0,3})", re.I)
BEST_RE = re.compile(r"\bmost (?:capable|intelligent|powerful|advanced)\b|\bour (?:best|strongest)\b", re.I)
REPLACE_RE = re.compile(r"(?:migrat\w* to|recommend\w* (?:migrating to|moving to|using|switching to)|in favou?r of|replaced (?:by|with)|routes? to|switch(?:ing)? to)\s+(?:the\s+)?([A-Za-z][\w.\-]*(?: [A-Za-z0-9][\w.\-]*){0,3})")

# Korean particle after a word that ends in a digit or Latin letter (read aloud the Korean way)
_DIGIT_BATCHIM = {"0": True, "1": "l", "2": False, "3": True, "4": False, "5": False, "6": True, "7": "l", "8": "l", "9": False}


def _batchim(word: str):
    w = re.sub(r"[^0-9A-Za-z가-힣]", "", word)
    if not w:
        return False
    c = w[-1]
    if "가" <= c <= "힣":
        jong = (ord(c) - 0xAC00) % 28
        return "l" if jong == 8 else bool(jong)
    if c.isdigit():
        return _DIGIT_BATCHIM[c]
    return "l" if c.lower() == "l" else c.lower() in "mn"


def ro(word: str) -> str:  # 로 / 으로
    b = _batchim(word)
    return word + ("로" if b in (False, "l") else "으로")


def ieyo(word: str) -> str:  # 이에요 / 예요
    return word + ("이에요" if _batchim(word) else "예요")


def _kdate(m: re.Match) -> str:
    return f"{m.group(3)}년 {MONTHS.split('|').index(m.group(1)) + 1}월 {int(m.group(2))}일"


# well-known benchmarks with a percentage score written next to them in an announcement: "78.2% on SWE-bench Verified",
# "SWE-bench Verified: 78.2%", "Terminal-Bench 2.0 (64.1%)"
BENCH_NAMES = (r"SWE-bench(?: Verified| Pro| Multilingual)?|Terminal-Bench(?:[ -]\d[\d.]*)?|FrontierCode(?: v?\d[\d.]*)?|CursorBench(?: \d[\d.]*)?"
               r"|GPQA(?: Diamond)?|Humanity's Last Exam|HLE(?:-Diamond)?|OSWorld(?:[ -]\d[\d.]*)?(?: \(partial\))?|AutomationBench|BrowseComp"
               r"|τ2?-bench|Tau2?-bench|ARC-AGI(?:-\d)?|AIME \d{4}|MMLU(?:-Pro)?|LiveCodeBench(?: v\d)?|Aider Polyglot"
               r"|Agents['’] Last Exam(?: v\d[\d.]*)?|Vals [A-Z][A-Za-z]*(?: [A-Z][A-Za-z]*){0,2} Bench|DeepSWE(?: v\d[\d.]*)?|CursorBench(?: \d[\d.]*)?|Chartography")
BENCH_RES = [re.compile(rf"({BENCH_NAMES})\D{{0,25}}?(\d{{1,3}}(?:\.\d+)?)\s?%"), re.compile(rf"(\d{{1,3}}(?:\.\d+)?)\s?% on (?:the )?({BENCH_NAMES})")]


def bench(text: str) -> dict:
    out = {}
    text = text.replace("’", "'")
    for m in BENCH_RES[0].finditer(text):
        out.setdefault(m.group(1).strip(), float(m.group(2)))
    for m in BENCH_RES[1].finditer(text):
        out.setdefault(m.group(2).strip(), float(m.group(1)))
    return {k: v for k, v in out.items() if 0 < v <= 100}


def display_name(ev: dict) -> str:
    """A release note's own name ("Gemini Live Duplex 1") over its API id, when its headline gives both."""
    m = re.match(r"^(.+?) \(([\w.-]+)\)$", ((ev.get("orig") or {}).get("title") or ev.get("raw_title") or ""))
    return m.group(1) if m and m.group(2) == ev["model"] else ev["model"]


def facts(text: str) -> dict:
    """Price per 1M tokens (input, output) and context window, when the official text states them."""
    out = {}
    for r in PRICE_RES:
        m = r.search(text)
        if m:
            out["in"], out["out"] = float(m.group(1)), float(m.group(2))
            break
    c = CTX_RE.search(text)
    if c:
        n = c.group(1).replace(",", "").lower()
        out["ctx"] = "1M" if n in ("1m", "1 million", "one million", "1000000", "1048576") else n.upper() if n.endswith("k") else n
    b = bench(text)
    if b:
        out["bench"] = b
    return out


def plain_ko(ev: dict, text: str, name_re: re.Pattern | None = None) -> str:
    """One to three short Korean sentences about an event, from the official text only."""
    vendor, ga = VENDOR.get(ev["vendor"], (ev["vendor"], "가"))
    model, typ = display_name(ev), ev["type"]
    blob = f"{ev.get('title', '')} {text}"
    out = []
    if typ == "feature" and ev.get("app"):  # a headline from an app's release notes: in Korean when its shape is known
        k = head_ko(model)
        # a translated headline is the title already: the summary adds only what else the note states
        out.append(f"{vendor}{ga} {ev['app']} 변경 기록에 올린 소식이에요." if k else
                   f"{vendor}{ga} {ev['app']}{'에서 기능을 종료한다고 알렸어요' if ev.get('change') == 'end' else '에 새 기능을 내놨어요'}: “{model}”.")
        # plan names only where they read as plans ("Plus, Pro, and Business users", "on Max plans"), not "Go to Settings"
        plan_ctx = r"(?=(?:,|\s+and\b|\s+or\b|\s+users\b|\s+plans?\b|\s+tiers?\b|\s+subscribers\b|\s+accounts?\b|\s*\.|\s*$))"
        plans = [p for p in ("Free", "Go", "Plus", "Pro", "Max", "Business", "Team", "Enterprise", "Edu") if re.search(rf"\b{p}\b{plan_ctx}", text)]
        if plans:
            out.append(f"대상 요금제는 {', '.join(plans)}예요.")
        head = ev.get("orig", {}).get("title") or model
        if re.search(r"\b(beta|research preview)\b", head, re.I) and not re.search(r"\bout of\b", head, re.I):
            out.append("아직 베타예요.")
        return " ".join(out)
    if typ == "feature":  # a specialised variant or product feature: a short sentence, and where it can be used
        if ev.get("change") == "end":
            return f"{vendor}{ga} {model} 제공 종료 일정을 알렸어요."
        wider = re.search(r"\bmore (people|users)\b|\beveryone\b|\ball (users|plans)\b|\bfree users\b|\bexpand", ev.get("orig", {}).get("title") or ev.get("title", ""), re.I)
        out.append(f"{vendor}{ga} {model} 기능을 {'더 많은 사용자에게 열었어요' if wider else '추가했어요'}.")
        if re.search(r"\b(mobile|iOS|Android)\b", blob, re.I):
            out.append("모바일 앱에서도 쓸 수 있어요.")
        plans = [p for p in ("Free", "Go", "Plus", "Pro", "Business", "Team", "Enterprise", "Edu") if re.search(rf"\b{p}\b", text)]
        if plans:
            out.append(f"대상 요금제는 {', '.join(plans)}예요.")
        return " ".join(out)
    if typ == "retire":
        routing = re.search(r"\brout(e|es|ing)\b", blob, re.I)
        out.append(f"{vendor}{ga} {model} {'자동 전환(라우팅)' if routing else '지원 중단'} 일정을 알렸어요.")
        later = sorted((m for m in DATE_RE.finditer(text) if _iso(m) > ev["date"]), key=_iso)
        if later:
            out.append(f"적용일은 {_kdate(later[0])}이에요.")
        rep = REPLACE_RE.search(text)
        if rep:
            cand = rep.group(1)
            if name_re:
                mm = name_re.search(cand)
                cand = mm.group(0) if mm else cand
            cand = cand.strip(" .,")
            if cand and cand.lower() not in model.lower():
                out.append(f"쓰고 있다면 {ro(cand)} 옮기라고 안내해요.")
        return " ".join(out)

    tier = next((t for r, t in TIER if r.search(model)), "")
    kind = next((k for r, k in KIND if r.search(model) or r.search(ev.get("title", ""))), "")
    preview = re.search(r"\b(preview|experimental|research preview|beta)\b", blob, re.I)
    noun = " ".join(x for x in (tier, kind) if x)
    if typ == "update":
        out.append(f"{vendor}{ga} {model} 관련 변경을 알렸어요.")
    else:
        out.append(f"{vendor}{ga} 새로 낸 {noun + ' ' if noun else ''}모델이에요." + (" 아직 미리보기 단계예요." if preview else ""))
    places = []
    for r, p in PLACES:
        if r.search(text) and p not in places:
            places.append(p)
    if typ == "launch" and BEST_RE.search(blob):
        out.append("회사는 지금까지 가장 뛰어난 모델이라고 소개했어요.")
    succ = SUCCEED_RE.search(text) or (REPLACE_RE.search(text) if typ == "launch" else None)
    if succ and typ == "launch":
        cand = succ.group(1)
        if name_re:
            mm = name_re.search(cand)
            cand = mm.group(0) if mm else cand
        cand = cand.strip(" .,")
        if cand and cand.lower() not in model.lower() and re.search(r"\d", cand):
            out.append(f"{cand}의 뒤를 이어요.")
    if places:
        out.append(f"{', '.join(places[:4])}에서 쓸 수 있어요.")
    for r in PRICE_RES:
        m = r.search(text)
        if m:
            out.append(f"100만 토큰당 가격은 입력 ${m.group(1)}, 출력 {ieyo('$' + m.group(2))}.")
            break
    c = CTX_RE.search(text)
    if c:
        n = c.group(1).replace(",", "")
        n = "100만" if n.lower() in ("1m", "1 million", "one million", "1000000", "1048576") else n
        out.append(f"한 번에 {n} 토큰까지 읽을 수 있어요.")
    return " ".join(out)


def _iso(m: re.Match) -> str:
    return f"{m.group(3)}-{MONTHS.split('|').index(m.group(1)) + 1:02d}-{int(m.group(2)):02d}"


def title_ko(ev: dict, text: str) -> str:
    """A short Korean headline from the record itself, in place of the source's English title or a bare date."""
    model, typ = display_name(ev), ev["type"]
    blob = f"{ev.get('title', '')} {text}"
    if typ == "feature" and ev.get("app"):
        return f"{ev['app']} {'기능 종료' if ev.get('change') == 'end' else '업데이트'} · {head_ko(model) or model}"
    if typ == "feature":
        return f"{model} {'제공 종료' if ev.get('change') == 'end' else '기능 추가'}"
    if typ == "retire":
        routing = re.search(r"\brout(e|es|ing)\b", blob, re.I)
        return f"{model} {'자동 전환' if routing else '지원 중단'} 공지"
    if typ == "update":
        return f"{model} {'가격 변경' if re.search(r'pric', blob, re.I) else '변경 사항'}"
    if re.search(r"\b(preview|experimental|beta)\b", blob, re.I):
        return f"{model} 미리보기 공개"
    return f"{model} 출시"


# ---------------------------------------------------------------- release-note headlines
# The usual shapes of an app headline, said in Korean. Names (products, features, plans) stay as written; a headline
# in no known shape stays in English, so nothing is guessed.
_X = r"(?P<x>.+?)"
HEAD_RULES = [
    (rf"^{_X} (?:is|are) (?:now )?out of (?:research )?preview$", "{x} 미리보기 종료, 정식 제공"),
    (rf"^{_X} (?:is|are) (?:now )?generally available (?:in|on|for) (?P<y>.+)$", "{y}에서 {x} 정식 출시"),
    (rf"^{_X} (?:is |are )?(?:now )?generally available$", "{x} 정식 출시"),
    (rf"^{_X} (?:is|are) (?:now )?(?:available )?in (?:public |research )?(?:beta|preview)(?: (?:in|on|for) (?P<y>.+))?$", "{x} 베타 공개"),
    (rf"^{_X} (?:is |are )?now available on (?P<y>\w+) plans?$", "{y} 요금제에서 {x} 사용 가능"),
    (rf"^{_X} (?:is|are) now available (?:in|on|for) (?P<y>.+)$", "{y}에서 {x} 사용 가능"),
    (rf"^{_X} (?:is|are) now available$", "{x} 사용 가능"),
    (rf"^{_X} (?:is|are) now in one place$", "{x} 한곳으로 통합"),
    (rf"^{_X} (?:is|are) (?:now )?(?:retired|retiring|being retired|deprecated)(?: (?:in|from) (?P<y>.+))?$", "{x} 종료"),
    (rf"^(?:Retiring|Sunsetting) {_X}$", "{x} 종료"),
    # only a name: "Meet Skydive", not "Meet the new Gemini agent: personal, proactive, ..." (a sentence the rules can't say)
    (r"^(?:Introducing|Meet|Announcing) (?P<x>(?!the\b|a\b|an\b|our\b)(?-i:[A-Z0-9])[^:,;]{0,50})$", "{x} 공개"),
    (r"^(?:Introducing|Meet|Announcing) (?P<x>(?!the\b|a\b|an\b|our\b)(?-i:[A-Z0-9])[^:,;]{0,50}), now in (?:public |research )?(?:beta|preview)$", "{x} 베타 공개"),
    (rf"^{_X} now supports (?P<y>.+)$", "{x}, {y} 지원"),
    (r"^(?:Updated|Improved) (?P<x>.+?) in (?P<y>.+)$", "{y}의 {x} 개선"),
    (rf"^(?:Updated|Improved) {_X}$", "{x} 개선"),
    (r"^New (?P<x>.+)$", "새 {x}"),
    (r"^Connect (?P<x>(?:(?!\b(?:and|in|to)\b)[^,])+)$", "{x} 연결"),
    (r"^Bringing (?P<x>.+?) (?:into|to) (?P<y>.+)$", "{y}에 {x} 추가"),
    (rf"^{_X} (?:is|are) (?:now )?built into (?P<y>.+)$", "{y}에 {x} 통합"),
    (rf"^{_X} (?:is|are) back$", "{x} 복귀"),
    (rf"^{_X} adds (?P<y>.+)$", "{x}에 {y} 추가"),
    (rf"^{_X} now works with (?P<y>.+)$", "{x}, {y} 지원"),
    (rf"^{_X} now in (?P<y>(?:ChatGPT|Claude|Codex|Gemini)[\w ()3P-]*)$", "{y}에 {x} 추가"),
    (r"^Use (?P<x>.+?) on (?P<y>.+)$", "{y}에서 {x} 사용"),
    (r"^Your (?P<x>.+?) on (?P<y>.+)$", "{y}에서 {x} 사용"),
    (rf"^{_X} in (?P<y>.+?) for (?P<z>Mac|Windows|iOS|Android|Linux)$", "{z}용 {y}에 {x} 추가"),
    # "Real Estate Agent in ChatGPT", not "Connect your lab results ... in ChatGPT" (a headline that opens with a verb)
    (r"^(?!(?:What['’]s|How|Add|Preview|Edit|Run|See|Watch|Explore|Talk|Start|Keep|Save|Open|Bring|Work|Write|Search|Generate|Import|Export|Choose|Manage|Control|Customi[sz]e|Connect|Use|Ask|Move|Find|Email|Shop|Accept|Sign|Dictate|Send|Get|Try|Turn|Set|Share|Create|Make|Build|Plan|Book|Learn)\b)(?P<x>.+?) in (?P<y>(?:ChatGPT|Claude|Codex|Gemini)[\w ]*)$", "{y}에 {x} 추가"),
]


def head_ko(head: str):
    """The headline in Korean when it has a known shape, else None."""
    h = re.sub(r"^The ", "", re.sub(r"\s+", " ", head).strip().rstrip("."))
    for pat, out in HEAD_RULES:
        m = re.match(pat, h, re.I)
        if m:
            g = {k: (v or "").strip() for k, v in m.groupdict().items()}
            return re.sub(r"\s+", " ", out.format(**{k: g.get(k, "") for k in ("x", "y", "z")})).strip(" ,")
    return None
