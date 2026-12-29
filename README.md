# Crowdians

Crowdians는 AI와 대화하며 내린 결정을 기록하고 다시 찾는 도구입니다. 원격 MCP로 보낸 요약은 검토함에 후보로 들어갑니다. 사용자가 검토한 뒤 문서로 등록합니다. CLI를 쓰면 Markdown 후보를 로컬에 먼저 보관할 수 있습니다.

[서비스](https://crowdians.com) · [MCP 연결 가이드](https://crowdians.com/ko/docs/mcp) · [CLI 가이드](https://crowdians.com/ko/docs/cli)

## 왜 만들었나요?

AI가 구현을 더 많이 맡으면서 제가 코드를 직접 들여다보는 시간은 줄었습니다. 나중에 다시 알고 싶은 건 “그때 어떤 선택지를 놓고 고민했고, 왜 이쪽을 골랐지?”였습니다. 그 과정은 AI와 나눈 대화에 남아 있었습니다.

예를 들어 코드에는 장바구니에서 배송비를 표시하는 동작이 남습니다. 상품 상세 화면을 제외한 이유는 대화에 있었습니다. 주문 금액이 정해져야 배송비를 계산할 수 있기 때문입니다.

Crowdians는 그 대화에서 결정과 이유를 추려 초안으로 남깁니다. 프로젝트에 CLI 훅을 연결하면 작업 중인 AI가 정리한 초안을 내 PC에 저장합니다. 다음 작업에서는 로그인 없이 검색할 수 있습니다.

```sh
crowdians find 배송비
```

## 검토함에서 검색까지

| AI가 정리한 초안 검토 | 다음 작업에서 결정 검색 |
| --- | --- |
| <img src="docs/images/cr_review.jpg" width="360" alt="간편결제를 먼저 보여 주기로 한 이유를 검토하는 화면"> | <img src="docs/images/cr_search.jpg" width="360" alt="배송비 정책과 관련된 결정 및 질문을 찾은 화면"> |

화면 속 사례와 수치는 기능 설명을 위한 예시입니다.

## 기록은 어디로 가나요?

```text
프로젝트의 .crowdians/
├── drafts/       문서 ID별 최신 Markdown 본문
└── state.json    제목, 수정 이력, 제출 상태
```

제목을 바꿔도 같은 문서를 찾을 수 있도록 파일명에는 문서 ID를 씁니다. 로컬 초안 중 제출한 항목만 웹 검토함으로 전송합니다. 원격 MCP는 승인한 저장소의 웹 검토함으로 직접 보냅니다.

## 코드에서 확인할 설계 결정

| 질문 | 구현 |
| --- | --- |
| 대화에서 나온 결정을 어떻게 파일로 남길까? | [에이전트 설정](apps/cli/agents.mjs) · [기록 테스트](apps/cli/test/recording.test.mjs) · [Markdown 파일 관리](apps/cli/draft-files.mjs) |
| 로컬 MCP가 다른 폴더에 쓰는 일을 어떻게 막을까? | [연결 경로 확인](apps/mcp/local.mjs) |
| 제출한 초안을 어디서 검토할까? | [Next.js 검토 화면](apps/web/src/features/review) |
| 두 탭이 서로 다른 동의 설정을 동시에 저장하면? | [회원 행 잠금과 변경 필드 병합](apps/api/src/crowdians_api/presentation/analytics.py#L85) |
| 무료 베타에서 등록을 막지 않고 100개 초과분만 세려면? | [비동기 집계](apps/api/src/crowdians_api/infrastructure/analytics.py) · [등록과 취소 테스트](apps/api/tests/test_plan_trial.py) |

## 처음 살펴보기

Node.js 24.24.0에서 아래 명령으로 계정 없이 CLI 도움말을 확인할 수 있습니다.

```sh
node apps/cli/cli.mjs --help
```

| 구성 | 역할 | 개발 안내 |
| --- | --- | --- |
| Web | Next.js 화면과 웹 세션 | [로컬 실행](DEVELOPMENT.md) |
| API | FastAPI, PostgreSQL, 권한 검사 | [API](apps/api/README.md) |
| CLI | Markdown 후보와 동기화 | [CLI](apps/cli/README.md) |
| MCP | AI 앱 연결과 기록·검색 | [원격 서버](apps/mcp/README.md) · [로컬 기록](apps/mcp/LOCAL.md) |

## 이 저장소의 범위

이 소스에는 배포용 서버 설정, 실제 계정, 인증 정보, 운영 데이터가 포함되지 않습니다. 서비스 전용 이미지와 글꼴은 기본 도형과 시스템 글꼴로 대체했습니다. 약관과 개인정보처리방침 화면은 예시입니다. 별도 서비스를 운영한다면 운영자 정보와 외부 서비스 주소, 데이터 처리 내용을 직접 구성하세요.

CLI와 연결 예시는 기본적으로 Crowdians의 공개 서비스를 사용합니다. 로컬 개발 중에는 데이터를 보내기 전에 연결 대상과 권한을 확인하세요.

[개발 환경](DEVELOPMENT.md) · [보안 제보](SECURITY.md) · [제3자 자료](THIRD_PARTY.md)

## 플러그인 설치

Codex에서 다음 두 명령을 실행하고 앱을 다시 시작한 뒤 Crowdians에 로그인하세요.

```sh
codex plugin marketplace add Sang0424/crowdians-oss
codex plugin add crowdians@crowdians
```

Antigravity에서는 저장소를 내려받고 루트에서 실행하세요.

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

두 플러그인은 원격 서버를 사용합니다. 같은 서버를 수동으로 추가했다면 하나의 연결만 사용하세요.

## 라이선스

- 웹·API 및 그 외 자체 코드와 문서 — [AGPL-3.0-only](LICENSES/AGPL-3.0-only.txt)
- CLI·MCP·플러그인과 마켓플레이스 설정 — [Apache-2.0](LICENSES/Apache-2.0.txt)

[경로별 적용 범위](LICENSE)와 [제3자 자료](THIRD_PARTY.md)를 확인하세요. Crowdians 상표와 로고 사용 권한은 별도입니다.
