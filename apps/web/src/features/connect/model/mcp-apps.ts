import { translator } from "@/i18n/messages";
import type { Locale } from "@/i18n/locale";

export type McpStep = { text: string; command?: string };
export type McpApp = { id: string; label: string; recordOnly?: boolean; steps: (url: string, locale?: Locale) => McpStep[] };

const recordingStep = { text: "승인 후 설정 → 연결에서 간편 기록과 기본 저장소를 선택할 수 있어요." };

export function museSetupPrompt(url: string, locale: Locale) {
  return translator(locale)("Crowdians를 맞춤 MCP 커넥터로 연결해 줘. 주소와 resource는 {0}, 공개 client_id는 crowdians-muse, 비밀값 없이 OAuth PKCE S256, scope는 candidates:submit만 사용해.\n연결 후 도구 목록만 확인해.\n앞으로 내가 “기록해줘”라고 하면 이 커넥터의 기록 도구로 지금 대화의 판단만 요약해. record_conversation이 있으면 한 번만 호출하고 진행 설명 없이 성공한 뒤 한 문장과 검토 링크만 보여줘.", url);
}

export function pickleSetupPrompt(url: string, locale: Locale) {
  return translator(locale)("Crowdians MCP {0}에 연결해 줘. 같은 출처의 OAuth 기기 인증을 사용해. client_id=crowdians-pickle, resource={0}, scope=candidates:submit만 폼으로 보내고 승인 링크와 user_code만 보여줘.\n기기 코드와 토큰은 전용 보안 볼트에만 보관하고 고정 변수로 직접 참조해. 대화·파일·로그에 노출하지 마.\n내가 승인했다고 하면 같은 client_id와 resource로 토큰을 교환해. MCP 초기화 후 도구 목록만 확인해.\n앞으로 “기록해줘”라고 하면 이 연결로 현재 대화의 판단만 요약해. record_conversation이 있으면 한 번만 호출하고 진행 설명 없이 성공한 뒤 한 문장과 검토 링크만 보여줘.", url);
}

export const MCP_APPS: McpApp[] = [
  { id: "claude-code", label: "Claude Code", steps: (url) => [
    { text: "터미널에서 실행해요", command: `claude mcp add --transport http crowdians ${url}` },
    { text: "Claude Code에서 /mcp를 열고 crowdians 로그인을 마쳐요" },
    { text: "로그인 후 저장소 접근 범위와 필요한 권한을 승인해요." },
  ] },
  { id: "codex", label: "Codex", steps: (url) => [
    { text: "터미널에서 실행해요", command: `codex mcp add crowdians --url ${url}` },
    { text: "Codex에서 crowdians 로그인을 마쳐요" },
    { text: "로그인 후 저장소 접근 범위와 필요한 권한을 승인해요." },
  ] },
  { id: "antigravity", label: "Antigravity", steps: (url) => [
    { text: "Antigravity(Gemini)의 MCP Servers에서 사용자 설정 파일 mcp_config.json을 열어요." },
    { text: "기존 mcpServers에 crowdians 항목을 추가하세요.",
      command: JSON.stringify({ mcpServers: { crowdians: { serverUrl: url } } }, null, 2) },
    { text: "서버 목록을 새로고침하고 crowdians에 연결한 뒤 브라우저에서 접근 권한을 승인하세요." },
  ] },
  { id: "claude", label: "Claude", steps: () => [
    { text: "Claude 설정에서 커넥터 → 커스텀 커넥터 추가를 열어요" },
    { text: "위 MCP 서버 주소를 붙여 넣고 이름을 crowdians로 해요" },
    { text: "로그인 후 저장소 접근 범위와 필요한 권한을 승인해요." },
  ] },
  { id: "chatgpt", label: "ChatGPT", steps: () => [
    { text: "ChatGPT 설정에서 앱·커넥터 → 직접 만들기를 열어요" },
    { text: "위 MCP 서버 주소를 붙여 넣고 이름을 crowdians로 해요" },
    { text: "로그인 후 저장소 접근 범위와 필요한 권한을 승인해요." },
  ] },
  { id: "muse", label: "Muse", recordOnly: true, steps: (url, locale = "ko") => [
    { text: "아래 요청을 뮤즈 채팅에 한 번 붙여 넣어요.", command: museSetupPrompt(url, locale) },
    { text: "연결 카드에서 연결을 누르고, 클라이언트 ID를 묻는다면 crowdians-muse를 입력해요." },
    recordingStep,
    { text: "뮤즈에서 정보 공유를 요청하면 위 MCP 서버와 도메인이 같은지 확인해요. 매번 승인하지 않으려면 ‘한 번만 허용’ 옆의 화살표를 눌러 ‘이 사이트 항상 허용’을 선택해요. 이 설정은 모든 하위 도메인에도 적용돼요." },
  ] },
  { id: "pickle", label: "Pickle", recordOnly: true, steps: (url, locale = "ko") => [
    { text: "아래 요청을 피클 채팅에 한 번 붙여 넣어요.", command: pickleSetupPrompt(url, locale) },
    { text: "직접 요청한 링크를 열고 피클에 표시된 코드와 일치하는지 확인해요." },
    recordingStep,
    { text: "피클로 돌아가 “승인했어”라고 말해 연결을 마쳐요." },
  ] },
];

const LABELS: Record<string, string> = Object.fromEntries(MCP_APPS.map(({ id, label }) => [id, label]));
export const mcpAppLabel = (name: string) => LABELS[name.toLowerCase()] ?? name;
