# Crowdians MCP

원격 MCP는 Streamable HTTP를 사용한다. 콜백을 제공하는 앱은 OAuth 인가 코드와 PKCE S256으로, [피클](#피클-연결)은 기기 코드로 인증한다. 사용자가 웹에서 연결 범위와 권한을 승인한다. [간편 기록](#간편-기록)은 연결 후 설정 → 연결에서 기본 저장소를 고른다. 등록 확인 앱은 저장소가 없어도 계정 전체 연결을 승인할 수 있다.

데스크톱에서 CLI 보관함에 먼저 저장하려면 [프로젝트별 로컬 MCP 설정](LOCAL.md)을 참고하세요.

## 실행과 주소 설정

Node.js 24.24.0 이상이 필요하다. 저장소 루트의 `.nvmrc`는 24.24.0을 지정한다. [API](../api/README.md)의 마이그레이션을 최신 리비전까지 적용하고 웹과 API를 먼저 실행한다. MCP는 `../cli/api.mjs`를 가져오므로 배포할 때도 상대 경로를 유지한다.

| 실행 위치 | 환경변수 | 로컬 예시와 역할 |
| --- | --- | --- |
| MCP·API | `MCP_SERVER_URL` | `http://127.0.0.1:3100/mcp`. 두 프로세스에 같은 리소스 URL을 설정한다. |
| MCP·API | `MCP_GATEWAY_SECRET` | 같은 32자 이상의 임의 비밀값을 서버에만 주입한다. |
| MCP | `CROWDIANS_API_URL` | 내부 API 기본값 `http://127.0.0.1:8000/api/v1` |
| MCP | `PORT` | 기본 3100. `127.0.0.1`에서 수신한다. |
| MCP | `CROWDIANS_MCP_ORIGIN` | 필요한 경우 MCP 자체 출처 외에 허용할 정확한 Origin 하나 |
| API | `CLI_VERIFICATION_URI` | `http://localhost:3000/cli/authorize`. 이 주소의 출처를 MCP 승인 화면과 검토함 링크에도 쓴다. |
| 웹 | `AUTH_URL` | `http://localhost:3000`. 위 승인 주소의 출처와 맞춘다. |
| 웹 | `MCP_SERVER_URL` | 웹 안내에 표시할 동일한 MCP 리소스 URL |

로컬에서는 `apps/mcp/.env.local`에 `MCP_SERVER_URL`과 `MCP_GATEWAY_SECRET`을 저장하면 `npm start`가 읽는다. API는 실행 디렉터리의 `.env.local`을 읽으므로 `apps/api`와 루트에서 QA 서버를 실행한다면 두 위치에도 같은 두 값을 설정한다. 키 교체 시 세 파일을 함께 갱신한다. 파일 권한은 600으로 제한하고 커밋하지 않는다. 프로세스 환경변수가 파일보다 우선한다.

`apps/mcp`에서 실행한다.

```sh
npm ci
npm start
```

외부 앱에서 접근하려면 웹과 MCP를 각각 HTTPS로 제공한다. 예를 들어 `MCP_SERVER_URL=https://mcp.example.org/mcp`이면 issuer는 `https://mcp.example.org`이다. 리소스 URL 끝에 추가 슬래시를 붙이지 않는다. 웹의 `AUTH_URL=https://app.example.org`와 API의 `CLI_VERIFICATION_URI=https://app.example.org/cli/authorize`를 함께 설정한다.

MCP 프록시는 내부 Host를 `127.0.0.1:3100`으로 전달하고 아래 경로만 노출한다. 웹 BFF와 MCP가 내부 API를 호출하므로 API 포트를 공개할 필요가 없다. 인가 헤더·쿠키·쿼리·본문은 로그에 남기지 않는다.

- `GET /.well-known/oauth-protected-resource/mcp` 또는 `GET /.well-known/oauth-protected-resource`에서 resource와 authorization_servers를 확인한다.
- `GET /.well-known/oauth-authorization-server`에서 issuer와 인가·토큰 주소를 확인한다.
- `GET /oauth/authorize` → 웹 `/mcp/authorize` → 승인 또는 거절 → 등록된 콜백으로 돌아간다. 앱은 `POST /oauth/token`으로 코드를 교환하고 토큰을 갱신한다.
- 피클은 `POST /oauth/device/authorize` → 웹 `/mcp/device`에서 코드 대조 및 승인 → `POST /oauth/token` 순으로 연결한다.
- `POST /mcp`는 인증이 없으면 401과 보호 리소스 메타데이터 위치를 반환한다.

## 앱 등록

앱의 서버 주소에는 `MCP_SERVER_URL`을 입력한다. 클라이언트 비밀값은 사용하지 않는다. 아래 클라이언트 ID에는 등록한 콜백만 허용한다. 등록된 ID의 콜백이 다르면 CIMD로 재시도하지 않는다.

| 등록 이름 | client_id | 허용 콜백 |
| --- | --- | --- |
| Claude | `crowdians-claude` | `https://claude.ai/api/mcp/auth_callback` |
| Codex | `https://chatgpt.com/oauth/codex/client.json` | `http://127.0.0.1/callback` |
| Antigravity | `https://antigravity.google/oauth/client-metadata.json` | `https://antigravity.google/oauth-callback` |
| Grok Bot / Cursor | `https://cursor.com/oauth/mcp-client.json` | `https://www.cursor.com/agents/mcp/oauth/callback` |
| Muse | `crowdians-muse` | `https://muse.ai/api/hatch/oauth/callback` 또는 `https://agent.meta.ai/api/hatch/oauth/callback` |
| Muse Code | `crowdians-muse-code` | `http://127.0.0.1/callback` |

Codex와 Muse Code의 루프백 콜백에만 포트 1~65535를 허용한다. 호스트·경로는 그대로 유지한다. Claude Code의 직접 루프백 콜백과 Cursor의 다른 콜백은 등록되어 있지 않다.

### 간편 기록

리비전 `0026`과 해당 API·웹·MCP 버전이 필요하다. 기본 기록은 저장소를 지정해 제출하며 미리보기는 선택 사항이다. 웹 설정 → 연결에서 기록 방식을 변경한다. 이전 도구가 남아 있으면 앱에서 연결을 새로고침한다.

1. Crowdians 웹의 MCP 연결 화면에서 Muse 또는 Pickle을 고르고 연결 요청을 복사해 앱에 한 번 보낸다. 이 안내는 후보 제출 권한(`candidates:submit`)만 요청한다.
2. 앱과 요청 권한을 확인하고 승인한다. 피클은 코드 대조 후 승인하고 채팅에 “승인했어”라고 답한다.
3. 설정 → 연결에서 해당 앱을 편집해 **간편 기록**을 선택하고 허용 범위 안의 기본 저장소 한 곳을 지정해 저장한다.
4. 결정한 내용이 있는 대화에서 “기록해줘”라고 요청한다. 앱이 요약한 후보가 지정한 검토함에 들어간다. 정식 등록은 웹에서 직접 한다. 원격 MCP는 Crowdians 로컬 보관함을 만들지 않는다.

Muse에서 정보 공유 요청이 뜨면 표시된 도메인이 MCP 서버 주소와 일치하는지 확인한다. 반복 승인을 줄이려면 **한 번만 허용** 옆의 화살표를 눌러 **이 사이트 항상 허용**을 선택한다. 이 설정은 해당 도메인과 모든 하위 도메인에 적용된다.

완료 여부가 불분명하면 다시 요청하기 전에 검토함을 확인한다. 새 요청으로 보내면 같은 내용이 한 번 더 제출될 수 있다.

### 일반 Muse 연결

리비전 `0024`와 해당 API·웹 버전을 함께 적용한 서버에서 사용한다. 코드 교환 시 인가 요청에 사용한 콜백과 정확히 일치해야 한다.

1. [Muse 웹](https://muse.ai/)에서 맞춤 커넥터 생성을 요청한다. 아래 예시의 주소를 실제 공개 MCP 주소로 바꾼다.

   > Crowdians를 일반 Muse의 맞춤 MCP 커넥터로 연결해 줘. 서버는 https://mcp.example.org/mcp 이고 공개 클라이언트 ID는 crowdians-muse야. 비밀값 없이 PKCE S256을 사용하고 resource는 위 서버 주소로 지정해 줘. documents:read 권한만 요청해 줘.

2. 연결 카드에서 `연결`과 `계속`을 누르고 클라이언트 ID에 `crowdians-muse`를 입력한다. Crowdians 승인 화면에서 앱 이름과 콜백 호스트, 대상 저장소, 권한을 확인하고 승인한다. Mac 앱에서 승인 창이 열리지 않으면 같은 계정의 Muse 웹에서 카드를 연다.
3. Muse에서 허용한 저장소 목록을 요청한다. Muse에 정보 공유 확인이 뜨면 대상 호스트와 도구를 확인한다. 웹에서 승인한 연결은 같은 계정의 Mac 앱에서도 쓸 수 있다.

위 예시는 조회 전용이다. 조회와 기록을 모두 사용하려면 `documents:read candidates:submit`을 요청해 승인한다. 기록만 필요하다면 [간편 기록](#간편-기록) 안내를 따른다.

### 피클 연결

리비전 `0025`와 해당 API·웹·MCP·프록시를 함께 적용한다. 피클 대화에서 HTTPS로 실행하는 방식이다. 피클의 공식 연결 목록에 추가되지는 않는다.

1. 예시의 서버 주소를 실제 공개 주소로 바꿔 피클에 요청한다.

   > Crowdians를 https://mcp.example.org/mcp 에 연결해 줘. 같은 출처의 /.well-known/oauth-authorization-server에서 기기 인증 주소를 확인해. 공개 client_id는 crowdians-pickle이고 resource는 위 MCP 주소야. 두 값을 기기 인증과 토큰 요청에 모두 폼으로 보내. scope는 documents:read만 요청해. 승인 링크와 대조용 user_code만 보여 주고 기다려 줘. device_code와 토큰은 대화나 파일, 로그에 남기지 말고 보안 볼트에서 보호해.

2. 직접 시작한 요청인지, 승인 화면의 8자리 코드가 피클 대화와 일치하는지 확인한다. 공개 ID만으로 요청 앱의 신원을 보장할 수 없어 미확인 앱으로 표시한다. 허용할 저장소와 권한을 확인한 뒤 승인한다. 링크가 열리지 않으면 웹의 `/mcp/device`에 코드를 직접 입력한다.
3. 피클에 “승인했어. 기기 인증을 마치고 MCP로 허용된 저장소 목록을 보여 줘. 사용한 기기 코드는 지워 줘.”라고 요청한다. 연결을 해제할 때는 Crowdians의 설정에서 연결을 철회하고 피클의 해당 토큰도 삭제한다.

기기 인증 요청은 `application/x-www-form-urlencoded`로 보낸다. 만료 시간은 10분이다. `verification_uri_complete`의 코드는 URL 조각에만 담고, 토큰 요청에는 `grant_type=urn:ietf:params:oauth:grant-type:device_code`와 `device_code`를 추가한다. 응답의 `interval`만큼 기다리고 `authorization_pending`이면 간격을 유지한다. `slow_down`이면 이후 간격을 5초 늘린다. 거절이나 만료 시 중단한다. 토큰을 갱신할 때도 같은 `client_id`와 `resource`를 보낸다.

위 예시는 조회 전용이다. 조회와 기록을 함께 쓰려면 `candidates:submit`도 요청한다. 기록만 필요하다면 [간편 기록](#간편-기록) 안내를 따른다.

### 미등록 앱의 CIMD 연결

새 앱은 공개 HTTPS 주소를 `client_id`로 사용한다. API는 승인 요청마다 그 주소에서 JSON 문서를 읽고 `client_id`가 주소와 정확히 일치하는지, `client_name`이 있는지, 요청한 콜백이 `redirect_uris`에 포함되는지 확인한다. PKCE S256을 사용하는 공개 클라이언트만 지원하며 DCR 등록 엔드포인트는 제공하지 않는다.

- API에 전용 Redis가 설정된 경우에만 지원한다. 명함 URL은 루트 이외의 경로가 있는 공개 HTTPS 도메인(443)이어야 한다. 모든 DNS 응답을 검증하고 확인된 IP로 연결한다. DNS 포함 3초, 최대 32 KiB이며 압축·리디렉션을 허용하지 않는다. `token_endpoint_auth_method`는 명시적으로 `none`이어야 한다.
- 등록한 콜백 중 동일 출처 HTTPS 또는 `http://127.0.0.1[:port]/경로`만 지원한다. 루프백은 포트(1~65535)만 달라질 수 있다. 루트 경로, 사용자 정보, 쿼리, 프래그먼트, localhost와 다른 도메인은 거부한다.
- 미확인 앱은 출처 도메인과 이동 대상을 확인한다. 저장소가 없으면 먼저 만들고, 처음에는 선택한 저장소만 허용하며 선택 목록은 비어 있다. 앱이 요청한 조회와 제출은 승인에 필수다. 저장소 만들기만 전체 범위에서 추가로 허용할 수 있다.
- 대기 요청은 Redis에 10분 보관한다. 승인하면 앱과 60초짜리 코드 해시를 PostgreSQL에 저장한다. 거절하거나 만료되면 앱을 등록하지 않는다. 조회 장애는 재시도할 수 있다. 승인 결과를 확인할 수 없으면 앱에서 연결을 다시 시작한다.
- 게이트웨이는 직접 연결한 IP를 인증해 API에 전달한다. Caddy가 요청 헤더를 덮어쓰며 게이트웨이에 직접 접근할 수 없는 스테이지에서만 `MCP_CADDY_PROXY=1`을 사용한다. 고정 앱과 미확인 앱의 연결 요청은 각각 IP당 10분 120회로 제한한다.

## 접근 범위와 도구

- `account`는 현재와 이후에 생성하는 본인 저장소 전체에 적용된다. `selected`는 승인한 저장소에만 적용된다. 전부 삭제하면 접근 가능한 저장소가 0개가 된다. 웹에서 `PATCH /connections/clients/{grant_id}`로 범위와 기록 방식을 바꿀 수 있다. 미확인 앱이 전체 범위로 변경하려면 미삭제 저장소가 하나 이상 필요하다. 선택 범위로 변경하면 저장소 생성 권한이 해제된다.
- `documents:read`와 `candidates:submit` 중 하나 이상이 필요하다. scope를 생략하면 Claude는 두 권한을, 다른 앱은 조회만 요청한 것으로 처리한다.
- `repositories:create`는 앱이 명시적으로 요청하고 사용자가 계정 전체 범위에서 추가 승인해야 한다. 기본 선택과 단독 승인은 허용하지 않는다.

### 간편 기록 도구

제출 전용 연결에서 간편 기록을 설정하면 `record_conversation` 도구 하나만 제공한다. 사용자 요청이 있을 때 현재 대화에서 결정과 보류 사항을 구분하고 마지막 정정을 반영해 한 번만 호출한다. 원문과 비밀값은 보내지 않는다. 기록할 판단이 없으면 호출하지 않는다.

- 입력은 `idempotency_key`와 `candidates`다. 요청마다 새 UUID를 만들고, 같은 요청을 재시도할 때만 같은 UUID와 내용을 사용한다. 후보는 제목 `title`(최대 200자)과 본문 `markdown`(최대 10,000자)으로 구성한다. 한 번에 1~10건, 전체 64 KiB 이하다.
- 저장소 목록 조회, 대상 입력, 미리보기와 별도 제출 단계가 없다. 기본 저장소에 접근할 수 없으면 제출을 중단한다. 조회·생성 권한이 함께 있으면 그 작업에 필요한 도구는 유지된다.
- 성공하면 `count`와 `review_url`을 반환한다. 앱은 완료 문장 하나와 검토 링크로 답한다.

### 조회와 기본 기록

1. `list_repositories(cursor?)`로 허용된 저장소의 이름과 ID를 조회한다. `next_cursor`가 있으면 다음 페이지를 조회한다. 대상이 모호할 때만 이름과 ID를 보여 주고 선택을 요청한다.
2. 목록이 비면 웹에서 생성하거나 접근 범위를 확인하도록 안내한다. 생성 권한이 있으면 새 비공개 저장소를 제안할 수 있다. **사용자가 대화에서 이름을 확인한 뒤에만** `create_repository(name, idempotency_key, confirmed=true)`를 호출한다. 이름을 추측하지 않는다. 한 요청에 UUID 하나를 발급하고 재시도에는 같은 UUID를 쓴다.
3. 계정형·선택형에서는 아래 모든 도구에 같은 대상의 `repository_id`를 필수로 전달한다.

| 권한 | 도구 | 나머지 입력 |
| --- | --- | --- |
| 조회 | `search_documents` | `q`, 선택 사항 `cursor` |
| 조회 | `read_document` | `document_id` |
| 제출 | `preview_candidates` (선택) | `title`, `candidates` 배열. 각 후보는 `key`, `title`, `markdown`, 선택 사항 `links`에 같은 묶음의 후보 키 목록 |
| 제출 | `submit_candidates` | `idempotency_key`, `title`, `candidates` 또는 승인한 `preview_id`, `digest`, `approved=true` |
| 제출 | `preview_candidate` (선택) | 단건 호환용 `title`, `markdown` |
| 제출 | `submit_candidate` | `idempotency_key`, `title`, `markdown` 또는 승인한 `preview_id`, `approved=true` |

조회는 등록 문서만 대상으로 한다. 기본 기록에서는 `record_conversation` 프롬프트로 대화를 정리할 수 있다. 후보 하나에 판단 하나를 담고 유형은 지정하지 않는다. 묶음은 1~10건, 후보당 본문 10,000자, 전체 요청 64 KiB까지다.

사용자가 명시적으로 기록을 요청하면 채팅 미리보기나 추가 확인 없이 바로 제출하고 `review_url`을 안내한다. 요청마다 새 UUID를 `idempotency_key`로 발급하고 같은 요청을 재시도할 때만 재사용한다. 단건 직접 제출도 키가 `1`인 한 건의 묶음으로 처리한다. 직접 제출의 묶음 제목과 단건 제목은 200자 이하다.

사용자가 먼저 미리보기를 요청한 경우에만 미리보기에서 저장소 이름·ID와 후보 내용·링크를 사용자에게 보여주고 확인받는다. 미리보기는 연결·저장소·본문에 묶이며 10분간 프로세스 메모리에 남는다. 성공하면 한 번만 소비된다. 재시작하거나 저장소 이름이 바뀌면 다시 미리본다. `approved=true`만으로 사용자의 실제 동의를 증명할 수 없으므로 호스트가 확인 절차를 지킨다. 제출 후 `review_url`을 안내한다. 문서 등록은 웹 검토함에서 사용자가 진행한다.

## 기존 고정형 호환

기존 `repository` 연결은 지정된 한 곳에서만 동작하며 도구의 `repository_id`를 생략할 수 있다. 목록·생성 도구는 제공하지 않는다. `MCP_SERVER_URL`을 생략하면 기존 로컬 고정형으로 시작한다. 이때만 `CROWDIANS_REPOSITORY_ID`, `CROWDIANS_MCP_TOKEN`, 별도의 32자 이상 `CROWDIANS_MCP_CLIENT_KEY`와 쉼표로 구분한 `CROWDIANS_MCP_SCOPES`가 필요하다. 정적 키를 원격 앱 설정이나 Git에 넣지 않는다.

## 테스트

`apps/mcp`에서 `npm test`로 도구와 미리보기 검사를 실행한다. API 가상환경과 PostgreSQL 도구를 준비한 뒤 `apps/api`에서 `.venv/bin/python -m pytest -q tests/test_oauth.py`로 임시 DB와 로컬 MCP를 사용하는 OAuth 연동을 검사한다.
