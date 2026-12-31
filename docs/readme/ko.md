<p align="center">
  <a href="../../README.md">English</a> ·
  <strong>한국어</strong> ·
  <a href="ja.md">日本語</a> ·
  <a href="zh-CN.md">简体中文</a> ·
  <a href="zh-TW.md">繁體中文</a> ·
  <a href="es.md">Español</a> ·
  <a href="pt-BR.md">Português (Brasil)</a> ·
  <a href="fr.md">Français</a>
</p>

<h1 align="center">
  <a href="https://crowdians.com/landing/ko"><img src="../../docs/images/crowdians.svg" alt="Crowdians" width="100%"></a>
</h1>

<p align="center">
  <strong>AI는 여러 개, 기억은 한곳에.</strong><br>
  AI와 무엇을 했고 왜 그렇게 정했는지, 내 말투로 남기는 비공개 작업 일기예요.
</p>

<p align="center">
  <strong><a href="#web">웹에서 시작하기</a></strong> ·
  <a href="https://crowdians.com/landing/ko">데모 보기</a> ·
  <a href="#mcp">AI 앱 연결</a> ·
  <a href="#local">CLI 써 보기</a> ·
  <a href="https://crowdians.com/ko/docs">가이드</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/images/crowdians-demo-ko.png">
    <img src="../../docs/images/crowdians-demo-ko.gif" alt="Claude Code가 보낸 초안을 검토함에서 확인하고 등록해요. 배송비로 검색해 문서를 열고, Codex에도 왜 장바구니를 골랐는지 물어봐요." width="100%">
  </picture>
  <br><sub>예시 데이터로 촬영한 20초 데모 · <a href="#example">기록을 글로 읽기</a></sub>
</p>

## Crowdians는 어떤 서비스인가요?

Claude와 방향을 정하고 Codex로 구현했다면, 며칠 뒤 그 이유가 궁금할 때 어느 대화부터 찾아야 할까요? Crowdians에서는 여러 AI와 함께 내린 결정을 프로젝트별로 모아 읽을 수 있어요.

기록은 내가 쓰거나 AI에게 초안을 부탁할 수 있어요. AI가 보낸 초안은 검토함에서 읽고 남길 것만 골라요. 각 AI가 읽을 수 있는 저장소도 내가 정해요.

- **기획할 때** 어떤 대안을 검토했고 왜 제외했는지 남겨요.
- **버그를 고친 뒤** AI가 실제로 바꾼 부분과 테스트한 범위, 아직 확인할 일을 구분해 둬요.
- **결정을 바꿀 때** 근거로 삼은 문서가 그사이 바뀌었어도 [당시 참고한 버전](https://crowdians.com/ko/docs/features/links)을 열어 볼 수 있어요.

<a name="example"></a>

### 배송비를 왜 장바구니에서 보여 주기로 했더라?

코드에는 배송비를 어디에 표시하는지 나와요. 상품 상세 화면을 왜 제외했는지는 지난주에 남긴 기록을 보면 알 수 있어요.

> **주문 금액 옆에 예상 배송비를 보여 주기로 했다**
>
> 인터뷰한 8명 중 5명은 결제할 때야 배송비를 알았다고 했다. 미리 보여 주려면 주문 금액을 알아야 하는데, 상품 상세 화면에서는 그 상품 하나의 가격만 알 수 있다.
>
> Claude가 장바구니에 예상 배송비를 보여 주자고 제안했다. 나는 주문 금액 옆을 골랐다. 어느 주소로 계산할지는 아직 정하지 않았다.

저장소에 등록한 기록은 내가 다시 읽을 수도 있고, 모바일 결제 화면을 만들 때 Codex에게 그 이유를 찾아 달라고 할 수도 있어요.

<a name="web"></a>

## 설치 없이 웹에서 첫 기록 남기기

1. [로그인하거나 가입한 뒤](https://crowdians.com/login) 기록을 모아 둘 [비공개 저장소를 만드세요](https://crowdians.com/repositories?create=repository). AI는 나중에 연결해도 돼요.
2. [새 문서](https://crowdians.com/repositories?create=document)에 **첫 도예 수업은 네 명만 받기로 했다**라고 제목을 붙여 보세요. 본문에 “물레가 네 대라 여섯 명을 받으면 두 명은 기다려야 한다”라고 적고 등록하세요. 직접 쓴 문서는 검토함을 거치지 않아요.
3. [‘물레’로 검색해 보세요](https://crowdians.com/search?q=%EB%AC%BC%EB%A0%88). 제목을 잊어도 본문에 적어 둔 이유로 찾을 수 있어요.

<a name="mcp"></a>

## 다른 AI 앱에서 같은 결정 이어 보기

[앱별 연결 가이드](https://crowdians.com/ko/docs/mcp)를 따라 설정하세요. 원격 MCP 서버 주소를 묻는다면 아래 주소를 입력하세요.

```text
https://mcp.crowdians.com/mcp
```

1. Crowdians에 로그인하고 저장소를 만들거나 기존 저장소를 고르세요. 기록하려면 **후보 제출**, 검색하려면 **문서 조회** 권한을 허용하세요.
2. AI에게 “주문 금액이 있어야 배송비를 계산할 수 있어서 장바구니에 보여 주기로 했어. Crowdians에 기록해 줘.”라고 해 보세요.
3. [검토함에서 초안을 확인하고](https://crowdians.com/ko/docs/review) 필요한 부분을 고친 뒤 문서로 등록하세요.
4. 같은 저장소에 연결된 새 대화에서 “배송비를 왜 장바구니에서 보여 주기로 했지? Crowdians에서 찾아 줘.”라고 물어보세요.

<details>
<summary>Codex 또는 Antigravity 플러그인 설치하기</summary>

**[Codex](../../plugins/crowdians/README.md)**

```sh
codex plugin marketplace add Crowdians/crowdians-oss
codex plugin add crowdians@crowdians
```

Codex를 다시 시작한 뒤 안내에 따라 Crowdians에 로그인하세요.

**[Antigravity](../../antigravity/crowdians/README.md)**

이 저장소를 복제한 다음 루트 폴더에서 실행하세요.

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

두 플러그인 모두 Crowdians의 원격 서버를 사용해요. 같은 MCP 서버를 직접 추가해 두었다면 연결 하나만 남겨 두세요.

</details>

<details>
<summary>검토함과 검색 결과, 로컬 CLI 화면 보기</summary>

이해를 돕기 위해 예시 데이터를 넣은 화면이에요.

<p align="center">
  <a href="../../docs/images/cr_review.jpg"><img src="../../docs/images/cr_review.jpg" width="48%" alt="간편결제 위치에 관한 초안을 검토하는 화면"></a>
  <a href="../../docs/images/cr_search.jpg"><img src="../../docs/images/cr_search.jpg" width="48%" alt="배송비 관련 문서를 검색한 결과"></a>
</p>
<p align="center">
  <a href="../../docs/images/crowdians-cli.png"><img src="../../docs/images/crowdians-cli.png" width="78%" alt="터미널에서 로컬 Markdown 초안을 찾고 읽는 모습"></a>
</p>

</details>

<a name="local"></a>

## 로그인 없이 내 컴퓨터에서 써 보기

**Node.js 22.24.0 이상**이 설치되어 있다면 빈 폴더에서 다음 명령을 실행해 보세요. 이 예시에서는 자동 기록을 켜지 않아요.

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
echo "배송비를 계산하려면 주문 금액이 필요하다." | crowdians save "장바구니에 배송비를 보여 주기로 했다"
crowdians find "배송비"
```

검색 결과에 **장바구니에 배송비를 보여 주기로 했다**가 나와요. 결과에 표시된 ID를 넣어 `crowdians show <ID>`를 실행하면 본문을 읽을 수 있어요.

다음 초안을 AI에게 맡기려면 Claude Code, Codex, Antigravity에 [프로젝트 훅을 설정하세요](https://crowdians.com/ko/docs/cli). [로컬 MCP로 연결하는 방법](../../apps/mcp/LOCAL.md)도 있어요.

## 내 기록은 어디에 남나요?

Crowdians가 대화 원문 전체를 자동으로 올리지는 않아요. 문서 유형을 추천할 때는 제출한 초안의 제목과 본문이 OpenRouter를 거쳐 외부 모델로 전달될 수 있어요. [어떤 내용이 전송되는지 확인하세요](https://crowdians.com/ko/docs/privacy).

- **로컬 초안** 본문은 `.crowdians/drafts/`에 Markdown으로, 제목과 수정 이력, 제출 상태는 `.crowdians/state.json`에 저장해요.
- **CLI에서 제출할 때** [로그인하고 저장소를 연결한 뒤](../../apps/cli/README.md#accounts-and-repositories) `crowdians submit <ID>`를 실행하면 선택한 초안과 아직 보내지 않은 수정 이력, 링크, 연결된 커밋 정보가 검토함으로 가요.
- **원격 MCP** AI 앱이 초안 본문이나 검색어처럼 도구에 입력한 내용을 Crowdians에 보내요. 초안은 검토함에 바로 도착하고, 검색할 수 있는 문서로 등록할지는 직접 결정해요.

## 함께 개선해요

어디서 막혔는지 [이슈로 알려 주세요](https://github.com/Crowdians/crowdians-oss/issues). 사용한 앱, 기대한 동작, 실제로 일어난 일을 적어 주시면 도움이 돼요. 대화 원문과 인증 정보는 빼 주세요. 보안 문제는 [비공개로 제보해 주세요](../../SECURITY.md).

코드나 번역을 고쳤다면 어떻게 확인했는지 짧게 적어 풀 리퀘스트를 보내 주세요.

저장소 루트에서 `node apps/cli/cli.mjs --help`로 명령을 살펴보거나 [개발 환경 안내](../../DEVELOPMENT.md)를 따라 실행해 보세요.

| 구성 요소 | 코드 살펴보기 |
| --- | --- |
| [CLI](../../apps/cli/README.md) | [에이전트 훅](../../apps/cli/agents.mjs) · [Markdown 파일 관리](../../apps/cli/draft-files.mjs) · [기록 테스트](../../apps/cli/test/recording.test.mjs) |
| [MCP](../../apps/mcp/README.md) | [프로젝트 경로 확인](../../apps/mcp/local.mjs) · [원격 도구](../../apps/mcp/server.mjs) |
| Web · Next.js | [검토함 동작 방식](../../apps/web/src/features/review) |
| [API](../../apps/api/README.md) · FastAPI | [동시에 바뀐 동의 설정 처리](../../apps/api/src/crowdians_api/presentation/analytics.py) · [사용량 집계](../../apps/api/src/crowdians_api/infrastructure/analytics.py) · [경곗값 테스트](../../apps/api/tests/test_plan_trial.py) |

<details>
<summary>공개 소스에는 무엇이 들어 있나요?</summary>

운영 서버 설정과 계정, 인증 정보, 사용자 데이터는 포함하지 않아요. 공개본에서는 대체 이미지와 시스템 글꼴을 쓰고 약관과 개인정보처리방침은 예시로 제공해요.

CLI와 연결 예시는 기본적으로 Crowdians 서비스에 연결돼요. 직접 운영한다면 서버 주소와 권한을 확인하고 약관, 개인정보처리방침, 운영자 정보를 알맞게 바꿔 주세요.

</details>

## 라이선스

- [AGPL-3.0-only](../../LICENSES/AGPL-3.0-only.txt) · 웹, API, 문서와 아래 예외를 제외한 자체 코드
- [Apache-2.0](../../LICENSES/Apache-2.0.txt) · CLI, MCP, 플러그인, Antigravity 및 마켓플레이스 설정

[경로별 라이선스](../../LICENSE)와 [제3자 자료](../../THIRD_PARTY.md)를 확인해 주세요. Crowdians 이름과 로고 사용 권한은 별도예요.
