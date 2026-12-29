# Crowdians

Crowdians는 AI와 대화하며 내린 결정을 기록하고 다시 찾는 도구입니다. 원격 MCP로 보낸 요약은 검토함에 후보로 들어갑니다. 사용자가 검토한 뒤 문서로 등록합니다. CLI를 쓰면 Markdown 후보를 로컬에 먼저 보관할 수 있습니다.

[서비스](https://crowdians.com) · [MCP 연결 가이드](https://crowdians.com/ko/docs/mcp) · [CLI 가이드](https://crowdians.com/ko/docs/cli)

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
