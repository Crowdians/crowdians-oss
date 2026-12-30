import { museSetupPrompt, pickleSetupPrompt } from "../connect/model/mcp-apps";
import { projectDecisionsPrompt, webChatSummaryPrompt } from "./existing-project-prompts";
import type { Locale } from "@/i18n/locale";

type Copy = Record<Locale, string>;
type Link = { href: string; label: Copy; app?: { icon: string; method: string } };
type Block =
  | { kind: "p"; text: Copy }
  | { kind: "code"; text: Copy }
  | { kind: "setup" }
  | { kind: "claude-connect" }
  | { kind: "step"; title: Copy; description: Copy; links: Link[]; number: number }
  | { kind: "row"; label: Copy; text: Copy }
  | { kind: "link"; link: Link };

export type Guide = {
  title: Copy;
  slug: string;
  group?: Copy;
  intro: Copy;
  sections: { id: string; heading: Copy; blocks: Block[] }[];
};

const features = { ko: "주요 기능", en: "Features" };

export const guides: Guide[] = [
  {
    slug: "",
    title: { ko: "시작하기", en: "Get started" },
    intro: { ko: "웹에서 바로 첫 문서를 쓰거나, AI를 연결해 대화 속 결정을 기록해 보세요.", en: "Write your first document on the web, or connect an AI tool to capture decisions from your conversations." },
    sections: [
      {
        id: "web",
        heading: { ko: "도구 연결 없이 웹에서 바로 첫 문서 작성하기", en: "Write your first document on the web, no tools required" },
        blocks: [
          { kind: "p", text: { ko: "설치나 AI 연결 없이 브라우저만으로 시작할 수 있어요. AI는 나중에 연결해도 돼요.", en: "All you need is your browser. You can connect an AI tool later." } },
          { kind: "step", number: 1, title: { ko: "계정 만들기", en: "Create an account" },
            description: { ko: "Crowdians에 가입하고 프로필을 완성하세요.", en: "Sign up for Crowdians and complete your profile." },
            links: [{ href: "/signup", label: { ko: "가입하기", en: "Sign up" } }] },
          { kind: "step", number: 2, title: { ko: "저장소 만들기", en: "Create a repository" },
            description: { ko: "문서를 모아 둘 저장소를 하나 만드세요.", en: "Create a repository to keep your documents in." },
            links: [{ href: "/repositories?create=repository", label: { ko: "저장소 만들기", en: "Create a repository" } }] },
          { kind: "step", number: 3, title: { ko: "문서 쓰고 등록하기", en: "Write and add a document" },
            description: { ko: "저장소를 고르고 제목과 본문을 쓴 뒤 ‘등록’을 누르세요. 검토함을 거치지 않고 바로 문서가 돼요.", en: "Choose a repository, write a title and text, then add the document. It skips the inbox and is saved right away." },
            links: [{ href: "/repositories?create=document", label: { ko: "새 문서 쓰기", en: "Write a document" } }] },
        ],
      },
      {
        id: "first",
        heading: { ko: "AI를 연결해 첫 문서 만들기", en: "Create your first document with an AI tool" },
        blocks: [
          { kind: "step", number: 1, title: { ko: "계정 만들기", en: "Create an account" },
            description: { ko: "Crowdians에 가입하고 프로필을 완성하세요.", en: "Sign up for Crowdians and complete your profile." },
            links: [{ href: "/signup", label: { ko: "가입하기", en: "Sign up" } }] },
          { kind: "step", number: 2, title: { ko: "저장소 만들기 (선택)", en: "Create a repository (optional)" },
            description: { ko: "저장소는 AI를 연결한 후에 만들어도 돼요.", en: "You can connect first and create a repository later." },
            links: [{ href: "/repositories", label: { ko: "저장소 만들기", en: "Create a repository" } }] },
          { kind: "step", number: 3, title: { ko: "AI 연결하기", en: "Connect an AI tool" },
            description: { ko: "터미널에서 일하면 CLI를, 대화 앱에서는 원격 MCP를 선택하세요.", en: "Use the CLI in your terminal or remote MCP in a chat app." },
            links: [{ href: "/docs/cli", label: { ko: "CLI 가이드", en: "CLI guide" } }, { href: "/docs/mcp", label: { ko: "MCP 연결", en: "Connect via MCP" } }] },
          { kind: "step", number: 4, title: { ko: "대화에서 기록 남기기", en: "Capture a decision" },
            description: { ko: "“배송비를 미리 보여 주기로 한 이유를 Crowdians에 기록해 줘.”", en: "Ask “Record why we chose to show shipping early in Crowdians.”" },
            links: [{ href: "/docs/cli#submit", label: { ko: "후보 제출 방법", en: "Submit a draft" } }] },
          { kind: "step", number: 5, title: { ko: "검토함에서 등록하기", en: "Add the draft to your documents" },
            description: { ko: "제목과 본문을 확인하고 문서 유형을 고른 뒤 등록하세요.", en: "Check the title and text in your inbox, choose a type and add the document." },
            links: [{ href: "/docs/review#add", label: { ko: "검토함과 문서", en: "Inbox and documents" } }] },
          { kind: "step", number: 6, title: { ko: "다시 찾아 쓰기", en: "Find it again" },
            description: { ko: "웹에서 ‘배송비’를 검색하거나 연결한 AI에게 같은 저장소에서 찾아 달라고 하세요.", en: "Search for “shipping” on the web or ask a connected AI to look in the same repository." },
            links: [{ href: "/docs/review#search", label: { ko: "문서 검색", en: "Search documents" } }] },
        ],
      },
      {
        id: "setup",
        heading: { ko: "설치 프롬프트", en: "Setup prompt" },
        blocks: [
          { kind: "p", text: { ko: "사용 중인 AI에 붙여넣고 프로젝트 경로와 설치할 항목을 확인하세요. 로그인 없이 .crowdians 폴더에 기록할 수 있어요. 웹 저장소 연결과 제출은 나중에 직접 선택하세요.", en: "Paste this into your AI agent and confirm the project and setup changes. Record locally in .crowdians without signing in. Choose when to link a web repository or submit drafts." } },
          { kind: "setup" },
        ],
      },
      {
        id: "permissions",
        heading: { ko: "기록과 권한", en: "Records and access" },
        blocks: [
          { kind: "p", text: { ko: "CLI 후보는 내 기기에 먼저 남아요. 원격 MCP는 앱에서 기록을 요청하면 검토함에 도착해요.", en: "CLI drafts start on your device. With remote MCP, ask your app to record a draft directly in your inbox." } },
          { kind: "link", link: { href: "/docs/privacy", label: { ko: "개인정보와 권한", en: "Privacy and access" } } },
        ],
      },
    ],
  },
  {
    slug: "features/repositories",
    group: features,
    title: { ko: "저장소와 비공개 문서", en: "Repositories and private documents" },
    intro: { ko: "프로젝트나 주제별로 비공개 저장소를 만들어 문서를 관리하고, 웹에서 바로 작성·수정할 수 있어요.", en: "Organize documents in private repositories by project or topic, and write or update them directly on the web." },
    sections: [
      {
        id: "private",
        heading: { ko: "비공개 저장소와 접근 제어", en: "Private repositories and access control" },
        blocks: [
          { kind: "p", text: { ko: "저장소에 등록한 문서는 다른 사용자에게 공개되지 않아요. 프로젝트 단위로 저장소를 나누어 두면 검색과 AI 연결 범위를 깔끔하게 분리할 수 있어요.", en: "Documents added to a repository stay private and are never visible to other users. Separating repositories by project keeps search and AI access cleanly scoped." } },
          { kind: "row", label: { ko: "비공개 저장소", en: "Private repositories" }, text: { ko: "프로젝트나 주제별로 문서를 분리해 보관하고, AI를 연결할 때도 접근할 저장소를 직접 고를 수 있어요.", en: "Keep documents separated by project and choose exactly which repositories each AI tool can access." } },
        ],
      },
      {
        id: "web-edit",
        heading: { ko: "웹 직접 작성과 수정 이력", en: "Direct web editing and revision history" },
        blocks: [
          { kind: "p", text: { ko: "AI를 연결하지 않아도 웹에서 바로 문서를 작성하고 수정할 수 있어요. 문서를 고칠 때마다 새 수정본이 쌓여 이전 내용을 언제든 다시 확인할 수 있어요.", en: "You can write and edit documents directly on the web without connecting an AI tool. Every edit saves a new revision so you can trace how decisions evolved." } },
          { kind: "row", label: { ko: "웹 직접 작성", en: "Direct web editing" }, text: { ko: "검토함을 거치지 않고 웹에서 제목, 본문, 유형을 입력해 바로 문서로 등록해요.", en: "Skip the inbox and add documents straight from the web editor with a title, body, and type." } },
          { kind: "row", label: { ko: "수정 이력", en: "Revision history" }, text: { ko: "문서를 수정할 때마다 이전 수정본이 남아 결정이 바뀐 시점과 맥락을 확인할 수 있어요.", en: "Previous revisions are preserved on every update so you can inspect earlier wording and context." } },
          { kind: "link", link: { href: "/docs#web", label: { ko: "웹에서 첫 문서 작성하기", en: "Write your first document on the web" } } },
        ],
      },
    ],
  },
  {
    slug: "features/capture",
    group: features,
    title: { ko: "로컬 기록과 자동 기록 모드", en: "Local capture and automatic recording modes" },
    intro: { ko: "대화 중 확정된 결정을 먼저 내 기기에 후보로 저장하고, 확인한 내용만 선택해 검토함으로 보내세요.", en: "Save confirmed decisions as local drafts on your device first, and send only what you review to your inbox." },
    sections: [
      {
        id: "local-first",
        heading: { ko: "내 기기에 먼저 저장", en: "Stored on your device first" },
        blocks: [
          { kind: "p", text: { ko: "CLI를 프로젝트에 연결하면 대화 중 확정된 결정과 검증 결과를 먼저 내 기기에 후보로 저장해요. 대화 원문 전체를 서버로 자동 전송하지 않고, 확인한 후보만 선택해 검토함으로 보낼 수 있어요.", en: "With the CLI linked to a project, confirmed decisions and verified results are saved as local drafts on your device first. Full transcripts are never uploaded automatically—only the drafts you review and submit go to your inbox." } },
        ],
      },
      {
        id: "modes",
        heading: { ko: "자동 기록 모드 (auto · suggest · off)", en: "Recording modes (auto, suggest, off)" },
        blocks: [
          { kind: "row", label: { ko: "auto (기본)", en: "auto (default)" }, text: { ko: "지금 대화하는 AI가 답변 전에 확정된 결정과 근거를 로컬 후보로 정리해요. 검토함 제출은 직접 요청할 때만 실행돼요.", en: "Your current AI agent saves confirmed decisions and reasoning locally before replying. Submission still requires your explicit request." } },
          { kind: "row", label: { ko: "suggest", en: "suggest" }, text: { ko: "대화가 3회 쌓이거나 Git 상태가 바뀔 때 기록을 제안하는 알림만 보내요.", en: "Sends a lightweight reminder after three user turns or a Git change without writing drafts automatically." } },
          { kind: "row", label: { ko: "off", en: "off" }, text: { ko: "자동 기록과 알림을 끄고, 필요할 때만 직접 기록을 요청해요.", en: "Turns off automatic recording and reminders so drafts are created only when you ask." } },
          { kind: "link", link: { href: "/docs/cli#hooks", label: { ko: "CLI 자동 기록 설정 보기", en: "Configure CLI automatic recording" } } },
        ],
      },
    ],
  },
  {
    slug: "features/inbox",
    group: features,
    title: { ko: "검토함과 문서 유형 추천", en: "Review inbox and document type suggestions" },
    intro: { ko: "AI가 보낸 후보를 검토함에서 확인하고, 6가지 문서 유형 중 알맞은 유형을 골라 등록하세요.", en: "Review drafts submitted by AI in your inbox and choose from six document types before adding them." },
    sections: [
      {
        id: "review-flow",
        heading: { ko: "검토 후 단건 또는 묶음 등록", en: "Review and add one or a batch" },
        blocks: [
          { kind: "p", text: { ko: "CLI나 원격 MCP로 제출한 후보는 바로 문서가 되지 않고 검토함에 도착해요. 제목과 본문을 확인하고 필요한 수정까지 마친 뒤, 한 건씩 등록하거나 여러 후보를 한 번에 등록할 수 있어요.", en: "Drafts submitted from the CLI or remote MCP land in your review inbox first. Review or edit the title and text, then add a single draft or add a batch together." } },
        ],
      },
      {
        id: "doc-types",
        heading: { ko: "6가지 문서 유형과 추천", en: "Six document types and suggestions" },
        blocks: [
          { kind: "p", text: { ko: "후보를 열면 분류 모델이 본문에 맞는 문서 유형을 추천해 줘요. 추천은 참고용이며 6가지 유형 중 원하는 유형으로 직접 바꿀 수 있어요.", en: "When you open a draft, a classification model suggests a document type for reference. You can switch to any of the six types before adding it." } },
          { kind: "row", label: { ko: "문제", en: "Problem" }, text: { ko: "해결해야 할 상황이나 이슈를 정리해요.", en: "Capture an issue or situation that needs solving." } },
          { kind: "row", label: { ko: "질문", en: "Question" }, text: { ko: "확인이 필요하거나 아직 열려 있는 쟁점을 남겨요.", en: "Track open questions that still need answers." } },
          { kind: "row", label: { ko: "근거", en: "Evidence" }, text: { ko: "인터뷰, 지표, 실험처럼 판단의 바탕이 된 자료를 기록해요.", en: "Record interviews, metrics, or test findings that inform a choice." } },
          { kind: "row", label: { ko: "제안", en: "Proposal" }, text: { ko: "검토 중인 대안과 접근 방식을 정리해요.", en: "Document options and approaches under consideration." } },
          { kind: "row", label: { ko: "결정", en: "Decision" }, text: { ko: "최종 선택한 방향과 그렇게 정한 이유를 남겨요.", en: "Record what was agreed and why." } },
          { kind: "row", label: { ko: "결과", en: "Result" }, text: { ko: "실행 후 확인한 변화와 회고를 기록해요.", en: "Log observed outcomes and follow-up learnings." } },
          { kind: "link", link: { href: "/docs/review#types", label: { ko: "검토함과 문서 등록 자세히 보기", en: "Learn more about inbox and documents" } } },
        ],
      },
    ],
  },
  {
    slug: "features/links",
    group: features,
    title: { ko: "문서 연결, 백링크, 수정본 검색", en: "Links, backlinks, and revision search" },
    intro: { ko: "결정과 근거를 수정본 단위로 연결해 두고, 시간이 지나도 맥락과 과거 기록을 다시 찾아보세요.", en: "Connect decisions to specific revisions of their supporting evidence and search past revisions anytime." },
    sections: [
      {
        id: "references",
        heading: { ko: "참고 문서와 백링크", en: "References and backlinks" },
        blocks: [
          { kind: "p", text: { ko: "결정 문서에 근거가 된 문서나 참고 자료를 링크로 연결할 수 있어요. 링크는 특정 수정본을 기준으로 연결되므로, 나중에 원문이 바뀌어도 결정 당시 참고했던 맥락이 그대로 남아요.", en: "Connect decisions to the evidence and references behind them. Links point to a specific revision, preserving the exact context you relied on even if the source changes later." } },
          { kind: "row", label: { ko: "참고 문서", en: "References" }, text: { ko: "현재 문서가 근거로 삼은 다른 문서와 수정본을 한눈에 확인해요.", en: "See every source document and revision cited by the current document." } },
          { kind: "row", label: { ko: "백링크", en: "Backlinks" }, text: { ko: "이 문서가 어떤 결정이나 후속 문서에 영향을 주었는지 역으로 추적해요.", en: "Trace which later decisions and documents reference this one." } },
        ],
      },
      {
        id: "revision-search",
        heading: { ko: "지난 수정본 검색", en: "Past revision search" },
        blocks: [
          { kind: "p", text: { ko: "최신 문서뿐 아니라 과거 수정본에 남아 있던 기준이나 표현도 웹 검색에서 바로 찾을 수 있어요.", en: "Search not only the latest documents, but also earlier criteria and wording preserved in past revisions." } },
          { kind: "row", label: { ko: "지난 수정본 포함", en: "Include past revisions" }, text: { ko: "웹 검색에서 ‘지난 수정본 포함’을 켜면 과거 기준이나 변경 전 내용까지 찾아볼 수 있어요.", en: "Turn on “Include past revisions” in web search to find earlier criteria or pre-change text." } },
          { kind: "link", link: { href: "/docs/review#links", label: { ko: "근거와 백링크 연결 방법", en: "How references and backlinks work" } } },
        ],
      },
    ],
  },
  {
    slug: "features/ai",
    group: features,
    title: { ko: "AI 도구 연결 (CLI · 원격 MCP)", en: "Connect AI tools via CLI or remote MCP" },
    intro: { ko: "쌓아 둔 문서를 Claude, Codex, Antigravity, Cursor 등 연결된 AI에서 다시 검색하고 읽어 오세요.", en: "Search and read your saved documents from Claude, Codex, Antigravity, Cursor, and other connected AI tools." },
    sections: [
      {
        id: "compare",
        heading: { ko: "CLI와 원격 MCP 비교", en: "CLI vs. Remote MCP" },
        blocks: [
          { kind: "p", text: { ko: "작업 환경에 따라 CLI와 원격 MCP 중 편한 방식을 선택하거나 함께 쓸 수 있어요. 어떤 방식을 쓰더라도 같은 저장소의 문서를 검색하고 이어서 활용할 수 있어요.", en: "Use the CLI, remote MCP, or both depending on where you work. Either way, connected tools share access to the same repositories." } },
          { kind: "row", label: { ko: "CLI", en: "CLI" }, text: { ko: "터미널과 에디터 작업에 맞아요. 프로젝트별 로컬 후보 관리, 자동 기록 훅, 커밋 연결, 일괄 제출, 문서 검색·읽기를 지원해요.", en: "Built for terminal and editor workflows with per-project local drafts, automatic recording hooks, commit links, batch submission, and document search and read." } },
          { kind: "row", label: { ko: "원격 MCP", en: "Remote MCP" }, text: { ko: "별도 설치 없이 대화 앱에서 서버 주소만 연결해요. OAuth로 저장소와 권한을 승인하고 대화 중 문서 검색·읽기와 후보 미리보기·제출을 바로 실행해요.", en: "Connects to chat apps with just a server URL and OAuth approval—no local install required—to search, read, preview, and submit drafts." } },
        ],
      },
      {
        id: "connect",
        heading: { ko: "환경에 맞는 연결 시작하기", en: "Get started with your workflow" },
        blocks: [
          { kind: "p", text: { ko: "터미널 중심 작업이라면 CLI 가이드를, 대화 앱 중심이라면 MCP 연결 가이드를 따라 설정해 보세요.", en: "Follow the CLI guide for terminal workflows or the MCP guide for chat apps." } },
          { kind: "link", link: { href: "/docs/cli", label: { ko: "CLI 가이드 보기", en: "Read the CLI guide" } } },
          { kind: "link", link: { href: "/docs/mcp", label: { ko: "MCP 연결 방법 보기", en: "See how to connect via MCP" } } },
        ],
      },
    ],
  },
  {
    slug: "cli",
    title: { ko: "CLI", en: "CLI" },
    intro: { ko: "프로젝트 폴더에서 결정을 기록하고, 필요한 후보만 검토함으로 보내세요.", en: "Capture decisions from your project folder and send selected drafts to your inbox." },
    sections: [
      {
        id: "install",
        heading: { ko: "설치", en: "Install" },
        blocks: [
          { kind: "p", text: { ko: "Node.js 22.24.0 이상과 npm이 필요해요. 터미널에서 설치하세요.", en: "You need Node.js 22.24.0 or later and npm. Install the CLI from your terminal." } },
          { kind: "code", text: { ko: "npm install -g @crowdians/cli", en: "npm install -g @crowdians/cli" } },
        ],
      },
      {
        id: "login",
        heading: { ko: "로그인과 프로젝트 연결", en: "Sign in and connect a project" },
        blocks: [
          { kind: "p", text: { ko: "로컬 기록만 할 때는 로그인이 필요 없어요. 웹에 연결할 때 CLI 0.1.2부터는 기존 권한을 먼저 확인해요. 계정이나 권한을 바꾸려면 crowdians login --reauthorize를 실행하세요.", en: "Local recording needs no sign-in. Starting with CLI 0.1.2, login checks existing access first. Run crowdians login --reauthorize to switch accounts or change permissions." } },
          { kind: "p", text: { ko: "승인이 필요하면 웹에 로그인한 브라우저 프로필에서 같은 사이트를 여세요. 로그인 상태면 바로 승인 화면이 나와요. 브라우저가 열리지 않으면 같은 컴퓨터에서 터미널 링크를 열고 10분 안에 계정과 권한을 확인하세요.", en: "If approval is needed, use the same site and browser profile you signed in with to go directly to approval. If the browser stays closed, open the terminal link on the same computer and review the account and access within ten minutes." } },
          { kind: "code", text: { ko: "crowdians login", en: "crowdians login" } },
          { kind: "p", text: { ko: "SSH에서 새 승인이 필요하거나 crowdians login --device-code를 실행하면 터미널에 링크와 8자리 코드가 나와요. 다른 기기에서도 링크를 열 수 있어요. 웹에 코드를 입력하고 계속을 누른 뒤 권한을 승인하세요. 다른 사람이 보낸 코드는 입력하지 마세요.", en: "When SSH sign-in needs approval or with crowdians login --device-code, the terminal shows a link and an 8-character code. You can open the link on another device. Enter the code in your browser, select Continue and review the permissions before approving. Never enter a code someone else sent you." } },
          { kind: "p", text: { ko: "프로젝트마다 한 번 init을 실행해 로컬 공간을 만들고 저장소와 에이전트를 선택하세요. 로그인 없이도 로컬 기록이 가능해요.", en: "Run init once per project to create local storage and choose a repository and agents. You can work locally without signing in." } },
          { kind: "code", text: { ko: "crowdians init", en: "crowdians init" } },
          { kind: "p", text: { ko: "목록에서 번호를 고르세요. 생성 권한이 있으면 n을 누르고 이름을 다시 입력해 비공개 저장소를 만드세요. 권한이 없으면 웹에서 만들고 접근 범위를 확인하세요.", en: "Choose a number. With creation access, enter n and repeat the name to create a private repository. Otherwise, create one on the web and check the access you granted." } },
          { kind: "p", text: { ko: "crowdians link --show로 현재 연결을 확인하세요. 저장소 변경은 crowdians link로 할 수 있어요. 비대화형 환경에서는 link 뒤에 저장소 UUID를 지정하세요.", en: "Run crowdians link --show to check the current link. Use crowdians link to switch repositories. In non-interactive mode, provide the repository UUID after link." } },
        ],
      },
      {
        id: "hooks",
        heading: { ko: "자동 기록 켜기", en: "Enable automatic recording" },
        blocks: [
          { kind: "p", text: { ko: "crowdians init에서 번호를 입력해 여러 훅을 켜거나 끄고 Enter로 확정하세요. 다시 실행하면 기존 선택을 바꿀 수 있어요.", en: "In crowdians init, enter numbers to toggle multiple hooks and press Enter to confirm. Run it again to change your selection." } },
          { kind: "p", text: { ko: "Codex와 Claude Code에서 프로젝트 신뢰 여부를 확인하세요. Codex 훅을 선택했다면 Hooks를 켜고 /hooks에서 이 프로젝트의 crowdians hook codex 항목(UserPromptSubmit, Stop)을 검토하세요. 신뢰하는 명령만 승인하고 새 세션에서 다시 확인하세요.", en: "Check project trust in Codex and Claude Code. If you selected Codex hooks, enable Hooks and review this project’s crowdians hook codex entries (UserPromptSubmit and Stop) in /hooks. Approve only commands you trust and check again in a new session." } },
          { kind: "p", text: { ko: "crowdians --version으로 버전을 확인하세요. CLI 0.1.4 미만에서는 자동 검사를 건너뛰고 /hooks에서 직접 확인하세요. 업데이트는 선택 사항이에요. 0.1.4 이상에서는 crowdians doctor --check-codex --json으로 확인할 수 있어요. not_loaded이면 Hooks 설정과 프로젝트 신뢰 여부를 확인하고 프로젝트를 다시 여세요. needs_review이면 /hooks에서 명령을 검토하세요. 변경 후 새 세션에서 다시 검사하세요.", en: "Check crowdians --version. Below CLI 0.1.4, skip the automatic check and use /hooks manually. Updating is optional. On 0.1.4 or later, run crowdians doctor --check-codex --json. For not_loaded, check Hooks settings and project trust, then reopen the project. For needs_review, review the commands in /hooks. After changes, rerun the check in a new session." } },
          { kind: "p", text: { ko: "기본 모드인 auto에서는 지금 대화하는 AI가 답변 전에 확정된 결정과 검증한 결과를 로컬에 기록해요. Crowdians가 별도로 AI를 호출하거나 검토함에 자동 제출하지 않아요. 에이전트에 따라 도구 실행 내역이나 권한 요청이 보일 수 있어요.", en: "In auto mode, the default, your current agent can save confirmed decisions and verified results locally before replying. Crowdians never starts a separate AI call or submits automatically. Your agent may show tool activity or approval prompts." } },
          { kind: "p", text: { ko: "suggest는 사용자 입력이 3회 쌓이거나 Git 상태가 바뀔 때 알림만 보내요. 같은 대화에서는 10분에 한 번, 같은 작업 폴더에서는 한 시간에 최대 3번이에요. off를 선택하면 알림도 꺼져요. 어떤 모드에서든 직접 기록을 요청할 수 있어요.", en: "suggest only sends a reminder after three user turns or a Git change, at most once every ten minutes per session and three times per rolling hour per worktree. off disables prompts. You can request a save in any mode." } },
          { kind: "p", text: { ko: "CLI를 업데이트했다면 각 작업 폴더에서 crowdians doctor로 훅과 스킬을 확인하세요. 이전에 설정한 에이전트는 crowdians agent add 뒤에 codex, claude 또는 antigravity를 붙여 갱신하세요. 직접 편집한 스킬은 그대로 유지돼요.", en: "After updating the CLI, check hooks and skills with crowdians doctor in each worktree. Refresh each enabled agent with crowdians agent add followed by codex, claude or antigravity. Custom skills are preserved." } },
          { kind: "code", text: { ko: "crowdians mode\ncrowdians mode suggest", en: "crowdians mode\ncrowdians mode suggest" } },
        ],
      },
      {
        id: "existing-project",
        heading: { ko: "이미 진행 중인 프로젝트에서 시작하기", en: "Starting from an existing project" },
        blocks: [
          { kind: "p", text: { ko: "이 단계는 건너뛰고 오늘부터 기록을 시작해도 돼요. 이미 진행하던 프로젝트 내용을 한 번에 정리하려면 에이전트를 선택해 crowdians init을 마치세요. 이미 설정했다면 crowdians agent add <에이전트>로 스킬을 갱신한 뒤 프로젝트 폴더에서 AI에게 이렇게 요청하세요.", en: "You can skip this and start recording new decisions today. If you’re new to Crowdians, select an agent during crowdians init. If you’ve already set one up, refresh its skills with crowdians agent add <agent>. To capture past decisions, ask your coding agent in the project folder:" } },
          { kind: "code", text: projectDecisionsPrompt },
          { kind: "p", text: { ko: "예전에 ChatGPT나 Claude 웹에서 논의한 내용도 담고 싶다면 먼저 해당 대화에서 아래와 같이 요청하세요. 대화 전체를 내보낼 필요 없이 요약만 위 요청과 함께 붙여 넣으면 돼요.", en: "If you discussed the project in ChatGPT or Claude on the web, you can ask that chat for a summary first. Paste only the summary alongside the request above. No chat export is needed." } },
          { kind: "code", text: webChatSummaryPrompt },
        ],
      },
      {
        id: "drafts",
        heading: { ko: "로컬 후보 관리", en: "Manage local drafts" },
        blocks: [
          { kind: "p", text: { ko: "본문을 Markdown 파일로 준비하세요. save 결과의 id가 후보 ID이고 head_id는 최신 수정본 ID예요. 다른 후보를 참고했다면 --link 뒤에 해당 후보 ID를 넣으세요.", en: "Prepare a Markdown file. The save response includes id for the draft and head_id for its latest revision. To reference another draft, add --link followed by its ID." } },
          { kind: "code", text: { ko: "crowdians save \"장바구니 배송비 표시\" < decision.md", en: "crowdians save \"장바구니 배송비 표시\" < decision.md" } },
          { kind: "p", text: { ko: "list는 로컬 목록을 보여 줘요. --unsent로 미제출 후보를 찾고 --sync로 서버 상태를 갱신하세요. 아래 ID 자리에는 실제 UUID 또는 중복되지 않는 앞 8자를 넣으세요.", en: "Use list for local drafts, --unsent for unsent drafts and --sync to refresh statuses. Replace each ID below with a UUID or its unique first eight characters." } },
          { kind: "code", text: { ko: "crowdians list --unsent\ncrowdians list --sync", en: "crowdians list --unsent\ncrowdians list --sync" } },
          { kind: "p", text: { ko: "find로 최신 제목과 본문에서 입력한 단어가 모두 들어간 기록을 찾아보세요. 단어 순서와 대소문자는 상관없어요.", en: "Use find to match all words across the latest title and body in any order, regardless of case." } },
          { kind: "code", text: { ko: "crowdians find 배송비 결정", en: "crowdians find shipping decision" } },
          { kind: "p", text: { ko: "show로 본문과 수정본을 확인하세요. discard는 버릴 로컬 초안에만 실행하세요. 터미널에서는 삭제 전에 한 번 더 확인해요.", en: "Use show to inspect the text and revisions. Only use discard for a local draft you want to remove. In a terminal, it asks you to confirm first." } },
          { kind: "code", text: { ko: "crowdians show <id>", en: "crowdians show <id>" } },
          { kind: "code", text: { ko: "crowdians discard <id>", en: "crowdians discard <id>" } },
        ],
      },
      {
        id: "submit",
        heading: { ko: "검토함으로 제출", en: "Submit drafts" },
        blocks: [
          { kind: "p", text: { ko: "저장소와 내용을 확인하고 y를 입력하세요. 기본값은 취소예요. 연결된 미제출 후보는 함께 보내세요. 한 묶음은 최대 10건, 합계 64 KiB까지예요.", en: "Check the repository and contents, then type y to confirm. The default cancels. Submit linked unsent drafts together. A batch can contain up to ten drafts totaling 64 KiB." } },
          { kind: "code", text: { ko: "crowdians submit <id>", en: "crowdians submit <id>" } },
          { kind: "code", text: { ko: "crowdians submit <id1> <id2>", en: "crowdians submit <id1> <id2>" } },
          { kind: "p", text: { ko: "미제출 후보 전체를 보낼 때만 --all을 사용하세요.", en: "Use --all only to send every unsent draft." } },
          { kind: "code", text: { ko: "crowdians submit --all", en: "crowdians submit --all" } },
          { kind: "p", text: { ko: "묶음 제출 결과를 받지 못했다면 --retry로 같은 묶음을 다시 보내세요. 단건은 같은 후보 ID를 사용하세요.", en: "Use --retry if you didn’t receive the result of a batch submission. For a single draft, submit the same ID again." } },
          { kind: "code", text: { ko: "crowdians submit --retry", en: "crowdians submit --retry" } },
          { kind: "p", text: { ko: "비대화형 환경은 제출할 내용을 먼저 확인한 경우에만 --yes를 붙이세요. --json은 출력 형식만 바꿔요.", en: "In non-interactive environments, add --yes only after reviewing and approving the contents. --json changes the output format only." } },
          { kind: "code", text: { ko: "crowdians submit <id> --yes", en: "crowdians submit <id> --yes" } },
          { kind: "p", text: { ko: "‘제출 완료’가 표시되면 검토함 링크를 열고 문서로 등록하세요.", en: "After submission, follow the inbox link to review and add the documents." } },
          { kind: "link", link: { href: "/docs/review#add", label: { ko: "검토함에서 등록하기", en: "Add documents from the inbox" } } },
        ],
      },
      {
        id: "search",
        heading: { ko: "문서 검색과 읽기", en: "Search and read" },
        blocks: [
          { kind: "p", text: { ko: "문서 조회 권한이 필요해요. 최신 등록본의 제목과 본문을 검색하고 결과에서 전체 문서 UUID를 복사해 읽으세요.", en: "You need read access. Search titles and text in the latest revisions, then use the full document UUID from the results." } },
          { kind: "code", text: { ko: "crowdians search \"배송비\"", en: "crowdians search \"배송비\"" } },
          { kind: "code", text: { ko: "crowdians read <document-uuid>", en: "crowdians read <document-uuid>" } },
        ],
      },
    ],
  },
  {
    slug: "mcp",
    title: { ko: "MCP 연결", en: "Connect via MCP" },
    intro: { ko: "대화 앱에서 원격 MCP 서버를 추가하면 CLI를 설치하지 않고도 저장소를 검색하거나 후보를 제출할 수 있어요.", en: "Add a remote MCP server in your chat app to search your repository or submit drafts without installing the CLI." },
    sections: [
      {
        id: "start",
        heading: { ko: "앱에서 첫 기록까지", en: "From setup to your first draft" },
        blocks: [
          { kind: "step", number: 1, title: { ko: "사용할 앱을 고르세요", en: "Choose your app" },
            description: { ko: "모바일과 웹에서는 앱별 안내만 따라 하세요. PC에 파일로 먼저 보관하려면 로컬 설정을 선택하세요.", en: "On mobile or web, follow the instructions for your app. To save files on your computer first, choose local setup." },
            links: [
              { href: "/docs/mcp#pickle", app: { icon: "pickle", method: "채팅 프롬프트" }, label: { ko: "피클", en: "Pickle" } },
              { href: "/docs/mcp#muse", app: { icon: "muse", method: "채팅 프롬프트" }, label: { ko: "뮤즈", en: "Muse" } },
              { href: "/docs/mcp#claude", app: { icon: "claude", method: "커스텀 커넥터" }, label: { ko: "Claude", en: "Claude" } },
              { href: "/docs/mcp#codex", app: { icon: "codex", method: "터미널 명령" }, label: { ko: "Codex", en: "Codex" } },
              { href: "/docs/mcp#antigravity", app: { icon: "antigravity", method: "JSON 설정" }, label: { ko: "Antigravity", en: "Antigravity" } },
              { href: "/docs/mcp#grok", app: { icon: "cursor", method: "채팅 프롬프트" }, label: { ko: "Grok Bot / Cursor", en: "Grok Bot / Cursor" } },
              { href: "/docs/mcp#desktop", app: { icon: "mcp", method: "터미널 명령" }, label: { ko: "로컬 설정", en: "Local setup" } },
            ] },
          { kind: "step", number: 2, title: { ko: "원격 연결에서 간편 기록을 켜세요", en: "Enable Quick record for remote connections" },
            description: { ko: "‘후보 제출’ 권한을 허용하고 간편 기록에 쓸 기본 저장소 한 곳을 고르세요. 결정과 이유를 이야기한 다음 “기록해줘”라고 하면 검토함에 후보가 도착해요.", en: "Allow Submit drafts and choose one default repository for Quick record. Discuss a decision and why you made it, then say “Record this” to send a draft to your inbox." },
            links: [
              { href: "/docs/mcp#quick-record", label: { ko: "첫 기록 예시", en: "Try an example" } },
              { href: "/docs/mcp#troubleshooting", label: { ko: "기록이 안 될 때", en: "Troubleshoot recording" } },
            ] },
        ],
      },
      {
        id: "server",
        heading: { ko: "서버 주소 복사", en: "Copy the server URL" },
        blocks: [
          { kind: "p", text: { ko: "아래 주소를 앱의 원격 MCP 서버 주소로 사용하세요. 브라우저에 표시되는 승인 결과 주소와는 달라요.", en: "Use this URL for the remote MCP server. The callback address shown during authorization is different." } },
          { kind: "code", text: { ko: "{url}", en: "{url}" } },
        ],
      },
      {
        id: "desktop",
        heading: { ko: "데스크톱에서 기록 위치 선택하기", en: "Choose where desktop drafts go" },
        blocks: [
          { kind: "p", text: { ko: "웹·모바일이나 원격 URL로 연결하면 PC의 CLI 설치 여부와 관계없이 서버 검토함에 제출해요. 로컬 파일에 먼저 저장하려면 macOS·Linux에서 Node.js 24.24.0 이상과 아래 설정 도구를 사용하세요.", en: "Web, mobile and remote URL connections send drafts to your server inbox even if the CLI is installed. For local drafts on macOS or Linux, use Node.js 24.24.0 or later and install this setup tool." } },
          { kind: "code", text: { ko: "npm install -g @crowdians/mcp@1.0.0", en: "npm install -g @crowdians/mcp@1.0.0" } },
          { kind: "p", text: { ko: "로컬 저장을 원하면 Crowdians CLI를 설치하고 대상 프로젝트에서 아래 명령으로 초기화하세요. 이미 초기화했다면 건너뛰세요.", en: "For local storage, install the CLI and initialize the target project. Skip this step if the project is already initialized." } },
          { kind: "code", text: { ko: "npm install -g @crowdians/cli\ncrowdians init --no-agent", en: "npm install -g @crowdians/cli\ncrowdians init --no-agent" } },
          { kind: "p", text: { ko: "프로젝트에서 설정을 생성하세요. Codex는 --json 대신 --codex를 사용하세요. CLI와 보관함이 있으면 로컬 실행 설정이, 둘 다 없으면 원격 주소가 나와요.", en: "Generate the configuration in your project. For Codex use --codex instead of --json. The tool selects a local command when it finds the CLI and vault, or a remote URL when both are absent." } },
          { kind: "code", text: { ko: "crowdians-mcp --json", en: "crowdians-mcp --json" } },
          { kind: "p", text: { ko: "출력된 내용을 앱의 프로젝트별 MCP 설정에 반영하고 앱을 다시 시작하세요. Codex는 프로젝트의 .codex/config.toml을 사용해요. 로컬 설정에는 절대 경로가 포함돼요. 공유하거나 Git에 올리지 마세요. 기존 원격 연결은 자동으로 바뀌지 않으니 중복 연결을 피하세요.", en: "Apply the output to your app’s project MCP settings and restart the app. For Codex use .codex/config.toml in the project. Local settings contain absolute paths. Keep them out of Git and avoid duplicate connections. Existing remote connections do not switch automatically." } },
          { kind: "p", text: { ko: "결정을 대화하고 “기록해줘”라고 요청하세요. 로컬 후보는 crowdians list --unsent로 확인하고 원할 때만 crowdians submit <ID>로 제출하세요. 로컬 저장에 실패해도 원격으로 전송하지 않아요.", en: "Discuss a decision and say “Record this”. Check local drafts with crowdians list --unsent and send one with crowdians submit <ID> only when ready. Failed local saves never fall back to uploading." } },
        ],
      },
      {
        id: "pickle",
        heading: { ko: "피클 (Pickle)", en: "Pickle" },
        blocks: [
          { kind: "p", text: { ko: "아래 요청을 피클 채팅에 한 번 붙여 넣으세요.", en: "Paste this setup request into Pickle once." } },
          { kind: "code", text: { ko: pickleSetupPrompt("{url}", "ko"), en: pickleSetupPrompt("{url}", "en") } },
          { kind: "p", text: { ko: "피클이 보낸 승인 링크를 열고 Crowdians 화면의 코드가 채팅에 표시된 코드와 같은지 확인하세요. 코드가 다르면 승인하지 마세요.", en: "Open the approval link from Pickle. Check that the code on Crowdians matches the one in chat. If they differ, do not approve." } },
          { kind: "p", text: { ko: "접근 범위와 ‘후보 제출’ 권한을 확인하고 승인하세요. 피클에서 “승인했어”라고 답해 연결을 마친 뒤 설정 → 연결에서 피클을 편집해 ‘간편 기록’과 기본 저장소를 선택하세요.", en: "Check repository access and Submit drafts, then approve. Tell Pickle “I approved it” to finish connecting. In Settings → Connections, edit Pickle and select Quick record and a default repository." } },
          { kind: "link", link: { href: "/docs/mcp#quick-record", label: { ko: "연결 후 첫 기록 보내기", en: "Send your first draft after setup" } } },
        ],
      },
      {
        id: "muse",
        heading: { ko: "뮤즈 (Muse)", en: "Muse" },
        blocks: [
          { kind: "p", text: { ko: "아래 요청을 뮤즈 채팅에 한 번 붙여 넣으세요.", en: "Paste this setup request into Muse once." } },
          { kind: "code", text: { ko: museSetupPrompt("{url}", "ko"), en: museSetupPrompt("{url}", "en") } },
          { kind: "p", text: { ko: "Crowdians 카드에서 ‘연결’ → ‘계속’을 누르세요. 클라이언트 ID를 물으면 crowdians-muse를 입력하고 ‘추가’를 누르세요. 앱에서 승인 창이 열리지 않으면 뮤즈 웹에서 같은 채팅의 연결 카드를 여세요.", en: "On the Crowdians card, choose Connect → Continue. If prompted, enter crowdians-muse as the client ID and choose Add. If the approval window does not open in the app, open the card in the same chat on Muse web." } },
          { kind: "p", text: { ko: "Crowdians에서 접근 범위와 ‘후보 제출’ 권한을 확인하고 승인하세요. 연결을 마친 뒤 설정 → 연결에서 뮤즈를 편집해 ‘간편 기록’과 기본 저장소를 선택하세요.", en: "Check repository access and Submit drafts in Crowdians, then approve. After connecting, edit Muse in Settings → Connections and select Quick record and a default repository." } },
          { kind: "p", text: { ko: "뮤즈가 정보 공유를 요청하면 대상이 Crowdians 도메인인지 확인하세요. 매번 확인하지 않으려면 ‘한 번만 허용’ 옆의 화살표에서 ‘이 사이트 항상 허용’을 선택하세요. 표시된 도메인과 모든 하위 도메인에 적용돼요.", en: "When Muse asks to share information, verify the Crowdians domain. To skip repeated prompts, use the arrow next to Allow once and choose Always allow this site. This covers the displayed domain and all its subdomains." } },
          { kind: "link", link: { href: "/docs/mcp#quick-record", label: { ko: "연결 후 첫 기록 보내기", en: "Send your first draft after setup" } } },
        ],
      },
      {
        id: "quick-record",
        heading: { ko: "간편 기록으로 첫 후보 보내기", en: "Send your first draft with Quick record" },
        blocks: [
          { kind: "p", text: { ko: "연결한 채팅에서 “물레가 네 대라서 도예 수업 정원을 네 명으로 줄이기로 했어”처럼 결정과 이유를 이야기한 뒤, 다음 메시지로 아래 한마디만 보내세요.", en: "In the connected chat, explain a decision and why you made it. For example, “We cut the pottery class to four students because we have four wheels.” Then send just this message." } },
          { kind: "code", text: { ko: "기록해줘", en: "Record this" } },
          { kind: "p", text: { ko: "앱이 대화 속 결정을 요약해 기본 저장소의 검토함에 후보로 보내요. 답변의 검토 링크에서 내용을 확인하고 직접 문서로 등록하세요.", en: "The app summarizes the decision and sends a draft to your default repository’s inbox. Follow the review link in the reply to check the draft and register it as a document." } },
        ],
      },
      {
        id: "troubleshooting",
        heading: { ko: "기록이 안 될 때", en: "Troubleshoot recording" },
        blocks: [
          { kind: "row", label: { ko: "저장소를 매번 물어요", en: "Repeated prompts" }, text: { ko: "Crowdians 설정 → 연결에서 해당 앱의 ‘후보 제출’ 권한과 간편 기록의 기본 저장소를 확인하세요. 앱 자체의 도구 실행 승인은 별도예요.", en: "In Crowdians Settings → Connections, check the app’s Submit drafts permission and default repository for Quick record. Your app may still ask to run tools." } },
          { kind: "row", label: { ko: "기록 도구가 없어요", en: "Missing tool" }, text: { ko: "권한을 바꿨다면 앱에서 도구 목록을 새로고침하세요. 새로고침 메뉴가 없으면 앱을 다시 연결하세요.", en: "After a permissions change, refresh the tool list in your app. If there is no refresh option, reconnect the app." } },
          { kind: "row", label: { ko: "답변이 끊겼어요", en: "No response" }, text: { ko: "같은 내용을 다시 요청하기 전에 검토함에서 방금 보낸 후보를 확인하세요. 로컬 설정을 쓴다면 프로젝트에서 crowdians list --unsent로 확인하세요.", en: "Check your inbox for the draft before asking again. For local setup, run crowdians list --unsent in your project." } },
          { kind: "link", link: { href: "/review", label: { ko: "검토함 열기", en: "Open review inbox" } } },
        ],
      },
      {
        id: "claude",
        heading: { ko: "Claude", en: "Claude" },
        blocks: [
          { kind: "claude-connect" },
          { kind: "p", text: { ko: "Claude 공식 디렉터리에서 Crowdians의 ‘연결’을 누르고 Crowdians에 로그인하세요. 조직 계정은 관리자 승인이 필요할 수 있어요.", en: "Select Connect on the Crowdians listing in Claude’s directory and sign in to Crowdians. Organization accounts may need admin approval." } },
          { kind: "p", text: { ko: "기록할 저장소와 ‘후보 제출’ 권한을 확인하세요. ‘간편 기록’과 기본 저장소를 선택하고 승인한 뒤 Claude에서 ‘채팅에서 사용해보기’를 누르세요.", en: "Check repository access and the Submit drafts permission. Choose Quick record and a default repository, approve the connection, then select Try in chat in Claude." } },
          { kind: "link", link: { href: "/docs/mcp#quick-record", label: { ko: "“기록해줘”로 첫 후보 보내기", en: "Send your first draft with “Record this”" } } },
          { kind: "p", text: { ko: "수동으로 연결하려면 Claude 설정에서 커스텀 커넥터를 추가하세요. 이름에 Crowdians를 입력하고 이 가이드의 서버 주소를 붙여 넣으세요.", en: "For manual setup, add a custom connector in Claude settings. Name it Crowdians and paste the server URL from this guide." } },
        ],
      },
      {
        id: "codex",
        heading: { ko: "Codex", en: "Codex" },
        blocks: [
          { kind: "p", text: { ko: "터미널에서 아래 명령을 실행한 뒤 브라우저에서 승인하세요. 로그인 창이 열리지 않으면 codex mcp login crowdians를 실행하세요.", en: "Run the command below and authorize in your browser. If sign-in does not open, run codex mcp login crowdians." } },
          { kind: "code", text: { ko: "codex mcp add crowdians --url {url}", en: "codex mcp add crowdians --url {url}" } },
          { kind: "link", link: { href: "/docs/mcp#quick-record", label: { ko: "연결 후 첫 기록 보내기", en: "Send your first draft after setup" } } },
        ],
      },
      {
        id: "antigravity",
        heading: { ko: "Antigravity", en: "Antigravity" },
        blocks: [
          { kind: "p", text: { ko: "MCP Store에서 Manage MCP Servers를 선택하고 View raw config로 mcp_config.json을 여세요. 기존 mcpServers 안에 아래 항목만 추가한 뒤 서버 목록을 새로고침하고 OAuth 승인을 진행하세요.", en: "In the MCP Store, choose Manage MCP Servers and open mcp_config.json with View raw config. Add this entry inside your existing mcpServers object, refresh the list and authorize via OAuth." } },
          { kind: "code", text: { ko: "\"crowdians\": {\n  \"serverUrl\": \"{url}\"\n}", en: "\"crowdians\": {\n  \"serverUrl\": \"{url}\"\n}" } },
          { kind: "link", link: { href: "/docs/mcp#quick-record", label: { ko: "연결 후 첫 기록 보내기", en: "Send your first draft after setup" } } },
        ],
      },
      {
        id: "grok",
        heading: { ko: "Grok Bot / Cursor", en: "Grok Bot / Cursor" },
        blocks: [
          { kind: "p", text: { ko: "Grok Bot 대화에서 아래처럼 요청하세요. 연결 카드에서 주소를 확인하고 Connect를 누르세요. 이 안내는 Cursor 클라우드의 연결 흐름에 해당해요.", en: "Ask Grok Bot to add the server as shown below. Check the address on the connection card and choose Connect. These steps apply to the Cursor cloud flow." } },
          { kind: "code", text: { ko: "{url} 를 원격 MCP 서버로 추가해 줘.", en: "Add {url} as a remote MCP server." } },
        ],
      },
      {
        id: "permissions",
        heading: { ko: "저장소와 권한 승인", en: "Approve access" },
        blocks: [
          { kind: "p", text: { ko: "앱 이름과 돌아갈 주소를 확인하세요. 모든 저장소를 선택하면 앞으로 만들 저장소도 포함돼요. 일부만 허용하려면 선택한 저장소만을 고르고 한 개 이상 체크하세요.", en: "Check the app name and callback host. All repositories includes future repositories. To limit access, choose Selected repositories only and select at least one." } },
          { kind: "row", label: { ko: "문서 조회", en: "Read documents" }, text: { ko: "저장소에서 문서를 검색하고 본문을 읽을 수 있어요.", en: "Search and read documents in the selected repository." } },
          { kind: "row", label: { ko: "후보 제출", en: "Submit drafts" }, text: { ko: "기록을 요청하면 후보를 검토함으로 바로 보내요. 미리보기를 요청한 경우에만 확인 후 보내요. 문서 등록은 웹에서 직접 해요.", en: "Recording requests send drafts directly to the inbox. If you request a preview, confirm it before submission. You register documents on the web." } },
          { kind: "row", label: { ko: "저장소 만들기", en: "Create repositories" }, text: { ko: "대화에서 이름을 확인한 뒤 비공개 저장소를 만들 수 있어요.", en: "Create a private repository after confirming its name in chat." } },
          { kind: "p", text: { ko: "문서 조회와 후보 제출 중 하나 이상을 선택하세요. 저장소 만들기는 모든 저장소를 허용할 때만 추가할 수 있으며 기본으로 꺼져 있어요.", en: "Allow reading documents, submitting drafts, or both. Create repositories is off by default and requires access to all repositories." } },
          { kind: "p", text: { ko: "사용할 저장소를 지정하고 기록을 요청하세요. 내용을 먼저 보려면 미리보기를 요청하세요.", en: "Specify the repository to use and ask to record the draft. You can request a preview first." } },
        ],
      },
      {
        id: "disconnect",
        heading: { ko: "연결 해제", en: "Disconnect" },
        blocks: [
          { kind: "p", text: { ko: "설정 → 연결에서 앱의 접근 범위와 기록 방식을 편집할 수 있어요. 접근을 중단하려면 연결 해제를 선택하세요.", en: "Edit repository access and recording mode in Settings → Connections. To stop access, select Disconnect." } },
          { kind: "link", link: { href: "/docs/privacy", label: { ko: "개인정보와 권한", en: "Privacy and access" } } },
        ],
      },
      {
        id: "directory",
        heading: { ko: "MCP 디렉터리", en: "MCP directory" },
        blocks: [
          { kind: "p", text: { ko: "Crowdians 원격 MCP 서버의 실시간 연결 상태와 제공 도구 목록은 Glama 커넥터 디렉터리에서도 확인할 수 있어요.", en: "You can also inspect Crowdians remote MCP server status and available tools on the Glama connector directory." } },
          { kind: "link", link: { href: "https://glama.ai/mcp/connectors/com.crowdians/mcp", label: { ko: "Glama에서 Crowdians MCP 보기", en: "View Crowdians MCP on Glama" } } },
        ],
      },
    ],
  },
  {
    slug: "review",
    title: { ko: "검토함과 문서", en: "Inbox and documents" },
    intro: { ko: "AI가 보낸 후보를 검토하고 문서로 등록하면 같은 저장소의 다른 기록과 연결할 수 있어요.", en: "Review drafts submitted by AI and add them as documents to connect them with other records in the repository." },
    sections: [
      {
        id: "types",
        heading: { ko: "추천 유형 확인", en: "Review the suggested type" },
        blocks: [
          { kind: "p", text: { ko: "검토함에서 제출을 열어 제목과 본문을 읽어 보세요. 분류 모델의 추천은 참고용이에요. 계산 중에도 직접 선택할 수 있고, 추천이 없으면 유형을 골라 주세요.", en: "Open a submission and check the title and text. Model suggestions are for guidance. You can choose a type while the model is working or when no suggestion is available." } },
          { kind: "row", label: { ko: "문제", en: "Problem" }, text: { ko: "해결할 상황이에요. 결제 직전에 고객이 이탈해요.", en: "What needs fixing? Shoppers leave at checkout." } },
          { kind: "row", label: { ko: "질문", en: "Question" }, text: { ko: "확인이 필요한 점이에요. 배송비를 언제 알려야 할까요?", en: "What do we need to find out? When should shoppers see shipping costs?" } },
          { kind: "row", label: { ko: "근거", en: "Evidence" }, text: { ko: "판단에 쓴 자료예요. 인터뷰 8명 중 5명이 배송비를 언급했어요.", en: "What informed the decision? Five of eight interviewees mentioned shipping costs." } },
          { kind: "row", label: { ko: "제안", en: "Proposal" }, text: { ko: "검토 중인 방법이에요. 장바구니에 예상 배송비를 표시해 보면 어때요?", en: "An option to consider. What if we showed estimated shipping in the cart?" } },
          { kind: "row", label: { ko: "결정", en: "Decision" }, text: { ko: "선택한 방향이에요. 장바구니에서 배송비를 보여 주기로 했어요.", en: "What was agreed? Show shipping costs in the cart." } },
          { kind: "row", label: { ko: "결과", en: "Result" }, text: { ko: "실행 뒤 확인한 변화예요. 테스트 참여자가 결제 전에 총액을 확인했어요.", en: "What happened after the change? Test participants saw their total before checkout." } },
        ],
      },
      {
        id: "add",
        heading: { ko: "한 건 또는 묶음 등록", en: "Add one draft or a batch" },
        blocks: [
          { kind: "p", text: { ko: "선택한 내용만 남기려면 ‘이 후보만 등록’을 누르세요. 남은 후보에 모두 유형이 정해지면 ‘후보 N개 모두 등록’을 사용할 수 있어요.", en: "Choose “Add this one” to keep just the selected draft. Once every remaining draft has a type, you can add them all together." } },
          { kind: "p", text: { ko: "등록 후 ‘문서 보러가기’를 누르면 한 건은 상세로, 같은 저장소의 여러 건은 문서 목록으로 이동해요.", en: "Choose “View documents” after adding drafts. A single document opens directly. For multiple documents in one repository, the link opens the document list." } },
        ],
      },
      {
        id: "links",
        heading: { ko: "근거와 백링크", en: "References and backlinks" },
        blocks: [
          { kind: "p", text: { ko: "결정 문서에서 링크 추가를 열고 ‘구매 이탈 인터뷰’를 검색하세요. 대상 문서와 수정본을 선택해 연결한 뒤 저장하세요.", en: "Open Add link in your decision document and search for the checkout interviews. Choose a document and revision, then save." } },
          { kind: "p", text: { ko: "결정의 참고 문서에는 인터뷰가, 인터뷰의 백링크에는 이 결정이 나타나요.", en: "The interviews appear in the decision’s references. The decision appears in the interviews’ backlinks." } },
        ],
      },
      {
        id: "search",
        heading: { ko: "지난 수정본 검색", en: "Search past revisions" },
        blocks: [
          { kind: "p", text: { ko: "웹 검색에서 저장소를 고르고 ‘지난 수정본 포함’을 켜세요. 예를 들어 예전 배송비 기준인 ‘5만 원’을 검색하면 바뀌기 전 문서를 찾을 수 있어요. 수정본을 연 뒤 ‘최신본 보기’로 돌아오세요.", en: "Select a repository in web search and turn on “Include past revisions”. Search for an earlier shipping threshold such as “₩50,000” to find the text before it changed. Open “View latest version” to return." } },
          { kind: "link", link: { href: "/docs/privacy", label: { ko: "개인정보와 권한", en: "Privacy and access" } } },
        ],
      },
    ],
  },
  {
    slug: "privacy",
    title: { ko: "개인정보와 권한", en: "Privacy and access" },
    intro: { ko: "어떤 내용이 기기에 남고 언제 서비스로 전송되는지 확인하세요.", en: "See which records stay on your device and when content goes to Crowdians." },
    sections: [
      {
        id: "local",
        heading: { ko: "내 기기에 남는 기록", en: "On your device" },
        blocks: [
          { kind: "p", text: { ko: "CLI는 프로젝트별로 후보와 수정 이력을 내 기기에 보관해요. 검토함으로 보내려면 직접 제출을 요청하세요.", en: "The CLI stores drafts and revisions locally by project. Ask your agent to submit drafts when you want to send them to the review inbox." } },
        ],
      },
      {
        id: "send",
        heading: { ko: "전송되는 내용", en: "What gets sent" },
        blocks: [
          { kind: "p", text: { ko: "Crowdians는 대화 원문 전체를 자동으로 보내지 않아요. AI에게 제출을 요청하기 전에 대상 저장소와 제목, 본문, 연결한 자료를 확인하세요.", en: "Crowdians does not automatically transmit the full conversation. Check the repository, title, text and references before asking your AI to submit." } },
          { kind: "row", label: { ko: "CLI", en: "CLI" }, text: { ko: "제출한 후보의 이전 수정본도 링크, 연결한 커밋 정보와 함께 전송돼요.", en: "Submitting a draft sends its earlier revisions, links and associated commit information too." } },
          { kind: "row", label: { ko: "원격 MCP", en: "Remote MCP" }, text: { ko: "미리보기를 만들 때도 후보 내용이 서버로 전달돼요. 검토함에는 제출한 후보만 저장돼요.", en: "Draft content reaches the server when a preview is created. Only submitted drafts are saved to your inbox." } },
          { kind: "p", text: { ko: "본문에 직접 붙여 넣은 정보도 함께 전송돼요. 비밀번호, 인증 정보, 원본 대화나 민감한 코드가 없는지 확인하세요.", en: "Anything pasted into the draft is sent too. Check for passwords, credentials, raw conversations and sensitive code before submitting." } },
        ],
      },
      {
        id: "model",
        heading: { ko: "외부 모델과 유형 추천", en: "External classification" },
        blocks: [
          { kind: "p", text: { ko: "유형 추천을 위해 제출된 후보의 제목과 본문이 OpenRouter를 거쳐 외부 분류 모델로 전송될 수 있어요. 국외 이전과 보관 기준은 개인정보처리방침에서 확인하세요.", en: "To suggest a type, submitted draft titles and text may be sent to an external classification model via OpenRouter. See the privacy policy for international transfers and retention." } },
          { kind: "link", link: { href: "/privacy", label: { ko: "개인정보처리방침 보기", en: "Read the privacy policy" } } },
        ],
      },
      {
        id: "repository",
        heading: { ko: "저장소와 연결 권한", en: "Repository permissions" },
        blocks: [
          { kind: "p", text: { ko: "모든 저장소를 허용하면 이후에 만드는 비공개 저장소도 포함돼요. 일부만 허용하려면 저장소를 직접 고르세요. 읽기만 필요하다면 문서 조회만 선택하세요.", en: "All repositories includes private repositories you create later. To limit access, choose specific repositories. For read-only access, select only Read documents." } },
        ],
      },
      {
        id: "disconnect",
        heading: { ko: "앱 연결 해제", en: "Disconnect an app" },
        blocks: [
          { kind: "p", text: { ko: "설정 → 연결에서 범위와 권한을 확인하세요. 해제하면 이 연결을 쓰는 모든 프로젝트에 적용돼요. 등록한 문서는 그대로 남아요.", en: "Review access in Settings → Connections. Disconnecting affects all projects using that connection. Documents you added remain available." } },
          { kind: "link", link: { href: "/docs/mcp", label: { ko: "MCP 연결 방법", en: "Connect via MCP" } } },
        ],
      },
    ],
  },
];

export function guideHref(guide: Guide) {
  return guide.slug ? "/docs/" + guide.slug : "/docs";
}

export function findGuide(path: string[] = []) {
  if (path.some(segment => !segment || segment.includes("/"))) return undefined;
  const slug = path.join("/");
  return guides.find(guide => guide.slug === slug);
}
