# 프런티어 모델 레이더

Gemini · GPT · Claude의 새 모델 출시와 퇴역 공지를 추적하는 독립 시스템입니다. Claude 예약 작업 없이 GitHub만으로 돌아갑니다.

```
GitHub Actions (cron-job.org가 3시간마다 실행, GitHub 자체 예약은 12시간마다 예비)
  └─ tracker/track.py ── 공식 changelog·릴리스 노트·뉴스 피드 수집
        ├─ 새 항목 판별 (tracker/state.json에 본 항목 기록)
        ├─ site/data.json, site/feed.xml 갱신 → 커밋
        └─ 알림: ntfy 푸시 / 텔레그램 / 디스코드·슬랙 웹훅
  └─ GitHub Pages로 site/ 배포
```

## 감시하는 출처

| 회사 | 출처 | 방식 |
|---|---|---|
| Google | Gemini API changelog, Google AI 블로그 RSS, DeepMind 블로그 RSS | 날짜별 항목 / 피드 |
| OpenAI | Model Release Notes, OpenAI News RSS | 날짜별 항목 / 피드 |
| Anthropic | Claude Platform release notes, anthropic.com/news | 날짜별 항목 / 링크 |

모델명(GPT-6.2, Gemini 4 Neon, Claude Opus 5.5 등)과 출시·퇴역 관련 단어가 함께 있을 때만 새 항목으로 봅니다. 여러 출처에서 같은 모델이 4일 안에 다시 보이면 하나로 합칩니다.

## 쉬운 설명과 모델 상징

- **쉬운 설명 자동 작성** (`tracker/plain.py`): 새 항목이 들어오면 공식 문서에 적힌 내용만으로 한국어 설명을 만듭니다. AI 서비스는 쓰지 않습니다. 출시·프리뷰·퇴역 여부, 이름으로 보는 등급(Flash·Haiku·Terra = 빠르고 저렴, Pro·Opus·Astra·Fable·Carbon = 최상위), 쓸 수 있는 곳, 가격, 문맥 창, 적용일, 대체 모델을 찾아 문장으로 엮고, 문서에 없는 내용은 넣지 않습니다. 사이트에는 "자동 작성" 표시가 붙습니다.
- **모델 상징** (`site/emblem.js`): 회사의 작명 규칙에 맞춘 깎은 유리 물체를 캔버스에 그립니다(두께 있는 뒷면, 빛 방향에 따라 밝기가 바뀌는 베벨, 꼭짓점으로 모이는 면 또는 평평한 윗면). Gemini는 원소 이름이므로 Gemini 반짝임 모양의 4각 크리스털이고, 족·주기에 따라 색·허리·면 수가 달라집니다(비활성 기체는 속이 빈 구슬, 할로젠은 쌍정, 알칼리 금속은 금속 고리, 색은 모두 청록~남색의 블루 계열). OpenAI는 하늘 이름이므로 노란 태양·청록 지구·은빛 초승달·보라 6각 별·행성, 하늘 이름이 없으면 에메랄드 로제트이고, 모두 로제트 마크를 새깁니다. Claude는 문학 형식이므로 하이쿠는 5·7·5 획을 새긴 붉은 낙관, 소네트는 4·4·4·2의 14행 석판, 오퍼스는 금박 표지의 두꺼운 책, 우화는 펼친 책, 신화는 미궁 원판입니다. 특화 분야는 작은 유리 배지, 버전은 유리 칩으로 붙고, 목록 아이콘처럼 작은 크기에서는 물체만 크게 그립니다. 처음 보는 이름도 같은 표에서 찾아 자동으로 그립니다.
- **모델 도감** (회사 페이지): 추적기가 기록한 그 회사의 모든 모델을 기록에 처음 나온 순서로 번호를 매겨 보여 줍니다. 한 기록에 여러 모델이 함께 나오면(예: `GPT-6.2 Astra / Sol`) 나눠 담고, 현역·퇴역 예정(D-day)·퇴역을 일정표와 맞춰 표시합니다. 카드를 누르면 상징, 이름의 뜻, 특화 분야, 쉬운 설명, 가격, 컨텍스트, 이전 모델, 출처가 달린 기록이 나옵니다.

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
- `flagships`: 회사별 플래그십과 이전 모델 대비 수치(`pairs`) 또는 변화량(`deltas`)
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
- 자동으로 추가된 항목의 요약은 공식 페이지의 원문 첫 문장(영어)이고, 가격·벤치마크는 채워지지 않습니다. 필요하면 `data.json`을 직접 고쳐 `status`를 `verified`로 바꾸세요.
- 벤치마크는 각 회사 발표 수치이며, effort·하니스 조건이 서로 다를 수 있습니다.
- GitHub 예약 실행은 몇 분에서 수십 분 늦게 돌 수 있고, 60일 동안 저장소 활동이 없으면 일시 중지됩니다.
