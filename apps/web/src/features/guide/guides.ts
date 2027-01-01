import { museSetupPrompt, pickleSetupPrompt } from "../connect/model/mcp-apps";
import { projectDecisionsPrompt, webChatSummaryPrompt } from "./existing-project-prompts";
import type { Locale } from "@/i18n/locale";

type Copy = Record<Locale, string>;
type Link = { href: string; label: Copy };
/** 문구에는 InlineText의 **강조**, `코드`, [링크](주소)를 쓸 수 있다. 강조는 문단마다 한 곳만 쓴다. */
export type Block =
  | { kind: "p"; text: Copy; needsUrl?: true }
  /** 할 일이 아닌 보충 설명. 본문보다 흐리게 보인다 */
  | { kind: "note"; text: Copy }
  /** 긴 항목 안의 소제목 */
  | { kind: "subheading"; text: Copy }
  | { kind: "steps"; items: Copy[] }
  | { kind: "code"; text: Copy }
  | { kind: "prompt"; text: Copy }
  | { kind: "setup" }
  | { kind: "claude-connect" }
  | { kind: "tabs" }
  | { kind: "card"; id?: string; mark: number | "terminal" | "chat"; title: Copy; description: Copy; href: string }
  | { kind: "callout"; title: Copy; text: Copy }
  | { kind: "more"; title: Copy; blocks: Block[] }
  | { kind: "row"; label: Copy; text: Copy }
  | { kind: "link"; link: Link };

export type Section = {
  id: string;
  heading: Copy;
  blocks: Block[];
  /** 단계 번호 또는 마지막 완료 확인 */
  step?: number | "done";
  /** 이 탭에서만 보인다 */
  view?: string;
  /** 이 탭에서는 숨긴다 */
  except?: string;
  /** 탭 이름과 겹치는 제목은 화면에서 숨긴다 */
  hideHeading?: true;
  /** 접어 둔다. 제목 아래에 보일 요약을 함께 쓸 수 있다 */
  collapsed?: { hint?: Copy };
};

export type Guide = {
  title: Copy;
  slug: string;
  group?: Copy;
  intro: Copy;
  seoTitle?: Copy;
  seoDescription?: Copy;
  initialTab?: string;
  tabs?: { id: string; label: Copy; icon?: string; method?: Copy }[];
  sections: Section[];
};

const features = { ko: "주요 기능", en: "Features" };

const approval: Block = {
  kind: "callout",
  title: { ko: "승인 전 확인", en: "Before you approve" },
  text: { ko: "앱 이름과 기록할 저장소를 확인하고 **‘후보 제출’을 허용**하세요. **‘간편 기록’을 켜고 기본 저장소 한 곳**을 선택하세요.", en: "Check the app name and repository. **Allow Submit drafts**, then **enable Quick record and choose one default repository**." },
};

export const guides: Guide[] = [
  {
    slug: "",
    seoTitle: { ko: "AI 결정 기록 시작하기 · 웹, CLI, MCP", en: "Get Started with AI Decision Logs" },
    seoDescription: {
      ko: "비공개 저장소를 만들고 웹에서 첫 문서를 작성해 보세요. CLI나 MCP로 AI 도구를 연결해 대화에서 내린 결정을 검토함에 보내는 방법도 알아보세요.",
      en: "Create a private repository and write your first document on the web. Connect an AI tool via CLI or MCP to send decisions to your review inbox.",
    },
    title: { ko: "시작하기", en: "Get started" },
    intro: { ko: "웹에서 바로 첫 문서를 쓰거나, AI를 연결해 대화 속 결정을 기록해 보세요.", en: "Write your first document on the web, or connect an AI tool to capture decisions from your conversations." },
    tabs: [
      { id: "web", label: { ko: "웹에서 바로", en: "On the web" } },
      { id: "first", label: { ko: "AI 연결", en: "Connect AI" } },
    ],
    sections: [
      {
        id: "web",
        view: "web",
        hideHeading: true,
        heading: { ko: "웹에서 바로", en: "On the web" },
        blocks: [
          { kind: "p", text: { ko: "브라우저만 있으면 돼요. 설치나 AI 연결은 필요 없어요.", en: "All you need is your browser. No installation or AI connection required." } },
          { kind: "card", id: "account", mark: 1, href: "/signup", title: { ko: "계정 만들기", en: "Create an account" },
            description: { ko: "Crowdians에 가입하고 프로필을 완성하세요.", en: "Sign up for Crowdians and complete your profile." } },
          { kind: "card", id: "repository", mark: 2, href: "/repositories?create=repository", title: { ko: "저장소 만들기", en: "Create a repository" },
            description: { ko: "문서를 모아 둘 저장소를 하나 만드세요.", en: "Create a repository to keep your documents in." } },
          { kind: "card", id: "document", mark: 3, href: "/repositories?create=document", title: { ko: "문서 쓰고 등록하기", en: "Write and add a document" },
            description: { ko: "저장소를 고르고 제목과 본문을 쓴 뒤 ‘등록’을 누르세요.", en: "Choose a repository, write a title and text, then add the document." } },
        ],
      },
      {
        id: "web-done",
        view: "web",
        step: "done",
        heading: { ko: "완료 확인", en: "Check that it worked" },
        blocks: [
          { kind: "p", text: { ko: "작성한 문서는 검토함을 거치지 않고 바로 등록돼요. [저장소](/repositories)에서 제목을 확인해 보세요.", en: "Your document skips the inbox and is added right away. Look for its title in your [repository](/repositories)." } },
        ],
      },
      {
        id: "first",
        view: "first",
        hideHeading: true,
        heading: { ko: "AI 연결", en: "Connect AI" },
        blocks: [
          { kind: "p", text: { ko: "작업 환경에 맞는 연결 방법을 하나 고르세요.", en: "Choose how you want to connect." } },
          { kind: "card", mark: "terminal", href: "/docs/cli", title: { ko: "프로젝트 폴더에서 작업해요 (CLI)", en: "I work in a project folder (CLI)" },
            description: { ko: "내 기기에 먼저 기록하고 필요한 후보만 검토함에 보내요.", en: "Save drafts on your device and send only the ones you choose to the inbox." } },
          { kind: "card", mark: "chat", href: "/docs/mcp", title: { ko: "대화 앱을 써요 (MCP)", en: "I use a chat app (MCP)" },
            description: { ko: "앱을 연결하면 CLI 설치 없이 검토함에 바로 보낼 수 있어요.", en: "Connect your app to send drafts straight to the inbox without installing the CLI." } },
        ],
      },
      {
        id: "setup",
        view: "first",
        heading: { ko: "AI에게 CLI 설치 맡기기", en: "Ask AI to install the CLI" },
        blocks: [
          { kind: "p", text: { ko: "프로젝트 폴더에서 작업할 때 아래 내용을 **AI에 그대로 붙여 넣으세요**.", en: "When you work in a project folder, **paste this into your coding agent**." } },
          { kind: "setup" },
          { kind: "note", text: { ko: "AI가 경로와 설치 항목을 물으면 확인하고 답하세요. 로그인 없이 시작할 수 있어요.", en: "Your agent will ask you to confirm the project path and setup changes. No sign-in is needed to start." } },
        ],
      },
      {
        id: "record",
        view: "first",
        heading: { ko: "대화에서 기록 남기기", en: "Capture a decision" },
        blocks: [
          { kind: "prompt", text: { ko: "배송비를 미리 보여 주기로 한 이유를 Crowdians에 기록해 줘.", en: "Record why we chose to show shipping early in Crowdians." } },
        ],
      },
      {
        id: "register",
        view: "first",
        heading: { ko: "검토함에서 등록하기", en: "Add from the inbox" },
        blocks: [
          { kind: "p", text: { ko: "CLI는 [후보를 직접 제출](/docs/cli#submit)하세요. 원격 MCP는 검토함으로 바로 보내요.", en: "With the CLI, [submit drafts](/docs/cli#submit) yourself. Remote MCP sends them straight to your inbox." } },
          { kind: "p", text: { ko: "[검토함](/docs/review#add)에서 제목과 본문을 확인하고 문서 유형을 골라 등록하세요.", en: "Check the title and text in your [inbox](/docs/review#add), choose a type and add the document." } },
        ],
      },
      {
        id: "first-done",
        view: "first",
        heading: { ko: "완료 확인", en: "Check that it worked" },
        blocks: [
          { kind: "p", text: { ko: "[문서 검색](/docs/review#search)에서 ‘배송비’를 찾거나 연결한 AI에게 같은 저장소에서 찾아 달라고 하세요.", en: "[Search](/docs/review#search) for “shipping” on the web or ask a connected AI to look in the same repository." } },
        ],
      },
      {
        id: "permissions",
        view: "first",
        heading: { ko: "기록과 권한", en: "Records and access" },
        blocks: [
          { kind: "p", text: { ko: "저장 위치와 접근 범위는 [개인정보와 권한](/docs/privacy)에서 확인하세요.", en: "See [Privacy and access](/docs/privacy) for details about storage and permissions." } },
        ],
      },
    ],
  },
  {
    slug: "features/repositories",
    seoTitle: { ko: "프로젝트별 비공개 저장소와 문서 관리", en: "Private Repositories & Document Management" },
    seoDescription: {
      ko: "프로젝트나 주제별로 비공개 저장소를 만들고 AI와 내린 결정을 정리하세요. 웹에서 문서를 직접 작성하고 수정하는 방법을 단계별로 알아보세요.",
      en: "Organize AI decisions in private repositories by project or topic. Learn how to create a repository and write and edit documents on the web.",
    },
    group: features,
    title: { ko: "저장소와 비공개 문서", en: "Repositories and private documents" },
    intro: { ko: "프로젝트나 주제별로 비공개 저장소를 만들어 문서를 관리하고, 웹에서 바로 작성·수정할 수 있어요.", en: "Organize documents in private repositories by project or topic, and write or update them directly on the web." },
    sections: [
      {
        id: "private",
        heading: { ko: "비공개 저장소와 접근 제어", en: "Private repositories and access control" },
        blocks: [
          { kind: "p", text: { ko: "저장소에 등록한 문서는 **다른 사용자에게 공개되지 않아요**.", en: "Documents in a repository are **never visible to other users**." } },
          { kind: "note", text: { ko: "프로젝트별로 저장소를 나누면 검색과 AI 연결 범위도 함께 나눌 수 있어요.", en: "Separate repositories by project to keep search and AI access scoped too." } },
          { kind: "row", label: { ko: "비공개 저장소", en: "Private repositories" }, text: { ko: "프로젝트나 주제별로 문서를 분리해 보관하고, AI를 연결할 때도 접근할 저장소를 직접 고를 수 있어요.", en: "Keep documents separated by project and choose exactly which repositories each AI tool can access." } },
        ],
      },
      {
        id: "web-edit",
        heading: { ko: "웹 직접 작성과 수정 이력", en: "Direct web editing and revision history" },
        blocks: [
          { kind: "p", text: { ko: "AI를 연결하지 않아도 **웹에서 바로 문서를 쓰고 고칠 수 있어요**.", en: "**Write and edit documents on the web** without connecting an AI tool." } },
          { kind: "row", label: { ko: "웹 직접 작성", en: "Direct web editing" }, text: { ko: "검토함을 거치지 않고 웹에서 제목, 본문, 유형을 입력해 바로 문서로 등록해요.", en: "Skip the inbox and add documents straight from the web editor with a title, body, and type." } },
          { kind: "row", label: { ko: "수정 이력", en: "Revision history" }, text: { ko: "문서를 수정할 때마다 이전 수정본이 남아 결정이 바뀐 시점과 맥락을 확인할 수 있어요.", en: "Previous revisions are preserved on every update so you can inspect earlier wording and context." } },
          { kind: "link", link: { href: "/docs#web", label: { ko: "웹에서 첫 문서 작성하기", en: "Write your first document on the web" } } },
        ],
      },
    ],
  },
  {
    slug: "features/capture",
    seoTitle: { ko: "CLI 로컬 기록과 자동 기록 모드", en: "Local Capture & CLI Recording Modes" },
    seoDescription: {
      ko: "CLI 자동 기록 모드로 AI 대화에서 확정한 결정을 내 기기에 저장하세요. 로컬 후보를 확인한 뒤 원하는 기록만 검토함에 보내는 방법을 알아보세요.",
      en: "Use CLI recording modes to capture decisions from AI conversations on your device. Check your local drafts and send selected ones to the inbox.",
    },
    group: features,
    title: { ko: "로컬 기록과 자동 기록 모드", en: "Local capture and automatic recording modes" },
    intro: { ko: "대화 중 확정된 결정을 먼저 내 기기에 후보로 저장하고, 확인한 내용만 선택해 검토함으로 보내세요.", en: "Save confirmed decisions as local drafts on your device first, and send only what you review to your inbox." },
    sections: [
      {
        id: "local-first",
        heading: { ko: "내 기기에 먼저 저장", en: "Stored on your device first" },
        blocks: [
          { kind: "p", text: { ko: "대화 중 확정된 결정과 검증 결과를 **먼저 내 기기에 후보로** 저장해요. 확인한 후보만 골라 검토함으로 보내세요.", en: "Confirmed decisions and verified results are saved **as drafts on your device first**. Send only the ones you review to your inbox." } },
          { kind: "note", text: { ko: "대화 원문 전체를 서버로 자동 전송하지 않아요.", en: "Full transcripts are never uploaded automatically." } },
          { kind: "callout", title: { ko: "AI 에이전트를 연결해야 자동으로 기록돼요", en: "Automatic recording needs an agent" }, text: { ko: "훅을 연결하지 않으면 `crowdians save`로 직접 저장한 내용만 남아요.", en: "Without a hook, only what you save with `crowdians save` is kept." } },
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
    seoTitle: { ko: "검토함 사용법과 문서 유형 추천", en: "Review Inbox & Document Type Suggestions" },
    seoDescription: {
      ko: "AI가 보낸 기록 후보를 검토함에서 확인하고 문서 유형 추천을 활용하세요. 추천 결과를 검토하고 여섯 가지 유형 중 적합한 유형을 직접 선택할 수 있어요.",
      en: "Check AI drafts in the review inbox, see how document type suggestions work and choose from six types before saving a draft as a document.",
    },
    group: features,
    title: { ko: "검토함과 문서 유형 추천", en: "Review inbox and document type suggestions" },
    intro: { ko: "AI가 보낸 후보를 검토함에서 확인하고, 6가지 문서 유형 중 알맞은 유형을 골라 등록하세요.", en: "Review drafts submitted by AI in your inbox and choose from six document types before adding them." },
    sections: [
      {
        id: "review-flow",
        heading: { ko: "검토 후 단건 또는 묶음 등록", en: "Review and add one or a batch" },
        blocks: [
          { kind: "p", text: { ko: "제출한 후보는 바로 문서가 되지 않아요. **검토함에서 확인하고 등록해야** 문서가 돼요.", en: "Submitted drafts don’t become documents right away. **Review and add them in the inbox** first." } },
          { kind: "note", text: { ko: "제목과 본문을 고친 뒤 한 건씩 등록하거나 여러 후보를 한 번에 등록할 수 있어요.", en: "Edit the title and text if needed, then add one draft or several at once." } },
        ],
      },
      {
        id: "doc-types",
        heading: { ko: "6가지 문서 유형과 추천", en: "Six document types and suggestions" },
        blocks: [
          { kind: "p", text: { ko: "후보를 열면 본문에 맞는 유형을 추천해요. **추천은 참고용**이라 직접 바꿀 수 있어요.", en: "Opening a draft suggests a type. **It’s only a guide**, and you can change it." } },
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
    seoTitle: { ko: "문서 백링크와 수정본 검색", en: "Document Backlinks & Revision Search" },
    seoDescription: {
      ko: "결정을 내릴 때 참고한 문서의 특정 수정본을 연결하세요. 백링크로 그 문서를 인용한 기록을 찾고 수정본 검색으로 당시의 맥락을 확인할 수 있어요.",
      en: "Link a decision to the exact revision you used as evidence. Follow backlinks to find related documents and search past revisions for context.",
    },
    group: features,
    title: { ko: "문서 연결, 백링크, 수정본 검색", en: "Links, backlinks, and revision search" },
    intro: { ko: "결정과 근거를 수정본 단위로 연결해 두고, 시간이 지나도 맥락과 과거 기록을 다시 찾아보세요.", en: "Connect decisions to specific revisions of their supporting evidence and search past revisions anytime." },
    sections: [
      {
        id: "references",
        heading: { ko: "참고 문서와 백링크", en: "References and backlinks" },
        blocks: [
          { kind: "p", text: { ko: "결정 문서에 **근거가 된 문서를 링크로 연결**하세요.", en: "**Link a decision to the evidence** behind it." } },
          { kind: "note", text: { ko: "특정 수정본에 연결되므로, 원문이 바뀌어도 결정 당시의 맥락이 남아요.", en: "Links point to a specific revision, so the original context remains even if the source changes." } },
          { kind: "row", label: { ko: "참고 문서", en: "References" }, text: { ko: "현재 문서가 근거로 삼은 다른 문서와 수정본을 한눈에 확인해요.", en: "See every source document and revision cited by the current document." } },
          { kind: "row", label: { ko: "백링크", en: "Backlinks" }, text: { ko: "이 문서가 어떤 결정이나 후속 문서에 영향을 주었는지 역으로 추적해요.", en: "Trace which later decisions and documents reference this one." } },
        ],
      },
      {
        id: "revision-search",
        heading: { ko: "지난 수정본 검색", en: "Past revision search" },
        blocks: [
          { kind: "p", text: { ko: "최신 문서뿐 아니라 **지난 수정본의 내용도** 웹 검색으로 찾을 수 있어요.", en: "Search **past revisions** as well as the latest documents." } },
          { kind: "row", label: { ko: "지난 수정본 포함", en: "Include past revisions" }, text: { ko: "웹 검색에서 ‘지난 수정본 포함’을 켜면 과거 기준이나 변경 전 내용까지 찾아볼 수 있어요.", en: "Turn on “Include past revisions” in web search to find earlier criteria or pre-change text." } },
          { kind: "link", link: { href: "/docs/review#links", label: { ko: "근거와 백링크 연결 방법", en: "How references and backlinks work" } } },
        ],
      },
    ],
  },
  {
    slug: "features/ai",
    seoTitle: { ko: "AI 도구 연결 · CLI와 원격 MCP 비교", en: "Connect AI Tools via CLI or Remote MCP" },
    seoDescription: {
      ko: "Claude Code·Codex·Antigravity용 CLI와 대화 앱·Cursor용 원격 MCP를 비교하고, 저장해 둔 결정과 근거를 AI에서 다시 검색해 보세요.",
      en: "Compare the CLI for Claude Code, Codex and Antigravity with remote MCP for chat apps and Cursor, then search saved decisions across your AI tools.",
    },
    group: features,
    title: { ko: "AI 도구 연결 (CLI · 원격 MCP)", en: "Connect AI tools via CLI or remote MCP" },
    intro: { ko: "쌓아 둔 문서를 Claude, Codex, Antigravity, Cursor 등 연결된 AI에서 다시 검색하고 읽어 오세요.", en: "Search and read your saved documents from Claude, Codex, Antigravity, Cursor, and other connected AI tools." },
    sections: [
      {
        id: "compare",
        heading: { ko: "CLI와 원격 MCP 비교", en: "CLI vs. Remote MCP" },
        blocks: [
          { kind: "p", text: { ko: "작업 환경에 맞는 방식을 고르거나 **둘을 함께** 쓸 수 있어요.", en: "Choose the one that fits how you work, or **use both**." } },
          { kind: "note", text: { ko: "어떤 방식이든 같은 저장소의 문서를 검색하고 활용할 수 있어요.", en: "Either way, connected tools share access to the same repositories." } },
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
    seoTitle: { ko: "Crowdians CLI 설치·자동 기록 가이드", en: "Crowdians CLI Setup & Recording Guide" },
    seoDescription: {
      ko: "Crowdians CLI를 설치하고 로그인 없이 프로젝트 폴더에서 첫 기록 후보를 저장하세요. 자동 기록 설정부터 로컬 후보 확인과 제출까지 따라 해 보세요.",
      en: "Install the Crowdians CLI and set up your project folder without signing in. Configure recording hooks, inspect local drafts and submit for review.",
    },
    title: { ko: "CLI", en: "CLI" },
    intro: { ko: "프로젝트 폴더에서 첫 후보를 저장하고 확인해 보세요.", en: "Save your first draft in a project folder and check that it’s there." },
    sections: [
      {
        id: "quick-start",
        heading: { ko: "빠른 시작", en: "Quick start" },
        blocks: [
          { kind: "p", text: { ko: "Node.js 22.24.0 이상과 npm을 준비하세요. 로컬 기록에는 로그인이 필요 없어요.", en: "You need Node.js 22.24.0 or later and npm. Local recording needs no sign-in." } },
        ],
      },
      {
        id: "install",
        step: 1,
        heading: { ko: "CLI 설치", en: "Install the CLI" },
        blocks: [
          { kind: "code", text: { ko: "npm install -g @crowdians/cli", en: "npm install -g @crowdians/cli" } },
          { kind: "note", text: { ko: "`crowdians --version`으로 설치한 버전을 확인할 수 있어요.", en: "Run `crowdians --version` to check the installed version." } },
        ],
      },
      {
        id: "init",
        step: 2,
        heading: { ko: "프로젝트 초기화", en: "Initialize your project" },
        blocks: [
          { kind: "p", text: { ko: "**프로젝트 폴더에서 한 번** 실행하세요. 로그인은 필요 없어요.", en: "Run this **once in your project folder**. No sign-in needed." } },
          { kind: "code", text: { ko: "crowdians init", en: "crowdians init" } },
          { kind: "steps", items: [
            { ko: "**AI 에이전트를 지금 연결할지** 물으면 Enter를 누르세요. `n`을 누르면 직접 저장할 때만 기록돼요.", en: "When asked to **connect an AI agent now**, press Enter. Choose `n` to record only when you save manually." },
            { ko: "방향키로 옮기고 **Space로 에이전트를 고른 뒤** Enter를 누르세요.", en: "Move with the arrow keys, **press Space to select agents**, then press Enter." },
            { ko: "처음 연결할 때는 기록 모드를 고르세요. **`auto`를 권장해요**.", en: "On first setup, pick a recording mode. **`auto` is recommended**." },
          ] },
          { kind: "callout", title: { ko: "AI를 연결해야 자동으로 기록돼요", en: "Automatic recording needs an agent" }, text: { ko: "연결하지 않으면 대화 속 결정이 저장되지 않아요. 나중에 `crowdians agent`로 연결할 수 있어요.", en: "Without one, decisions from your conversations are not captured. You can connect later with `crowdians agent`." } },
          { kind: "note", text: { ko: "프로젝트에 `.crowdians` 폴더가 생겨요. 웹 저장소는 [나중에 연결](/docs/cli#login)해도 돼요.", en: "This creates a `.crowdians` folder in your project. You can [link a web repository later](/docs/cli#login)." } },
        ],
      },
      {
        id: "first-draft",
        step: 3,
        heading: { ko: "첫 기록 저장", en: "Save your first draft" },
        blocks: [
          { kind: "p", text: { ko: "결정과 이유를 `decision.md` 파일에 적고 **후보로 저장**하세요.", en: "Write your decision and reasoning in `decision.md`, then **save it as a draft**." } },
          { kind: "code", text: { ko: "crowdians save \"장바구니 배송비 표시\" < decision.md", en: "crowdians save \"Show shipping in cart\" < decision.md" } },
        ],
      },
      {
        id: "saved",
        step: "done",
        heading: { ko: "완료 확인", en: "Check that it worked" },
        blocks: [
          { kind: "p", text: { ko: "아직 제출하지 않은 후보를 확인하세요. **‘장바구니 배송비 표시’가 보이면 저장된 거예요.**", en: "List your unsent drafts. **If you see “Show shipping in cart”, it’s saved.**" } },
          { kind: "code", text: { ko: "crowdians list --unsent", en: "crowdians list --unsent" } },
          { kind: "note", text: { ko: "‘No AI agent connected’ 경고가 함께 나오면 자동 기록이 꺼진 상태예요. `crowdians agent`로 연결하세요.", en: "If you also see “No AI agent connected”, automatic recording is off. Connect one with `crowdians agent`." } },
          { kind: "p", text: { ko: "후보는 내 기기에만 있어요. 필요한 것만 [검토함으로 제출](/docs/cli#submit)하세요.", en: "Drafts stay on your device. [Submit only the ones you choose](/docs/cli#submit) to the inbox." } },
        ],
      },
      {
        id: "reference",
        heading: { ko: "설정과 명령어 참조", en: "Settings and command reference" },
        blocks: [],
      },
      {
        id: "login",
        heading: { ko: "로그인과 웹 저장소 연결", en: "Sign in and link a repository" },
        collapsed: { hint: { ko: "login · --reauthorize · --device-code · link", en: "login · --reauthorize · --device-code · link" } },
        blocks: [
          { kind: "p", text: { ko: "로컬 기록에는 필요 없어요. **검토함 제출이나 문서 검색을 쓸 때만** 연결하세요.", en: "Local recording doesn’t need this. **Connect only to submit drafts or search documents.**" } },
          { kind: "subheading", text: { ko: "1. 로그인", en: "1. Sign in" } },
          { kind: "code", text: { ko: "crowdians login", en: "crowdians login" } },
          { kind: "p", text: { ko: "브라우저에서 **계정과 권한을 확인하고 10분 안에 승인**하세요.", en: "In your browser, **check the account and permissions, then approve within ten minutes**." } },
          { kind: "note", text: { ko: "이미 유효한 권한이 있으면 브라우저를 열지 않아요. 브라우저가 열리지 않으면 같은 컴퓨터에서 터미널에 나온 링크를 여세요.", en: "If you already have valid access, no browser opens. If the browser doesn’t open, use the terminal link on the same computer." } },
          { kind: "subheading", text: { ko: "2. 저장소 연결", en: "2. Link a repository" } },
          { kind: "code", text: { ko: "crowdians link", en: "crowdians link" } },
          { kind: "p", text: { ko: "목록에서 저장소를 고르세요. 생성 권한이 있으면 **새 비공개 저장소**도 만들 수 있어요.", en: "Choose a repository from the list, or create a **new private repository** if you granted that permission." } },
          { kind: "note", text: { ko: "이 폴더에 연결한 AI가 없으면 이어서 에이전트를 고를 수 있어요. 비대화형 환경에서는 `crowdians link <UUID>`를 쓰세요.", en: "If no agent is set up in this folder, you can choose one next. In non-interactive environments, use `crowdians link <UUID>`." } },
          { kind: "subheading", text: { ko: "연결 상태 확인", en: "Check the connection" } },
          { kind: "code", text: { ko: "crowdians link --show", en: "crowdians link --show" } },
          { kind: "note", text: { ko: "현재 저장소와 자동 기록 훅 상태를 함께 보여 줘요.", en: "Shows the linked repository and the status of recording hooks." } },
          { kind: "subheading", text: { ko: "다른 기기에서 승인하거나 계정 바꾸기", en: "Approve on another device or switch accounts" } },
          { kind: "row", label: { ko: "--device-code", en: "--device-code" }, text: { ko: "SSH처럼 브라우저를 열 수 없을 때 써요. 웹에 8자리 코드를 입력하고 권한을 승인하세요.", en: "For SSH or machines without a browser. Enter the 8-character code on the web and approve access." } },
          { kind: "row", label: { ko: "--reauthorize", en: "--reauthorize" }, text: { ko: "로그인한 계정이나 권한을 바꿔요.", en: "Switches accounts or changes permissions." } },
          { kind: "callout", title: { ko: "다른 사람이 보낸 코드는 입력하지 마세요", en: "Never enter a code someone else sent you" }, text: { ko: "내 터미널에 나온 코드인지 확인한 뒤 승인하세요.", en: "Approve only a code shown in your own terminal." } },
        ],
      },
      {
        id: "hooks",
        heading: { ko: "자동 기록 설정", en: "Automatic recording" },
        collapsed: { hint: { ko: "agent · mode · doctor", en: "agent · mode · doctor" } },
        blocks: [
          { kind: "p", text: { ko: "**지금 대화하는 AI가 결정을 로컬에 기록**하도록 연결해요.", en: "Let **the agent you’re already talking to save decisions locally**." } },
          { kind: "subheading", text: { ko: "에이전트 연결하거나 바꾸기", en: "Connect or change agents" } },
          { kind: "code", text: { ko: "crowdians agent", en: "crowdians agent" } },
          { kind: "note", text: { ko: "Space로 켜거나 끄고 Enter로 확정하세요. Claude Code를 켜면 기록 메시지를 줄여 주는 Quiet도 모든 프로젝트에 설치돼요. 직접 삭제한 Quiet은 다시 설치하지 않아요.", en: "Press Space to toggle and Enter to confirm. Enabling Claude Code also installs Quiet, which reduces recording messages in all your projects. It stays off if you removed it." } },
          { kind: "subheading", text: { ko: "연결 후 승인하기", en: "Approve after connecting" } },
          { kind: "row", label: { ko: "Claude Code", en: "Claude Code" }, text: { ko: "프로젝트 폴더를 처음 열 때 신뢰하도록 선택하세요.", en: "Trust the project folder when you first open it." } },
          { kind: "row", label: { ko: "Codex", en: "Codex" }, text: { ko: "설정에서 Hooks를 켜고 프로젝트를 신뢰하세요. `/hooks`에서 `crowdians hook codex` 항목(UserPromptSubmit, Stop)을 승인한 뒤 새 세션을 시작하세요.", en: "Enable Hooks in settings and trust the project. Approve the `crowdians hook codex` entries (UserPromptSubmit and Stop) in `/hooks`, then start a new session." } },
          { kind: "subheading", text: { ko: "기록 모드 고르기", en: "Choose a recording mode" } },
          { kind: "row", label: { ko: "auto (기본)", en: "auto (default)" }, text: { ko: "AI가 답변 전에 **확정된 결정과 검증한 결과**를 로컬에 저장해요.", en: "Your agent saves **confirmed decisions and verified results** locally before replying." } },
          { kind: "row", label: { ko: "suggest", en: "suggest" }, text: { ko: "사용자 입력이 3회 쌓이거나 Git 상태가 바뀌면 알림만 보내요.", en: "Only sends a reminder after three user turns or a Git change." } },
          { kind: "row", label: { ko: "off", en: "off" }, text: { ko: "자동 기록과 알림을 모두 꺼요.", en: "Turns off automatic recording and reminders." } },
          { kind: "code", text: { ko: "crowdians mode suggest", en: "crowdians mode suggest" } },
          { kind: "note", text: { ko: "모드는 프로젝트의 모든 작업 폴더에 적용돼요. 어떤 모드에서든 직접 기록을 요청할 수 있어요.", en: "The mode applies to every worktree in the project. You can ask for a save in any mode." } },
          { kind: "callout", title: { ko: "자동으로 제출하지 않아요", en: "Nothing is submitted automatically" }, text: { ko: "Crowdians는 별도로 AI를 호출하거나 후보를 검토함에 보내지 않아요. 제출은 직접 요청할 때만 해요.", en: "Crowdians never makes a separate AI call or sends drafts to the inbox. Drafts are submitted only when you ask." } },
          { kind: "subheading", text: { ko: "기록되지 않을 때", en: "If nothing is recorded" } },
          { kind: "code", text: { ko: "crowdians doctor", en: "crowdians doctor" } },
          { kind: "p", text: { ko: "훅과 스킬 상태를 확인하고 **안내된 명령을 실행**하세요. CLI를 업데이트한 뒤에도 작업 폴더마다 확인하세요.", en: "Check your hooks and skills, then **run the command it suggests**. Repeat this in each worktree after updating the CLI." } },
          { kind: "note", text: { ko: "Codex 승인 상태는 CLI 0.1.4 미만이면 `/hooks`에서 직접 확인하세요. 0.1.4 이상에서는 `crowdians doctor --check-codex`로 확인할 수 있어요. `not_loaded`이면 Hooks 설정과 프로젝트 신뢰 여부를 확인하고, `needs_review`이면 `/hooks`에서 명령을 검토하세요.", en: "Below CLI 0.1.4, check Codex approval in `/hooks` yourself. On 0.1.4 or later, run `crowdians doctor --check-codex`. For `not_loaded`, check Hooks settings and project trust. For `needs_review`, review the commands in `/hooks`." } },
        ],
      },
      {
        id: "existing-project",
        heading: { ko: "기존 프로젝트에서 시작하기", en: "Start with an existing project" },
        collapsed: { hint: { ko: "프로젝트 기록과 이전 대화 정리 프롬프트", en: "Prompts for project history and earlier conversations" } },
        blocks: [
          { kind: "p", text: { ko: "지난 결정을 **한 번에 정리하고 싶을 때만** 쓰세요. 건너뛰고 오늘부터 기록해도 돼요.", en: "Use this **only if you want to capture past decisions at once**. You can skip it and start fresh today." } },
          { kind: "subheading", text: { ko: "프로젝트에서 정리하기", en: "From your project" } },
          { kind: "p", text: { ko: "`crowdians init`에서 에이전트를 연결한 뒤 프로젝트 폴더에서 AI에게 요청하세요.", en: "Connect an agent with `crowdians init`, then ask it in your project folder." } },
          { kind: "prompt", text: projectDecisionsPrompt },
          { kind: "note", text: { ko: "이미 설정한 프로젝트라면 먼저 `crowdians agent add <에이전트>`로 스킬을 갱신하세요.", en: "If the project is already set up, refresh the skill first with `crowdians agent add <agent>`." } },
          { kind: "subheading", text: { ko: "ChatGPT나 Claude 웹 대화도 담기", en: "Include ChatGPT or Claude web chats" } },
          { kind: "p", text: { ko: "해당 대화에서 아래처럼 요청하고, **받은 요약만** 위 요청과 함께 붙여 넣으세요.", en: "Ask this in the earlier chat, then paste **only the summary** alongside the request above." } },
          { kind: "prompt", text: webChatSummaryPrompt },
        ],
      },
      {
        id: "drafts",
        heading: { ko: "로컬 후보 관리", en: "Manage local drafts" },
        collapsed: { hint: { ko: "save · list · find · show · discard", en: "save · list · find · show · discard" } },
        blocks: [
          { kind: "subheading", text: { ko: "저장하기", en: "Save" } },
          { kind: "code", text: { ko: "crowdians save \"장바구니 배송비 표시\" < decision.md", en: "crowdians save \"Show shipping in cart\" < decision.md" } },
          { kind: "note", text: { ko: "결과의 `id`가 후보 ID예요. `head_id`는 최신 수정본 ID예요. 다른 후보를 참고했다면 `--link <ID>`를 붙이세요.", en: "In the result, `id` is the draft and `head_id` is its latest revision. Add `--link <ID>` to reference another draft." } },
          { kind: "subheading", text: { ko: "목록과 검색", en: "List and find" } },
          { kind: "code", text: { ko: "crowdians list --unsent", en: "crowdians list --unsent" } },
          { kind: "code", text: { ko: "crowdians find 배송비 결정", en: "crowdians find shipping decision" } },
          { kind: "note", text: { ko: "`find`는 순서와 대소문자에 관계없이 단어가 모두 들어간 기록을 찾아요. 서버 상태까지 갱신하려면 `crowdians list --sync`를 쓰세요.", en: "`find` matches records with all the words, in any order or case. Use `crowdians list --sync` to refresh server status too." } },
          { kind: "subheading", text: { ko: "내용 확인하고 버리기", en: "Review and discard" } },
          { kind: "code", text: { ko: "crowdians show <id>", en: "crowdians show <id>" } },
          { kind: "code", text: { ko: "crowdians discard <id>", en: "crowdians discard <id>" } },
          { kind: "note", text: { ko: "`<id>`에는 후보 ID나 겹치지 않는 앞 8자를 넣으세요. 버리기 전에는 터미널에서 한 번 더 확인해요.", en: "For `<id>`, use the draft ID or its unique first eight characters. The terminal asks again before discarding." } },
        ],
      },
      {
        id: "submit",
        heading: { ko: "검토함으로 제출하기", en: "Submit drafts" },
        collapsed: { hint: { ko: "submit · --all · --retry · --yes · --json", en: "submit · --all · --retry · --yes · --json" } },
        blocks: [
          { kind: "p", text: { ko: "보낼 저장소와 내용을 확인하고 **`y`를 입력해야 제출**돼요. Enter만 누르면 취소돼요.", en: "Check the repository and content. **Drafts are sent only if you type `y`.** Pressing Enter cancels." } },
          { kind: "code", text: { ko: "crowdians submit <id>", en: "crowdians submit <id>" } },
          { kind: "callout", title: { ko: "이전 수정본도 함께 보내요", en: "Earlier revisions are sent too" }, text: { ko: "후보의 미제출 수정본과 연결된 커밋 정보도 전송돼요. 민감한 내용이 없는지 확인하세요.", en: "Unsent revisions and linked commit information are included. Check them for sensitive content." } },
          { kind: "p", text: { ko: "‘Submitted’가 표시되면 **검토함 링크를 열어** [문서로 등록](/docs/review#add)하세요.", en: "When you see “Submitted”, **open the review link** and [add it as a document](/docs/review#add)." } },
          { kind: "subheading", text: { ko: "여러 건 보내기", en: "Send several drafts" } },
          { kind: "code", text: { ko: "crowdians submit <id1> <id2>", en: "crowdians submit <id1> <id2>" } },
          { kind: "code", text: { ko: "crowdians submit --all", en: "crowdians submit --all" } },
          { kind: "note", text: { ko: "`--all`은 미제출 후보 전체를 보내요. 한 묶음은 최대 10건, 합계 64 KiB까지예요. 서로 연결된 미제출 후보는 함께 보내세요.", en: "`--all` sends every unsent draft. A batch holds up to 10 drafts and 64 KiB. Send linked unsent drafts together." } },
          { kind: "subheading", text: { ko: "다시 보내기와 자동화", en: "Retry and automation" } },
          { kind: "row", label: { ko: "--retry", en: "--retry" }, text: { ko: "묶음 제출 결과를 받지 못했을 때 같은 묶음을 다시 보내요. 한 건이면 같은 후보 ID로 다시 제출하세요.", en: "Resends the same batch if you lost the response. For a single draft, submit the same ID again." } },
          { kind: "row", label: { ko: "--yes", en: "--yes" }, text: { ko: "확인 질문을 건너뛰어요. 내용을 먼저 확인한 경우에만 쓰세요.", en: "Skips the confirmation. Use it only after reviewing the content." } },
          { kind: "row", label: { ko: "--json", en: "--json" }, text: { ko: "결과를 JSON으로 출력해요. 확인을 대신하지는 않아요.", en: "Prints JSON output. It does not confirm submission." } },
        ],
      },
      {
        id: "search",
        heading: { ko: "문서 검색과 읽기", en: "Search and read" },
        collapsed: { hint: { ko: "search · read", en: "search · read" } },
        blocks: [
          { kind: "p", text: { ko: "웹에 **등록한 문서**를 찾아 읽어요. 먼저 [저장소를 연결](/docs/cli#login)하고 문서 조회 권한을 허용하세요.", en: "Find and read **documents you’ve added** on the web. [Link a repository](/docs/cli#login) and allow Read documents first." } },
          { kind: "code", text: { ko: "crowdians search \"배송비\"", en: "crowdians search \"shipping\"" } },
          { kind: "p", text: { ko: "결과에 나온 **전체 문서 UUID**로 본문을 읽으세요.", en: "Use the **full document UUID** from the results to read it." } },
          { kind: "code", text: { ko: "crowdians read <document-uuid>", en: "crowdians read <document-uuid>" } },
          { kind: "note", text: { ko: "최신 등록본의 제목과 본문을 검색해요. 아직 제출하지 않은 후보는 `crowdians find`로 찾으세요.", en: "Searches the latest registered text. For unsent drafts, use `crowdians find`." } },
        ],
      },
    ],
  },
  {
    slug: "mcp",
    seoTitle: { ko: "원격 MCP 연결 · Claude·Codex·Cursor", en: "Remote MCP Setup for Claude, Codex & Cursor" },
    seoDescription: {
      ko: "Claude, Codex, Cursor에 원격 MCP 서버를 연결하고 저장소 접근 권한을 설정하세요. CLI 설치 없이 문서를 검색하고 기록 후보를 제출할 수 있어요.",
      en: "Connect Claude, Codex or Cursor to the remote MCP server, approve repository access and search documents or submit drafts without installing the CLI.",
    },
    title: { ko: "MCP 연결", en: "Connect via MCP" },
    intro: { ko: "대화 앱에 원격 MCP 서버를 연결하면 CLI 설치 없이 문서를 검색하거나 후보를 제출할 수 있어요.", en: "Add a remote MCP server in your chat app to search your repository or submit drafts without installing the CLI." },
    tabs: [
      { id: "pickle", icon: "pickle", label: { ko: "피클", en: "Pickle" }, method: { ko: "채팅 프롬프트", en: "Chat prompt" } },
      { id: "muse", icon: "muse", label: { ko: "뮤즈", en: "Muse" }, method: { ko: "채팅 프롬프트", en: "Chat prompt" } },
      { id: "claude", icon: "claude", label: { ko: "Claude", en: "Claude" }, method: { ko: "공식 디렉터리", en: "Official directory" } },
      { id: "codex", icon: "codex", label: { ko: "Codex", en: "Codex" }, method: { ko: "터미널 명령", en: "Terminal command" } },
      { id: "antigravity", icon: "antigravity", label: { ko: "Antigravity", en: "Antigravity" }, method: { ko: "JSON 설정", en: "JSON configuration" } },
      { id: "grok", icon: "cursor", label: { ko: "Grok Bot / Cursor", en: "Grok Bot / Cursor" }, method: { ko: "채팅 프롬프트", en: "Chat prompt" } },
      { id: "desktop", icon: "folder", label: { ko: "로컬 설정", en: "Local setup" }, method: { ko: "PC에 파일로 먼저 저장", en: "Save files on your computer first" } },
    ],
    initialTab: "claude",
    sections: [
      {
        id: "start",
        step: 1,
        heading: { ko: "사용할 앱 선택", en: "Choose your app" },
        blocks: [
          { kind: "tabs" },
        ],
      },
      {
        id: "pickle",
        view: "pickle",
        step: 2,
        heading: { ko: "피클 연결과 권한 승인", en: "Connect Pickle and approve access" },
        blocks: [
          { kind: "p", text: { ko: "아래 요청을 **피클 채팅에 한 번** 붙여 넣으세요.", en: "Paste this request into **Pickle once**." } },
          { kind: "prompt", text: { ko: pickleSetupPrompt("{url}", "ko"), en: pickleSetupPrompt("{url}", "en") } },
          { kind: "steps", items: [
            { ko: "피클이 보낸 승인 링크를 열고 **화면의 코드가 채팅의 코드와 같은지** 확인하세요.", en: "Open the approval link from Pickle and check that **the code matches the one in chat**." },
            { ko: "접근 범위와 ‘후보 제출’ 권한을 확인하고 승인하세요.", en: "Check repository access and Submit drafts, then approve." },
            { ko: "피클에서 **“승인했어”**라고 답하세요.", en: "Tell Pickle **“I approved it”**." },
            { ko: "**설정 → 연결**에서 피클을 편집해 ‘간편 기록’과 기본 저장소를 선택하세요.", en: "In **Settings → Connections**, edit Pickle and select Quick record and a default repository." },
          ] },
          { kind: "callout", title: { ko: "코드가 다르면 승인하지 마세요", en: "Don’t approve if the codes differ" }, text: { ko: "내가 요청하지 않은 연결일 수 있어요.", en: "It may be a connection you didn’t request." } },
        ],
      },
      {
        id: "muse",
        view: "muse",
        step: 2,
        heading: { ko: "뮤즈 연결과 권한 승인", en: "Connect Muse and approve access" },
        blocks: [
          { kind: "p", text: { ko: "아래 요청을 **뮤즈 채팅에 한 번** 붙여 넣으세요.", en: "Paste this request into **Muse once**." } },
          { kind: "prompt", text: { ko: museSetupPrompt("{url}", "ko"), en: museSetupPrompt("{url}", "en") } },
          { kind: "steps", items: [
            { ko: "Crowdians 카드에서 **‘연결’ → ‘계속’**을 누르세요. 클라이언트 ID를 물으면 `crowdians-muse`를 입력하고 ‘추가’를 누르세요.", en: "On the Crowdians card, choose **Connect → Continue**. If asked for a client ID, enter `crowdians-muse` and choose Add." },
            { ko: "접근 범위와 ‘후보 제출’ 권한을 확인하고 승인하세요.", en: "Check repository access and Submit drafts, then approve." },
            { ko: "**설정 → 연결**에서 뮤즈를 편집해 ‘간편 기록’과 기본 저장소를 선택하세요.", en: "In **Settings → Connections**, edit Muse and select Quick record and a default repository." },
          ] },
          { kind: "note", text: { ko: "앱에서 승인 창이 열리지 않으면 뮤즈 웹에서 같은 채팅의 연결 카드를 여세요.", en: "If the approval window doesn’t open in the app, open the card in the same chat on Muse web." } },
          { kind: "callout", title: { ko: "정보 공유를 요청하면 도메인을 확인하세요", en: "Check the domain before sharing" }, text: { ko: "Crowdians 도메인이 맞을 때만 허용하세요. 매번 묻지 않게 하려면 ‘한 번만 허용’ 옆 화살표에서 ‘이 사이트 항상 허용’을 선택하세요. 하위 도메인에도 적용돼요.", en: "Allow it only for the Crowdians domain. To skip repeated prompts, use the arrow next to Allow once and choose Always allow this site. This also covers its subdomains." } },
        ],
      },
      {
        id: "claude",
        view: "claude",
        step: 2,
        heading: { ko: "Claude 연결과 권한 승인", en: "Connect Claude and approve access" },
        blocks: [
          { kind: "p", text: { ko: "Claude 공식 디렉터리에서 Crowdians의 **‘연결’을 누르고 로그인**하세요.", en: "On the Crowdians listing in Claude’s directory, **select Connect and sign in**." } },
          { kind: "claude-connect" },
          { kind: "note", text: { ko: "조직 계정은 관리자 승인이 필요할 수 있어요.", en: "Organization accounts may need admin approval." } },
          approval,
          { kind: "p", text: { ko: "승인한 뒤 Claude에서 **‘채팅에서 사용해보기’**를 누르세요.", en: "After approval, select **Try in chat** in Claude." } },
          { kind: "more", title: { ko: "커스텀 커넥터로 직접 연결하기", en: "Add a custom connector manually" }, blocks: [
            { kind: "p", text: { ko: "Claude 설정에서 커스텀 커넥터를 추가하세요. 이름에 Crowdians를 입력하고 아래 주소를 붙여 넣으세요.", en: "Add a custom connector in Claude settings. Name it Crowdians and paste the URL below." } },
            { kind: "code", text: { ko: "{url}", en: "{url}" } },
          ] },
        ],
      },
      {
        id: "codex",
        view: "codex",
        step: 2,
        heading: { ko: "Codex 연결과 권한 승인", en: "Connect Codex and approve access" },
        blocks: [
          { kind: "p", text: { ko: "**터미널에서 실행**하고 브라우저에서 승인하세요.", en: "**Run this in your terminal**, then approve in your browser." } },
          { kind: "code", text: { ko: "codex mcp add crowdians --url {url}", en: "codex mcp add crowdians --url {url}" } },
          { kind: "note", text: { ko: "로그인 창이 열리지 않으면 `codex mcp login crowdians`를 실행하세요.", en: "If sign-in doesn’t open, run `codex mcp login crowdians`." } },
          approval,
        ],
      },
      {
        id: "antigravity",
        view: "antigravity",
        step: 2,
        heading: { ko: "Antigravity 연결과 권한 승인", en: "Connect Antigravity and approve access" },
        blocks: [
          { kind: "steps", items: [
            { ko: "MCP Store에서 **Manage MCP Servers → View raw config**를 눌러 `mcp_config.json`을 여세요.", en: "In the MCP Store, choose **Manage MCP Servers → View raw config** to open `mcp_config.json`." },
            { ko: "기존 `mcpServers` 안에 **아래 항목만** 추가하세요.", en: "Add **only this entry** inside your existing `mcpServers` object." },
            { ko: "서버 목록을 새로고침하고 OAuth 승인을 진행하세요.", en: "Refresh the server list and approve access with OAuth." },
          ] },
          { kind: "code", text: { ko: "\"crowdians\": {\n  \"serverUrl\": \"{url}\"\n}", en: "\"crowdians\": {\n  \"serverUrl\": \"{url}\"\n}" } },
          approval,
        ],
      },
      {
        id: "grok",
        view: "grok",
        step: 2,
        heading: { ko: "Grok Bot / Cursor 연결과 권한 승인", en: "Connect Grok Bot / Cursor and approve access" },
        blocks: [
          { kind: "p", text: { ko: "**Grok Bot 대화에서 아래처럼** 요청하세요.", en: "**Ask Grok Bot** to add the server." } },
          { kind: "prompt", text: { ko: "{url} 를 원격 MCP 서버로 추가해 줘.", en: "Add {url} as a remote MCP server." } },
          { kind: "p", text: { ko: "연결 카드에서 **주소를 확인하고 Connect**를 누르세요.", en: "On the connection card, **check the address and choose Connect**." } },
          { kind: "note", text: { ko: "이 안내는 Cursor 클라우드의 연결 흐름에 해당해요.", en: "These steps apply to the Cursor cloud flow." } },
          approval,
        ],
      },
      {
        id: "desktop",
        view: "desktop",
        step: 2,
        heading: { ko: "PC에 먼저 저장하도록 설정", en: "Set up local drafts" },
        blocks: [
          { kind: "p", text: { ko: "후보를 검토함으로 바로 보내지 않고 **내 컴퓨터의 파일로 먼저 저장**해요.", en: "Save drafts **as files on your computer first** instead of sending them straight to the inbox." } },
          { kind: "note", text: { ko: "macOS·Linux와 Node.js 24.24.0 이상이 필요해요. 웹·모바일이나 원격 URL로 연결한 앱은 CLI가 있어도 검토함으로 바로 보내요.", en: "Requires macOS or Linux and Node.js 24.24.0 or later. Web, mobile and remote URL connections send drafts to the inbox even if the CLI is installed." } },
          { kind: "subheading", text: { ko: "1. 설정 도구와 CLI 설치", en: "1. Install the setup tool and CLI" } },
          { kind: "code", text: { ko: "npm install -g @crowdians/mcp@1.0.0\nnpm install -g @crowdians/cli", en: "npm install -g @crowdians/mcp@1.0.0\nnpm install -g @crowdians/cli" } },
          { kind: "subheading", text: { ko: "2. 프로젝트 초기화", en: "2. Initialize your project" } },
          { kind: "code", text: { ko: "crowdians init --no-agent", en: "crowdians init --no-agent" } },
          { kind: "note", text: { ko: "이미 초기화한 프로젝트라면 건너뛰세요.", en: "Skip this if the project is already initialized." } },
          { kind: "subheading", text: { ko: "3. 앱 설정 만들기", en: "3. Generate the app configuration" } },
          { kind: "code", text: { ko: "crowdians-mcp --json", en: "crowdians-mcp --json" } },
          { kind: "p", text: { ko: "출력된 내용을 **앱의 프로젝트별 MCP 설정**에 넣고 앱을 다시 시작하세요.", en: "Add the output to your app’s **project MCP settings** and restart the app." } },
          { kind: "note", text: { ko: "Codex는 `--json` 대신 `--codex`를 쓰고 프로젝트의 `.codex/config.toml`에 넣으세요. CLI와 보관함이 모두 없으면 로컬 설정 대신 원격 주소가 나와요.", en: "For Codex, use `--codex` instead of `--json` and add it to `.codex/config.toml` in the project. If both the CLI and vault are missing, you get a remote URL instead." } },
          { kind: "callout", title: { ko: "이 설정은 공유하지 마세요", en: "Keep this configuration private" }, text: { ko: "내 컴퓨터의 절대 경로가 들어 있으니 Git에 올리지 마세요. 기존 원격 연결은 자동으로 바뀌지 않으니 중복되지 않게 정리하세요.", en: "It contains absolute paths from your computer, so keep it out of Git. Existing remote connections don’t switch automatically, so remove duplicates." } },
          { kind: "subheading", text: { ko: "4. 기록하고 확인하기", en: "4. Record and check" } },
          { kind: "p", text: { ko: "결정을 이야기한 뒤 **“기록해줘”**라고 요청하고 저장된 후보를 확인하세요.", en: "Discuss a decision, say **“Record this”**, then check the saved draft." } },
          { kind: "code", text: { ko: "crowdians list --unsent", en: "crowdians list --unsent" } },
          { kind: "note", text: { ko: "보낼 때만 `crowdians submit <ID>`를 실행하세요. 로컬 저장에 실패해도 원격으로 전송하지 않아요.", en: "Run `crowdians submit <ID>` only when you want to send it. Failed local saves never fall back to uploading." } },
        ],
      },
      {
        id: "quick-record",
        except: "desktop",
        step: 3,
        heading: { ko: "간편 기록으로 첫 후보 보내기", en: "Send your first draft with Quick record" },
        blocks: [
          { kind: "p", text: { ko: "연결한 채팅에서 **결정과 이유를 이야기한 뒤** 다음 메시지로 이렇게 보내세요.", en: "In the connected chat, **explain a decision and why you made it**. Then send just this message." } },
          { kind: "prompt", text: { ko: "기록해줘", en: "Record this" } },
          { kind: "note", text: { ko: "예: “물레가 네 대라서 도예 수업 정원을 네 명으로 줄이기로 했어.”", en: "For example: “We cut the pottery class to four students because we have four wheels.”" } },
        ],
      },
      {
        id: "recorded",
        except: "desktop",
        step: "done",
        heading: { ko: "완료 확인", en: "Check that it worked" },
        blocks: [
          { kind: "p", text: { ko: "답변의 검토 링크를 열어 **[검토함](/review)에 후보가 도착했는지** 확인하세요.", en: "Open the review link in the reply and **check that the draft reached your [inbox](/review)**." } },
          { kind: "note", text: { ko: "내용을 검토하고 등록해야 문서가 돼요.", en: "It becomes a document once you review and add it." } },
        ],
      },
      {
        id: "troubleshooting",
        heading: { ko: "기록이 안 될 때", en: "Troubleshoot recording" },
        blocks: [
          { kind: "more", title: { ko: "저장소를 매번 물어요", en: "Repeated prompts" }, blocks: [
            { kind: "p", text: { ko: "Crowdians 설정 → 연결에서 해당 앱의 **‘후보 제출’ 권한과 간편 기록의 기본 저장소**를 확인하세요. 앱 자체의 도구 실행 승인은 별도예요.", en: "In Crowdians Settings → Connections, check the app’s **Submit drafts permission and default repository for Quick record**. Your app may still ask to run tools." } },
          ] },
          { kind: "more", title: { ko: "기록 도구가 없어요", en: "Missing tool" }, blocks: [
            { kind: "p", text: { ko: "권한을 바꿨다면 앱에서 **도구 목록을 새로고침**하세요. 새로고침 메뉴가 없으면 앱을 다시 연결하세요.", en: "After a permissions change, **refresh the tool list** in your app. If there is no refresh option, reconnect the app." } },
          ] },
          { kind: "more", title: { ko: "답변이 끊겼어요", en: "No response" }, blocks: [
            { kind: "p", text: { ko: "같은 내용을 다시 요청하기 전에 [검토함](/review)에서 방금 보낸 후보를 확인하세요. 로컬 설정을 쓴다면 프로젝트에서 `crowdians list --unsent`로 확인하세요.", en: "Check your [inbox](/review) for the draft before asking again. For local setup, run `crowdians list --unsent` in your project." } },
          ] },
        ],
      },
      {
        id: "access",
        heading: { ko: "저장소와 권한", en: "Repositories and permissions" },
        blocks: [],
      },
      {
        id: "permissions",
        collapsed: {},
        heading: { ko: "허용할 저장소와 권한 선택하기", en: "Choose repositories and permissions" },
        blocks: [
          { kind: "p", text: { ko: "**이 앱이 볼 수 있는 저장소와 할 수 있는 일**을 정해요. 먼저 앱 이름과 돌아갈 주소가 맞는지 확인하세요.", en: "Choose **which repositories this app can access and what it can do**. Check the app name and callback host first." } },
          { kind: "subheading", text: { ko: "저장소 범위", en: "Repository access" } },
          { kind: "row", label: { ko: "모든 저장소", en: "All repositories" }, text: { ko: "**앞으로 만들 저장소도 포함**돼요.", en: "**Includes repositories you create later.**" } },
          { kind: "row", label: { ko: "선택한 저장소만", en: "Selected only" }, text: { ko: "한 개 이상 직접 골라 접근을 제한해요.", en: "Limits access to the repositories you pick. Choose at least one." } },
          { kind: "subheading", text: { ko: "허용할 작업", en: "Permissions" } },
          { kind: "row", label: { ko: "문서 조회", en: "Read documents" }, text: { ko: "저장소에서 문서를 검색하고 본문을 읽을 수 있어요.", en: "Search and read documents in the repository." } },
          { kind: "row", label: { ko: "후보 제출", en: "Submit drafts" }, text: { ko: "기록을 요청하면 후보를 **검토함으로 바로** 보내요. 미리보기를 요청하면 확인한 뒤 보내요.", en: "Sends drafts **straight to the inbox** when you ask to record. If you request a preview, you confirm it first." } },
          { kind: "row", label: { ko: "저장소 만들기", en: "Create repositories" }, text: { ko: "대화에서 이름을 확인한 뒤 비공개 저장소를 만들어요. 기본으로 꺼져 있고 모든 저장소를 허용할 때만 켤 수 있어요.", en: "Creates a private repository after confirming its name. Off by default and requires access to all repositories." } },
          { kind: "note", text: { ko: "문서 조회와 후보 제출 중 하나 이상을 선택하세요. 문서 등록은 웹에서 직접 해요.", en: "Allow reading documents, submitting drafts, or both. You add documents yourself on the web." } },
        ],
      },
      {
        id: "disconnect",
        collapsed: {},
        heading: { ko: "연결 변경과 해제", en: "Edit or disconnect an app" },
        blocks: [
          { kind: "p", text: { ko: "**설정 → 연결**에서 앱의 접근 범위와 기록 방식을 바꿀 수 있어요. 접근을 중단하려면 **연결 해제**를 선택하세요.", en: "Change repository access and recording mode in **Settings → Connections**. To stop access, select **Disconnect**." } },
          { kind: "link", link: { href: "/docs/privacy", label: { ko: "개인정보와 권한", en: "Privacy and access" } } },
        ],
      },
      {
        id: "server",
        collapsed: {},
        heading: { ko: "서버 주소와 MCP 디렉터리", en: "Server URL and MCP directory" },
        blocks: [
          { kind: "p", text: { ko: "앱의 **원격 MCP 서버 주소**에 아래 주소를 넣으세요. 브라우저에 표시되는 승인 결과 주소와는 달라요.", en: "Use this as the **remote MCP server URL**. The callback address shown during authorization is different." }, needsUrl: true },
          { kind: "code", text: { ko: "{url}", en: "{url}" } },
          { kind: "note", text: { ko: "Crowdians 원격 MCP 서버의 실시간 연결 상태와 제공 도구 목록은 Glama 커넥터 디렉터리에서도 확인할 수 있어요.", en: "You can also inspect Crowdians remote MCP server status and available tools on the Glama connector directory." } },
          { kind: "link", link: { href: "https://glama.ai/mcp/connectors/com.crowdians/mcp", label: { ko: "Glama에서 Crowdians MCP 보기", en: "View Crowdians MCP on Glama" } } },
        ],
      },
    ],
  },
  {
    slug: "review",
    seoTitle: { ko: "검토함에서 후보 등록하고 문서 연결하기", en: "Register & Link Drafts from the Review Inbox" },
    seoDescription: {
      ko: "검토함에서 AI가 제출한 후보의 내용과 유형을 확인하고 문서로 등록하세요. 같은 저장소에 있는 다른 기록과 연결해 결정의 근거를 함께 남겨 보세요.",
      en: "Review the content and type of an AI draft, save it as a document and link it to supporting records in the same private repository.",
    },
    title: { ko: "검토함과 문서", en: "Inbox and documents" },
    intro: { ko: "AI가 보낸 후보를 검토하고 문서로 등록하면 같은 저장소의 다른 기록과 연결할 수 있어요.", en: "Review drafts submitted by AI and add them as documents to connect them with other records in the repository." },
    sections: [
      {
        id: "types",
        heading: { ko: "추천 유형 확인", en: "Review the suggested type" },
        blocks: [
          { kind: "p", text: { ko: "검토함에서 후보를 열어 제목과 본문을 읽고 **알맞은 유형을 고르세요**.", en: "Open a draft in the inbox, read the title and text, and **choose the type that fits**." } },
          { kind: "row", label: { ko: "문제", en: "Problem" }, text: { ko: "해결할 상황이에요. 결제 직전에 고객이 이탈해요.", en: "What needs fixing? Shoppers leave at checkout." } },
          { kind: "row", label: { ko: "질문", en: "Question" }, text: { ko: "확인이 필요한 점이에요. 배송비를 언제 알려야 할까요?", en: "What do we need to find out? When should shoppers see shipping costs?" } },
          { kind: "row", label: { ko: "근거", en: "Evidence" }, text: { ko: "판단에 쓴 자료예요. 인터뷰 8명 중 5명이 배송비를 언급했어요.", en: "What informed the decision? Five of eight interviewees mentioned shipping costs." } },
          { kind: "row", label: { ko: "제안", en: "Proposal" }, text: { ko: "검토 중인 방법이에요. 장바구니에 예상 배송비를 표시해 보면 어때요?", en: "An option to consider. What if we showed estimated shipping in the cart?" } },
          { kind: "row", label: { ko: "결정", en: "Decision" }, text: { ko: "선택한 방향이에요. 장바구니에서 배송비를 보여 주기로 했어요.", en: "What was agreed? Show shipping costs in the cart." } },
          { kind: "row", label: { ko: "결과", en: "Result" }, text: { ko: "실행 뒤 확인한 변화예요. 테스트 참여자가 결제 전에 총액을 확인했어요.", en: "What happened after the change? Test participants saw their total before checkout." } },
          { kind: "note", text: { ko: "모델의 추천은 참고용이에요. 추천을 계산하는 중이거나 추천이 없어도 직접 고를 수 있어요.", en: "Model suggestions are only a guide. You can choose a type while one is loading or when none is available." } },
        ],
      },
      {
        id: "add",
        heading: { ko: "한 건 또는 묶음 등록", en: "Add one draft or a batch" },
        blocks: [
          { kind: "row", label: { ko: "한 건만 등록", en: "Add one" }, text: { ko: "**‘이 후보만 등록’**을 누르세요.", en: "Choose **“Add this one”**." } },
          { kind: "row", label: { ko: "모두 등록", en: "Add all" }, text: { ko: "남은 후보에 **모두 유형을 정하면** ‘후보 N개 모두 등록’을 누를 수 있어요.", en: "Once **every remaining draft has a type**, you can add them all together." } },
          { kind: "note", text: { ko: "등록한 뒤 ‘문서 보러가기’를 누르면 한 건은 상세로, 같은 저장소의 여러 건은 문서 목록으로 이동해요.", en: "After adding, choose “View documents”. One document opens directly. Several in the same repository open the document list." } },
        ],
      },
      {
        id: "links",
        heading: { ko: "근거와 백링크", en: "References and backlinks" },
        blocks: [
          { kind: "steps", items: [
            { ko: "결정 문서에서 **링크 추가**를 열고 근거 문서를 검색하세요. 예: ‘구매 이탈 인터뷰’", en: "In your decision document, open **Add link** and search for the evidence, such as “checkout interviews”." },
            { ko: "연결할 문서와 **수정본을 선택**하고 저장하세요.", en: "**Choose the document and revision**, then save." },
          ] },
          { kind: "p", text: { ko: "결정의 **참고 문서**에는 인터뷰가, 인터뷰의 **백링크**에는 이 결정이 나타나요.", en: "The interviews appear in the decision’s **references**, and the decision appears in the interviews’ **backlinks**." } },
        ],
      },
      {
        id: "search",
        heading: { ko: "지난 수정본 검색", en: "Search past revisions" },
        blocks: [
          { kind: "p", text: { ko: "웹 검색에서 저장소를 고르고 **‘지난 수정본 포함’을 켜세요**. 바뀌기 전 내용도 찾을 수 있어요.", en: "Select a repository in web search and **turn on “Include past revisions”** to find text from before it changed." } },
          { kind: "note", text: { ko: "예를 들어 예전 배송비 기준인 ‘5만 원’을 검색해 보세요. 수정본을 연 뒤 ‘최신본 보기’로 돌아올 수 있어요.", en: "For example, search for an earlier shipping threshold such as “₩50,000”. Open “View latest version” to return." } },
          { kind: "link", link: { href: "/docs/privacy", label: { ko: "개인정보와 권한", en: "Privacy and access" } } },
        ],
      },
    ],
  },
  {
    slug: "privacy",
    seoTitle: { ko: "AI 기록 프라이버시 · 전송 범위와 권한", en: "AI Privacy: Data Scope & Access Permissions" },
    seoDescription: {
      ko: "CLI 후보가 내 기기에 남는 시점과 원격 MCP가 내용을 전송하는 시점을 비교하세요. 문서 유형 추천에 쓰이는 정보와 저장소 접근 권한도 확인하세요.",
      en: "Learn when CLI drafts leave your device, what remote MCP sends during previews and how repository permissions and type suggestions affect privacy.",
    },
    title: { ko: "개인정보와 권한", en: "Privacy and access" },
    intro: { ko: "어떤 내용이 기기에 남고 언제 서비스로 전송되는지 확인하세요.", en: "See which records stay on your device and when content goes to Crowdians." },
    sections: [
      {
        id: "local",
        heading: { ko: "내 기기에 남는 기록", en: "On your device" },
        blocks: [
          { kind: "p", text: { ko: "CLI 후보와 수정 이력은 **제출하기 전까지 내 기기에만** 있어요.", en: "CLI drafts and revisions stay **only on your device until you submit them**." } },
          { kind: "note", text: { ko: "프로젝트별로 보관해요. 검토함으로 보내려면 직접 제출을 요청하세요.", en: "They are stored by project. Ask to submit when you want to send them to the inbox." } },
        ],
      },
      {
        id: "send",
        heading: { ko: "전송되는 내용", en: "What gets sent" },
        blocks: [
          { kind: "p", text: { ko: "Crowdians는 **대화 원문 전체를 자동으로 보내지 않아요**.", en: "Crowdians **does not automatically send your full conversation**." } },
          { kind: "row", label: { ko: "CLI", en: "CLI" }, text: { ko: "제출한 후보의 **이전 수정본도** 링크, 연결한 커밋 정보와 함께 전송돼요.", en: "Submitting a draft also sends its **earlier revisions**, links and associated commit information." } },
          { kind: "row", label: { ko: "원격 MCP", en: "Remote MCP" }, text: { ko: "**미리보기를 만들 때도** 후보 내용이 서버로 전달돼요. 검토함에는 제출한 후보만 저장돼요.", en: "Draft content reaches the server **even for a preview**. Only submitted drafts are saved to your inbox." } },
          { kind: "callout", title: { ko: "제출하기 전에 확인하세요", en: "Check before you submit" }, text: { ko: "본문에 붙여 넣은 정보도 함께 전송돼요. **비밀번호, 인증 정보, 원본 대화, 민감한 코드**가 없는지 확인하세요.", en: "Anything pasted into the draft is sent too. Check for **passwords, credentials, raw conversations and sensitive code**." } },
        ],
      },
      {
        id: "model",
        heading: { ko: "외부 모델과 유형 추천", en: "External classification" },
        blocks: [
          { kind: "p", text: { ko: "유형을 추천하기 위해 제출한 **제목과 본문이 외부 분류 모델로 전송**될 수 있어요.", en: "To suggest a type, the **title and text you submit may be sent to an external classification model**." } },
          { kind: "note", text: { ko: "OpenRouter를 거쳐 전송돼요. 국외 이전과 보관 기준은 개인정보처리방침에서 확인하세요.", en: "They are sent via OpenRouter. See the privacy policy for international transfers and retention." } },
          { kind: "link", link: { href: "/privacy", label: { ko: "개인정보처리방침 보기", en: "Read the privacy policy" } } },
        ],
      },
      {
        id: "repository",
        heading: { ko: "저장소와 연결 권한", en: "Repository permissions" },
        blocks: [
          { kind: "row", label: { ko: "모든 저장소", en: "All repositories" }, text: { ko: "**이후에 만드는 비공개 저장소도** 포함돼요.", en: "**Includes private repositories you create later.**" } },
          { kind: "row", label: { ko: "일부만 허용", en: "Selected only" }, text: { ko: "접근할 저장소를 직접 고르세요.", en: "Choose the repositories the app can access." } },
          { kind: "row", label: { ko: "읽기만 허용", en: "Read only" }, text: { ko: "권한에서 문서 조회만 선택하세요.", en: "Select only Read documents." } },
        ],
      },
      {
        id: "disconnect",
        heading: { ko: "앱 연결 해제", en: "Disconnect an app" },
        blocks: [
          { kind: "p", text: { ko: "**설정 → 연결**에서 범위와 권한을 확인하고 해제하세요.", en: "Review access and disconnect in **Settings → Connections**." } },
          { kind: "note", text: { ko: "이 연결을 쓰는 모든 프로젝트에 적용돼요. 등록한 문서는 그대로 남아요.", en: "This affects every project using the connection. Documents you added remain available." } },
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
