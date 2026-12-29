# 데스크톱에서 기록 위치 선택하기

macOS·Linux에서 Node.js 24.24.0 이상을 사용하세요. 아래 명령은 연결 설정 도구만 설치합니다. 로컬에 기록하려면 Crowdians CLI도 설치하고 대상 프로젝트에서 초기화하세요.

```sh
npm install -g @crowdians/mcp@1.0.0
```

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
```

## 어떤 설정이 만들어지나요?

- PATH에 Crowdians CLI가 있고 프로젝트가 초기화돼 있으면 로컬 stdio 서버를 사용합니다. 로그인 없이도 CLI와 같은 보관함에 Markdown 후보를 저장합니다.
- CLI와 보관함이 모두 없으면 원격 MCP 주소를 출력합니다. 앱에서 로그인하고 저장소와 후보 제출을 승인하면 서버 검토함으로 보냅니다.
- CLI가 있지만 프로젝트가 초기화되지 않았다면 대상 프로젝트에서 `crowdians init --no-agent`를 실행하세요. 기존 자동 기록 설정은 그대로 사용할 수 있습니다.
- 기존 보관함만 있거나 CLI 실행 파일이 손상된 경우 설정을 중단합니다. 로컬 기록 중 오류가 나도 원격으로 재시도하지 않습니다.

## 프로젝트별 설정

기록할 프로젝트에서 실행하세요. 설정 생성 명령은 앱 설정을 직접 변경하지 않습니다.

```sh
crowdians-mcp --json
```

`command`와 `args`가 보이면 로컬, `url`이 보이면 원격입니다. 대상 앱에서 같은 이름의 기존 연결과 중복 등록하지 마세요. 로컬은 프로젝트가 고정되므로 여러 프로젝트에 공통으로 쓰는 전역 설정에 넣지 마세요. 절대 경로가 포함된 설정을 공유하거나 Git에 커밋하지 마세요.

### Claude Code

로컬 설정이 출력되면 아래 명령으로 이 프로젝트에서만 등록할 수 있습니다.

```sh
CONFIG=$(crowdians-mcp --json | node -pe 'JSON.stringify(JSON.parse(require("fs").readFileSync(0,"utf8")).mcpServers.crowdians)')
claude mcp add-json -s local crowdians "$CONFIG"
claude mcp get crowdians
```

원격 설정이 출력되면 대신 등록 명령을 실행하세요.

```sh
claude mcp add --scope local --transport http crowdians https://mcp.crowdians.com/mcp
```

### Codex

```sh
crowdians-mcp --codex
```

출력된 표를 신뢰한 대상 프로젝트의 `.codex/config.toml`에 반영합니다. 기존 `[mcp_servers.crowdians]`가 있으면 한 설정만 유지하세요. 다른 프로젝트에도 적용되는 사용자 전역 연결이 있으면 먼저 충돌 여부를 확인하세요.

## 기록 확인

앱을 다시 시작한 뒤 결정을 대화하고 “기록해줘”라고 요청하세요. 로컬 도구는 현재 프로젝트에서 명시적으로 요청한 요약만 저장합니다. 앱 자체의 대화 처리와 별개로 이 도구는 Crowdians 서버에 전송하지 않습니다. `crowdians list --unsent`로 확인하고 원할 때만 `crowdians submit <ID>`로 제출하세요. 여러 후보를 순서대로 저장하다 오류가 나면 일부가 저장되어 있을 수 있으므로 목록을 먼저 확인하세요.

설정 생성 시점의 선택은 그대로 유지됩니다. CLI를 나중에 설치하거나 경로가 바뀌면 설정을 다시 생성하세요. 모바일·웹에서 등록한 원격 URL과 공식 Registry를 통해 연결한 원격 서버는 PC의 CLI를 감지하지 않습니다.
