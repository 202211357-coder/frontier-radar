# 프런티어 모델 레이더

Gemini · ChatGPT · Claude의 새 모델 출시, 기능 추가, 퇴역 공지를 추적하는 독립 시스템입니다. Claude 예약 작업 없이 GitHub만으로 돌아갑니다.

```
GitHub Actions (cron-job.org가 3시간마다 실행, GitHub 자체 예약은 12시간마다 예비)
  └─ tracker/track.py ── 공식 changelog·릴리스 노트·뉴스 피드 수집
        ├─ 새 항목 판별 (tracker/state.json에 본 항목 기록)
        ├─ site/data.json, site/feed.xml 갱신 → 커밋
        └─ 알림: ntfy 푸시 / 텔레그램 / 디스코드·슬랙 웹훅
  └─ GitHub Pages로 site/ 배포
```

## 감시하는 출처

| 회사 | 모델 출시·변경 | 퇴역 일정 | 앱·제품 소식 |
|---|---|---|---|
| Google | Gemini API changelog, Google AI 블로그·DeepMind 블로그 RSS | Gemini API deprecations 표 | Gemini 앱 릴리스 노트, DeepMind YouTube |
| OpenAI | Model Release Notes, OpenAI API changelog, OpenAI News RSS | OpenAI API deprecations 표 | ChatGPT 릴리스 노트, OpenAI YouTube |
| Anthropic | Claude Platform release notes, anthropic.com/news | Claude model deprecations 표 | Claude 변경 기록(claude.com/changelog), Anthropic YouTube |

### 추적 규칙 (`tracker/track.py`, 회귀 테스트 `tracker/test_track.py`)

- **모델 이름:** 회사의 작명 규칙을 따릅니다. Gemini는 원소 이름(버전 숫자가 없어도: `Gemini Helium`), GPT는 하늘 단어(`GPT-6.4 Nova` 등 새 단어도), Claude는 문학 형식(`Claude Ode 1` 등 새 형식도)과 등급 이름(Opus·Sonnet·Haiku)입니다. `Gemini 앱`, `Claude Code`처럼 숫자도 원소도 없는 이름은 제품으로 봅니다.
- **출시로 보는 문구:** Introducing, Meet, Announcing, Say hello to, … is here, … now available, generally available 등. 설정·가격 공지에 모델 이름이 나오는 것만으로는 출시로 세지 않고, 공지 제목에 나온 모델을 본문의 다른 모델보다 먼저 고릅니다. "Succeeding / successor to / replaces X"가 있으면 이전 모델로 저장합니다. 후속 모델이 나와도 이전 모델은 종료일이 공지될 때까지 도감·비교에 남고 "후속 모델" 표시만 붙습니다(같은 계열의 새 버전, 예: Gemini 4 Neon → Gemini 5 Neon이 나오면 이전 버전은 빠집니다).
- **퇴역 표:** 세 회사의 공식 deprecations 표를 행 단위로 읽습니다. 실제 종료일이 적힌 행만 퇴역 일정으로 받고("Earliest estimate", "Not sooner than", "TBD" 등 잠정 날짜는 제외), 이 사이트 라인업에 있는 모델만 알립니다. 같은 출처에 동일한 API 모델 ID가 여러 번 나오면 공지일이 가장 최근인 확정 일정을 선택합니다. 공지일이 있는 행을 우선하고 동률이거나 모두 없으면 표에서 먼저 나온 행을 사용합니다. 표에만 있고 출시 기록이 없는 새 모델은 출시 기록을 채웁니다. 종료일이 변경되면 기존 일정을 교체하고 한 번 알립니다. 표의 날짜가 이전 날짜로 돌아오는 경우도 감지하도록 출처와 API 모델 ID별로 마지막 종료일을 `state.json`의 `deadlines`에 저장합니다.
- **제외 사유 확인:** Actions의 **Check official sources** 단계에서 [skip]을 검색하면 출처, 날짜, 제목과 제외 이유를 확인할 수 있습니다. 표의 잠정 날짜와 중복 공지는 새 후보를 세기 전에 걸러지므로 로그 줄 수와 신규 후보 수는 다를 수 있습니다.
- **같은 소식 합치기:** 회사, 모델명(버전·변형 포함), 소식 종류가 같은 항목을 합칩니다. 출시와 가격 변경은 각각 4일, 기능은 14일 이내에 중복을 확인합니다. 퇴역은 종료일이 같거나 45일 이내에 날짜 없이 반복된 안내를 다시 알리지 않습니다. 출시 공지와 가격 공지는 같은 날에도 별개로 기록합니다.
- **새 출처:** 출처를 추가하면 첫 실행에서 그 출처의 지난 항목은 조용히 기억만 하고 알리지 않습니다. 이후 새 항목부터 알립니다.
- **출처 점검 알림:** 한 출처가 3번 연속 실패하거나 빈 결과를 내면 ntfy로 "추적기 출처 확인 필요"를 한 번 보냅니다(페이지 구조 변경 감지). 회복되면 다시 감시합니다.
- **늦게 올라온 기능 소식:** 처음 본 날 기준 3일보다 오래된 기능 소식(변경 기록에 뒤늦게 올라온 항목 등)은 사이트에만 올리고 알리지 않습니다. 모델 출시·퇴역은 날짜와 상관없이 알립니다.
- **알림 묶음:** 점검 한 번에 회사별로 한 통씩 보냅니다(새 소식이 있는 회사만, 최대 3통). 제목에 회사 이름이 들어갑니다.
- **알림 재시도:** 알림 전송이 모두 실패하면 그 소식을 `state.json`의 `pending`에 두고 다음 실행에서 다시 보냅니다.
- **테스트:** 워크플로가 수집 전에 `python -m unittest discover -s tracker`와 `node --test tracker/test_site.mjs`를 돌립니다. 분류 규칙과, 가짜 출처로 수집→알림→저장까지 추적기 전체를 오프라인으로 한 번 돌리는 테스트가 들어 있습니다. 깨지면 아무것도 쓰지 않고 실패 알림이 갑니다.

## 쉬운 설명과 모델 상징

- **쉬운 설명 자동 작성** (`tracker/plain.py`): 새 항목이 들어오면 공식 문서에 적힌 내용만으로 한국어 설명을 만듭니다. AI 서비스는 쓰지 않습니다. 출시·프리뷰·퇴역 여부, 이름으로 보는 등급(Flash·Haiku·Terra = 빠르고 저렴, Pro·Opus·Astra·Fable·Carbon = 최상위), 쓸 수 있는 곳, 가격, 문맥 창, 적용일, 대체 모델을 찾아 문장으로 엮고, 문서에 없는 내용은 넣지 않습니다. 사이트에는 "자동 작성" 표시가 붙습니다.
- **모델 상징** (`site/emblem.js`): 리퀴드 글래스 타일 안에 입자 형상을 그립니다. 입자는 목표 위치로 스프링처럼 끌려가고 약한 흐름장으로 흔들리며, 가산 합성 빛과 짧은 잔상으로 그려집니다(입자 애니메이션 포트폴리오와 같은 방식). 형상은 이름 유래와 모델 특징에서 가져옵니다. Gemini: 수소는 1s 전자구름과 빠르게 도는 전자 하나, 탄소는 맥동이 퍼지는 벌집 격자, 네온은 Gemini 반짝임 모양으로 휜 네온관, 아르곤(그리스어 argos, '게으른')은 천천히 도는 2·8·8 전자껍질. OpenAI: 태양(Sol)·지구(Terra)·위상이 바뀌는 달(Luna)·나선은하(Astra, 라틴어 '별들'), 그 밖은 여섯 고리 로제트. Claude: 5·7·5 구슬(하이쿠), 8+6줄(소네트), 한 줄로 이어진 매듭(오퍼스), 깃털이 솟는 펼친 책(우화), 천구의 별자리(신화). 감시 항목 타일과 회사 페이지 헤더에는 모델 상징 대신 회사 로고(무지개색 Gemini 별, OpenAI 육각 매듭, Claude 방사형 별)를 회사 대표 색으로 쓰고, 사이드바와 소식 목록의 회사 이름 옆에도 같은 로고를 작게 넣습니다. 큰 상징은 화면에 보일 때 흩어진 입자가 모이며 움직이고, 타일·카드는 포인터를 올리면 움직이며, 목록 아이콘은 정지 화면입니다. 동작 줄이기 설정과 시스템의 '동작 줄이기'에서는 모두 멈춥니다.
- **입자 배경** (대시보드 스포트라이트, 회사 페이지 헤더, 모델 도감 상세 카드): 카드 전체에 현재 모델의 색 입자가 상징 주위를 기울어진 궤도로 돕니다. 슬라이드가 바뀌면 입자가 바깥으로 흩어졌다가 새 모델 색으로 다시 궤도에 모이고, 포인터를 대면 비켜 납니다. 카드가 화면에 보일 때만 움직이며, 동작 줄이기 설정에서는 정지 화면입니다.
- **새 소식 자동 정리**: 추적기가 공식 원문에서 한국어 제목(예: `Claude Opus 6 출시`, `… 지원 중단 공지`, `… 가격 변경`)과 쉬운 설명을 규칙으로 만들고(AI 서비스 없음), 공지 본문은 Google 번역(키 없는 공개 주소, 공개된 공지 문장만 전송)으로 한국어로 옮겨 `ko`에 저장하고, 영어 원문은 `orig`에 남겨 항목을 펼치면 "공식 원문 보기(영어)"로 접혀 보입니다. 제품·모델·기능·요금제 이름과 코드 식별자는 번역 전에 자리표시자로 바꿔 원문 표기 그대로 두고(조사는 이름 발음에 맞춰 보정), 한 문장이라도 영어로 남으면 문장별로 다시 번역합니다. 번역이 막히면 원문으로 두고 다음 실행에서 다시 시도합니다. 출시는 출시라고 쓴 공지만, 가격·요금 공지는 '기타 변경', 이미 출시 기록이 있는 모델은 다시 출시로 세지 않습니다.
- **보관 기간**: 화면에는 최근 2주 소식만 보이고, 기록은 30일 보관한 뒤 추적기가 지웁니다. 지금 라인업 모델(같은 계열에 더 새 버전이 없는 모델)의 출시 기록과, 적용일이 아직 오지 않았거나 지난 지 30일이 안 된 퇴역 공지는 그보다 오래 남습니다. 퇴역 공지를 지울 때 출시 기록의 `retiredModels`에 해당 모델명을 남겨 비교 목록에 다시 나타나지 않게 합니다. 같은 계열에 새 버전이 나오면 이전 버전 기록은 화면에서 바로 빠집니다.
- **모델 비교**: 세 회사의 현재 라인업 전체가 비교 후보입니다. 새 모델은 추적기가 기록하는 대로 들어오고, 퇴역이 공지되거나 진행된 모델과 같은 계열의 이전 버전은 빠집니다. 출시일·입출력 가격·컨텍스트·특화를 늘 나란히 보여 주고(가격·컨텍스트는 추적기가 발표문에서 읽어 `facts`로 저장, 없으면 '—'), 두 모델이 함께 가진 벤치마크를 코딩·에이전트·추론으로 묶어 비교합니다. 점수는 모두 회사 발표 숫자이고, 같은 이름·같은 버전만 맞대며, 서로 다른 발표에서 온 숫자에는 '발표 다름' 표시를 붙입니다. 새 모델이 출시되면 추적기가 공식 발표 페이지(출시 기록의 링크, 또는 회사 뉴스 피드에서 모델 이름이 제목에 든 글)를 찾아 그 안의 벤치마크 표를 읽어 넣습니다(`tracker/tables.py`). 표 머리의 모델 이름과 칸의 숫자만 옮기고, 다른 모델 이름이 붙은 점수는 그 모델로, 'without safeguards' 같은 변형 점수는 버리며, 표가 없는 페이지는 본문에 적힌 주요 벤치마크 점수를 읽습니다. 페이지는 출시 후 14일 안에 한 번만 읽습니다.
- **앱 소식**: ChatGPT 릴리스 노트, Gemini 앱 릴리스 노트, Claude 변경 기록(claude.com/changelog, 앞 4쪽)의 제목마다 한 줄 기능 소식을 만들고, OpenAI·Anthropic·Google DeepMind 공식 YouTube 채널 피드에서 "Introducing/Meet …" 영상과, 제목에 제품 이름이 있고 설명에 "You can now …", "is here"처럼 새 기능임이 적힌 영상도 받습니다(사용법·고객 사례·인터뷰 영상은 제외). Claude 기록 중 개발자 플랫폼·관리자 전용 항목과, 모든 출처에서 Microsoft 365(Excel·Word·PowerPoint·Outlook용 Claude)·Cowork 소식은 뺍니다.
- **모델 도감** (회사 페이지): 지금 라인업만 담습니다. 회사의 작명 규칙(원소·하늘·문학 형식)을 따르는 이름 가운데 계열마다 최신 버전 하나이고, 이전 세대와 특화 모델은 빠집니다. 퇴역이 공지되면 일정표와 맞춰 D-day로 표시합니다. 카드를 누르면 상징, 이름의 뜻, 특화 분야, 쉬운 설명, 가격, 컨텍스트, 이전 모델, 출처가 달린 기록이 나옵니다.
- **기능 추가·변경**: Decision, Rosalind Research, Image, Live(음성), Omni(영상), Genie(월드), Cyber, Chat 탭 같은 특화 변형과 제품 기능은 모델 출시로 세지 않고 `feature` 유형의 한 줄 소식으로 알립니다. 추적기(`FEATURE_RE`)가 자동으로 분류하고, 알림도 한 줄로 묶어 낮은 우선순위로 보냅니다. 모델 이름이 없는 제품 기능 발표(예: "Bringing dots to more people in ChatGPT", "Introducing …", "… is now available")도 세 회사 공식 뉴스에서 받아 같은 한 줄 소식으로 알립니다. 제목에 회사 제품명(ChatGPT, Codex, Gemini 앱, NotebookLM, Claude Code 등)이 있어야 하고, "How … uses / builds" 같은 고객 사례 글은 뺍니다.

## 설치 (10분)

1. GitHub에 새 저장소를 만들고 이 폴더를 올립니다.
   ```bash
   git remote add origin https://github.com/<아이디>/frontier-radar.git
   git push -u origin main
   ```
2. 저장소 **Settings → Pages → Source**를 **GitHub Actions**로 바꿉니다.
3. **Settings → Secrets and variables → Actions**에 값을 넣습니다.

   | 이름 | 종류 | 필수 | 용도 |
   |---|---|---|---|
   | `SITE_URL` | Variable | 권장 | 알림을 누르면 열릴 주소. 예: `https://<아이디>.github.io/frontier-radar/` |
   | `NTFY_TOPIC` | Secret | 알림 쓰려면 | ntfy 앱에서 구독할 토픽 이름. 다른 사람이 추측 못 하게 길고 무작위로 |
   | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Secret | 선택 | 텔레그램 봇 알림 |
   | `WEBHOOK_URL` | Secret | 선택 | 디스코드·슬랙 웹훅 |

4. 휴대폰에 **ntfy** 앱(Android/iOS)을 설치하고 3번의 토픽을 구독합니다.
5. **Actions → track-frontier-models → Run workflow**로 한 번 실행해 봅니다.

수동 실행에서 `test_news_alert`나 `test_failure_alert`를 선택하면 선택한 테스트 알림만 보냅니다. 수집, 데이터 커밋, 배포는 건너뜁니다. 두 항목을 모두 끄면 일반 수집을 실행합니다.

`tracker/state.json`에는 지금까지 본 항목이 들어 있으므로 첫 실행에서 알림이 쏟아지지 않습니다.

## 자주 쓰는 명령

```bash
pip install -r tracker/requirements.txt
python tracker/track.py --dry-run            # 무엇이 새로 잡히는지만 확인
python tracker/track.py --bootstrap          # 현재 상태를 기준점으로 다시 저장 (알림 없음)
python -m http.server -d site 8000           # 로컬에서 사이트 보기 (CSP 없이)
python tracker/harden.py site/index.html     # 배포 때 자동 실행: CSP 삽입 (커밋하지 마세요)
```

## 데이터 구조 (`site/data.json`)

- `events`: 출시·퇴역·변경 기록. `status`는 `verified`(공식 페이지 직접 확인), `record`(이전 점검 기록), `auto`(추적기가 자동 추가, 검증 전)
- `upcoming`: 퇴역·라우팅·가격 변경 예정일
- `flagships`: 회사별 플래그십과 이전 모델 대비 수치(`pairs`) 또는 변화량(`deltas`). 같은 계열의 새 버전이 출시되거나(GPT-6.2 Astra → GPT-6.3 Astra) 공식 글이 새 계열을 플래그십이라고 부르면 추적기가 자동으로 바꿉니다(`auto`)
- `benchTables`: 발표 주체별 벤치마크 표
- `prices`: 가격 비교 막대

자동 추가된 항목은 사이트에 "자동 수집" 표시가 붙습니다. 확인한 뒤 `status`를 `verified`로 바꾸고 커밋하면 됩니다.

## 보안

- **공개 사이트의 콘텐츠 보안 정책(CSP):** 배포할 때 `tracker/harden.py`가 페이지에 CSP와 `no-referrer`를 넣습니다. 페이지는 자기 파일(`app.js`, `app.css`, `data.json`)만 불러오고, 외부 스크립트·글꼴·추적기는 쓰지 않습니다. GitHub Pages는 HTTP 헤더를 바꿀 수 없어서 `<meta>`로 넣습니다.
- **데이터는 글자로만 표시:** `data.json`의 값은 모두 이스케이프해서 넣고, 링크는 `https://`로 시작하는 주소만 씁니다. 외부 링크는 `noopener noreferrer`로 엽니다.
- **추적기 입력 검증:** https 주소만 받고, 응답은 8MB까지만 읽고, RSS는 `defusedxml`로 파싱합니다(XML 폭탄 차단). 출처 링크는 세 회사 도메인일 때만 저장하고, 제목·요약에서 제어 문자를 지우고 길이를 자릅니다.
- **GitHub Actions:** 워크플로 기본 권한은 없음이고, 수집 작업은 `contents: write`, 배포 작업은 `pages`·`id-token`만 받습니다. 액션은 커밋 해시로 고정하고, 파이썬 패키지는 버전을 고정했습니다. Dependabot이 매주 업데이트를 제안합니다.
- **비밀값:** 토큰·토픽은 GitHub Secrets에만 둡니다. ntfy 토픽은 이름을 아는 사람 누구나 구독할 수 있으니 길고 무작위로 정하세요.
- **브라우저 저장소:** 읽음 기록과 화면 설정만 `localStorage`에 저장합니다. 개인 정보는 다루지 않습니다.

## 한계

- 유리 가장자리의 실제 굴절 효과는 Chrome·Edge 같은 Chromium 브라우저에서만 켜집니다. 다른 브라우저는 일반 흐림 유리로 보입니다.

- 공식 페이지 구조가 바뀌면 해당 출처의 수집이 끊깁니다. 이때 `data.json`의 `errors`에 이유가 남습니다.
- 자동으로 추가된 항목의 가격·컨텍스트·벤치마크는 발표문에 숫자로 적혀 있을 때만 채워집니다. 이미지로만 된 표는 읽지 못합니다. 필요하면 `data.json`을 직접 고쳐 `status`를 `verified`로 바꾸세요.
- 본문 번역은 기계 번역이라 일반 표현이 어색할 수 있습니다. 제목은 알려진 형식만 한국어로 바꾸고 나머지는 번역합니다.
- 회사가 공식 출처 어디에도 쓰지 않은 소식(행사 무대 발표만, 소셜 미디어 게시물만)은 잡지 못합니다.
- 벤치마크는 각 회사 발표 수치이며, effort·하니스 조건이 서로 다를 수 있습니다.
- GitHub 예약 실행은 몇 분에서 수십 분 늦게 돌 수 있고, 60일 동안 저장소 활동이 없으면 일시 중지됩니다.

## Prism 관측소

Prism 화면은 `site/prism/`에서 같은 GitHub Pages 배포로 제공됩니다. 기존 Prism 기사와 벤치마크는 `site/prism/archive.json`에 보관하며, 새 발표와 출처별 수집 상태는 기존 Actions가 갱신한 `site/data.json`에서 읽습니다. 실행 기록은 저장소의 Actions 탭에서 확인할 수 있습니다.
