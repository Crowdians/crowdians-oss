import { WithdrawVisitConsent } from "@/features/analytics/AnalyticsConsent";
import { contact, retentionMonths } from "@/features/analytics/notice";
import { publicMetadata } from "@/app/public-site";
import { pageTitle, requestLocale } from "@/i18n/server";
import { LegalDocument, type LegalSection } from "@/features/legal/LegalDocument";

export async function generateMetadata() {
  const locale = await requestLocale();
  const { title } = await pageTitle("개인정보처리방침 · Crowdians");
  return publicMetadata("/privacy", title, locale === "ko" ? "Crowdians가 개인정보를 수집하고 이용하며 보호하는 방법을 확인하세요." : "Learn how Crowdians collects, uses and protects personal information.", locale);
}

const koSections: LegalSection[] = [
  {
    id: "section-1", title: "1. 수집하는 개인정보 항목",
    body: (<>
      <div role="region" aria-label="1. 수집하는 개인정보 항목" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">구분</th><th scope="col">항목</th></tr></thead>
          <tbody>
            <tr><td>이메일로 가입할 때 필수</td><td>이메일 주소, 비밀번호(해시값으로 저장)</td></tr>
            <tr><td>소셜 로그인(선택)</td><td>Google·X·GitHub의 회원 식별값, 표시 이름</td></tr>
            <tr><td>프로필</td><td>닉네임, 생년월일(만 14세 이상 가입 확인), 직업·관심 태그·최근 경험(선택 항목, 기록 검색·추천 개선), 프로필 이미지(선택, 메타데이터를 제거해 저장)</td></tr>
            <tr><td>개인 요금제 출시 알림 신청 시</td><td>별도로 입력한 이메일 주소, 계정 식별자, 개인정보 수집·이용과 광고성 이메일 수신 동의 시각 및 문안 버전</td></tr>
            <tr><td>동의 정보</td><td>브라우저 방문 분석 선택, 계정 이용 분석 수집·이용 및 국외 이전 선택과 변경 시각·버전</td></tr>
            <tr><td>서비스 이용</td><td>저장소 정보, 제출한 커밋 식별값과 링크, 검토함에 제출한 후보의 제목·본문, 저장한 문서와 수정 이력, 연결한 클라이언트(CLI·MCP) 정보, 접속·조회 기록</td></tr>
            <tr><td>자동 생성 정보</td><td>접속 IP 주소(요청 제한용으로 해시값 저장), 쿠키, 브라우저 식별값(서버에는 계정별 해시값 저장), 브라우저·운영체제 종류, 로그인·최근 활동·본인 확인 시각, 서비스 이용 기록</td></tr>
          </tbody>
        </table>
      </div>
      <p>서비스는 에이전트와 나눈 대화 원문, 소스 코드, 변경 내역(diff)을 자동으로 수집하지 않습니다. 검토함에 제출한 후보는 문서로 등록하기 전에도 서버에 저장됩니다. 다만 이용자가 문서 본문에 직접 넣은 내용은 그대로 저장되므로, 비밀번호·토큰·타인의 개인정보 같은 민감한 정보는 넣지 않도록 주의해 주세요. 문서 유형 추천을 위해 제출한 후보의 제목과 본문을 외부 분류 모델로 전송할 수 있습니다. 본문에 직접 포함한 대화 내용도 함께 전송될 수 있습니다.</p>
    </>),
  },
  {
    id: "section-2", title: "2. 이용 목적",
    body: (<>
      <ul>
        <li>회원 가입, 본인 확인, 로그인과 계정 관리</li>
        <li>문서 저장·검색·연결 등 서비스 기능 제공</li>
        <li>부정 이용 방지와 보안(요청 제한, 접속 기록 관리, 로그인한 기기 확인과 세션 종료)</li>
        <li>출시 알림을 별도로 신청한 회원에게 개인 요금제 출시 안내 이메일 1회 발송. 신청은 선택 사항이며 환경설정의 요금제에서 취소할 수 있습니다.</li>
        <li>이용자가 동의한 경우 서비스 이용 통계 분석과 개선</li>
        <li>인증번호 발송, 새 브라우저 로그인 알림(앱 내 안내 및 이메일 가입자 대상 보안 메일)</li>
        <li>제출된 후보의 문서 유형 추천(자동 분류)</li>
      </ul>
    </>),
  },
  {
    id: "section-3", title: "3. 보유 및 파기",
    body: (<>
      <div role="region" aria-label="3. 보유 및 파기" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">대상</th><th scope="col">보유 기간</th></tr></thead>
          <tbody>
            <tr><td>회원 정보와 서비스 데이터(별도 기간이 있는 항목 제외)</td><td>회원 탈퇴 후 30일 동안 보관한 뒤 지체 없이 파기</td></tr>
            <tr><td>인증을 마치지 않은 가입 정보</td><td>생성 후 7일</td></tr>
            <tr><td>개인 요금제 출시 알림 신청 정보</td><td>안내 발송, 신청 취소, 회원 탈퇴, 신청 후 365일 중 가장 이른 때까지</td></tr>
            <tr><td>이용자가 삭제한 문서</td><td>무료 베타에서 삭제 후 7일. 이용자가 완전히 삭제하면 즉시 파기</td></tr>
            <tr><td>이용자가 삭제한 저장소</td><td>삭제 후 30일. 이용자가 완전히 삭제하면 즉시 파기</td></tr>
            <tr><td>이용자가 검토함에서 삭제한 후보</td><td>즉시 파기</td></tr>
            <tr><td>로그인·조회 기록</td><td>발생일부터 3개월</td></tr>
            <tr><td>인증번호</td><td>발급 후 5분이 지나면 무효</td></tr>
          </tbody>
        </table>
      </div>
      <p>탈퇴하면 즉시 모든 기기에서 로그아웃되고, 연결된 CLI·MCP 권한과 소셜 로그인 연결이 해제됩니다. 탈퇴한 뒤에는 계정을 복구할 수 없습니다. 보유 기간이 끝난 뒤에는 개인을 알아볼 수 없는 형태의 기록(무작위 식별값, 종류, 시각)만 남을 수 있습니다.</p>
      <p>보유기간이 지난 운영 데이터는 매일 실행하는 파기 작업으로 삭제합니다. 장애 복구용 데이터베이스 백업에는 삭제 전 정보가 남아 있을 수 있습니다. 백업은 암호화하며 복호화 키는 별도로 관리합니다.</p>
      <p>국내 서버의 백업은 생성 후 7일, 국내 Object Storage의 암호화 사본은 생성 후 30일을 기준으로 정리합니다. 복구를 위해 최근 백업 2개는 유지합니다. 동기화와 무결성 검증이 성공한 뒤 만료된 사본을 삭제하며, 백업이나 동기화가 중단되면 보관기간이 길어질 수 있습니다.</p>
    </>),
  },
  {
    id: "section-4", title: "4. 처리 위탁",
    body: (<>
      <div role="region" aria-label="4. 처리 위탁" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">수탁자</th><th scope="col">위탁 업무</th></tr></thead>
          <tbody>
            <tr><td>네이버클라우드 주식회사</td><td>국내 서버 호스팅, 데이터베이스와 암호화 백업(Object Storage) 보관</td></tr>
            <tr><td>Plus Five Five, Inc. (Resend)</td><td>가입 인증, 비밀번호 재설정 및 새 브라우저 로그인 알림 메일 발송</td></tr>
            <tr><td>PostHog, Inc.</td><td>방문 및 계정 이용 분석(각각 선택 동의 시)</td></tr>
            <tr><td>OpenRouter, Inc. 및 TypeSafe AI, Inc.</td><td>문서 유형 추천 요청 중계 및 분류</td></tr>
          </tbody>
        </table>
      </div>
    </>),
  },
  {
    id: "section-5", title: "5. 국외 이전",
    body: (<>
      <div role="region" aria-label="5. 국외 이전" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">이전받는 자</th><th scope="col">국가</th><th scope="col">항목</th><th scope="col">목적</th><th scope="col">시기·방법</th><th scope="col">보유 기간</th></tr></thead>
          <tbody>
            <tr><td>Plus Five Five, Inc. (Resend) (연락처: privacy@resend.com)</td><td>미국</td><td>이메일 주소와 가입 인증·비밀번호 재설정·새 브라우저 로그인 알림 메일 내용(로그인 알림에는 브라우저·운영체제 종류와 로그인 시각 포함)</td><td>가입 인증, 비밀번호 재설정 및 새 브라우저 로그인 알림 메일 발송</td><td>발송할 때마다 네트워크로 전송</td><td>발송 메일과 로그는 30일간 보관합니다.</td></tr>
            <tr><td>PostHog, Inc. ({contact})</td><td>미국</td><td>임의 식별자, 방문·복사·기능 이용 시각과 횟수, 유입 유형(무료 도구 및 해당 언어판 포함), 로그인 방식, 웹·CLI·MCP 구분, AI 도구 종류, 기능 이용 경로, 문서 최초 등록 및 수정본 저장·등록 후 경과 기간 구간, 등록 건수, 보유 문서 수 구간, 수정본 순서 구간, 요금제 조회·선택형 설문 응답·알림 신청 상태와 취소 여부</td><td>이용 통계 분석 및 서비스 개선</td><td>이용 시 HTTPS 전송</td><td>{retentionMonths}개월</td></tr>
            <tr><td>OpenRouter, Inc. (privacy@openrouter.ai) 및 모델 제공자 TypeSafe AI, Inc. (privacy@typesafe.ai)</td><td>미국 소재 업체이며 실제 처리 국가는 요청 경로에 따라 달라질 수 있습니다.</td><td>검토함에 제출된 후보의 제목과 본문</td><td>문서 유형 추천</td><td>제출된 후보의 유형 추천을 요청할 때 HTTPS로 전송</td><td>데이터 수집을 거부하는 설정으로 요청합니다. TypeSafe는 일반 처리 시 서비스 제공에 필요한 기간 동안 보관하며 고정 기간을 공개하지 않습니다.</td></tr>
          </tbody>
        </table>
      </div>
      <p>서비스 운영과 요금제 수요 파악을 위해 분석 동의 여부와 관계없이 내부 테스트 계정을 제외한 전체 이용 현황을 집계합니다. 활성·신규·관심사 설정·분석 동의·출시 알림 신청 계정 수, 저장소·문서·검토 후보·연결 권한 수, 문서 수 구간별 계정 수, 반복 등록·과거 수정본 보유·용량 사용 현황을 집계합니다. 일일 집계를 전송할 때는 이메일, 계정 식별자, 개별 기록을 제외한 숫자만 미국 PostHog에 HTTPS로 전송하며 {retentionMonths}개월 보관합니다. 이미 전송된 전체 집계에는 개인별 삭제를 적용하지 않습니다.</p>
      <p>방문 분석과 계정 분석은 별개입니다. 브라우저별 방문 기록과 계정별 이용 기록은 각각 수집·이용과 국외 이전에 모두 동의한 경우에만 PostHog에 전송합니다. 계정 분석은 웹·CLI·MCP에 적용됩니다. 첫 홈 방문 시 거부하거나 환경설정에서 철회해도 모든 기능을 이용할 수 있습니다. 동의를 철회하거나 탈퇴하면 계정 분석을 중지하고 기존 분석 프로필과 이벤트의 삭제를 요청합니다. 삭제 요청이 실패하면 재시도하며, 외부 서비스의 삭제 처리에는 시간이 걸릴 수 있습니다. 이메일 주소, 문서 내용, 대화, 검색어, 저장소 이름은 분석에 보내지 않습니다. 출시 알림 신청과 취소에는 분석 동의가 필요하지 않습니다. 이메일 가입자는 새 브라우저에서 로그인할 때 보안 메일을 받을 수 있습니다. 메일 전송을 원하지 않으면 이메일 가입 없이 소셜 로그인을 이용해 주세요. 메일 전송 없이는 이메일 가입과 비밀번호 재설정을 할 수 없습니다. 문서 유형 추천을 위한 외부 전송을 원하지 않으면 검토함에 후보를 제출하지 않고 문서를 직접 작성·저장해 주세요. 이 경우 자동 유형 추천은 제공되지 않으며 문서 유형을 직접 선택하게 됩니다.</p>
    </>),
  },
  {
    id: "section-6", title: "6. 쿠키",
    body: (<>
      <ul>
        <li><strong>필수 쿠키</strong>: 로그인 유지, 위조 요청 방지, 새 브라우저 로그인 감지에 쓰입니다. 로그인할 때 브라우저를 구분하는 무작위 값을 90일 동안 저장합니다. 유휴 시간 초과로 로그아웃되면 작성 중인 문서 초안을 유지하기 위해 만료 사유 표시를 다음 로그인까지 최대 7일 동안 저장합니다. 브라우저 설정에서 필수 쿠키를 차단하면 로그인이 제한될 수 있습니다.</li>
        <li><strong>분석 쿠키</strong>: 비회원 방문 분석에 동의하면 브라우저에 임의 식별자를 저장합니다. 이 페이지 또는 환경설정에서 철회하면 수집을 중지하고 기존 방문 정보의 삭제를 요청합니다. 오프라인이면 요청이 접수될 때까지 삭제 재시도용 식별자를 브라우저에 보관합니다. 계정 분석 동의와 별도로 관리됩니다. <WithdrawVisitConsent /></li>
        <li>화면 모드 같은 설정은 이용자 브라우저에만 저장됩니다.</li>
      </ul>
    </>),
  },
  {
    id: "section-7", title: "7. 만 14세 미만 아동",
    body: (<>
      <p>서비스는 만 14세 미만 아동의 가입을 받지 않습니다.</p>
    </>),
  },
  {
    id: "section-8", title: "8. 이용자의 권리",
    body: (<>
      <p>이용자는 언제든 개인정보의 열람·정정·삭제·처리정지를 요구할 수 있고, 동의를 철회할 수 있습니다. 프로필과 동의 정보는 환경설정에서 직접 바꿀 수 있고, 회원 탈퇴도 환경설정 &gt; 계정에서 할 수 있습니다. 법정대리인 또는 위임받은 대리인을 통해서도 요청할 수 있습니다. 제10항의 이메일로 요청하면 본인 또는 대리 권한을 확인한 뒤 관련 법령에 따라 지체 없이 처리합니다.</p>
      <p>탈퇴해도 Google·X·GitHub에서 서비스에 준 앱 접근 승인은 남아 있을 수 있습니다. 각 서비스의 계정 설정에서 직접 해제할 수 있습니다.</p>
    </>),
  },
  {
    id: "section-9", title: "9. 안전성 확보 조치",
    body: (<>
      <p>비밀번호와 세션 갱신 토큰은 해시값으로 저장하고, 서비스 접속에는 HTTPS를 사용합니다. 접근 권한을 최소화하고 접속 기록을 관리합니다.</p>
    </>),
  },
  {
    id: "section-10", title: "10. 개인정보 보호책임자",
    body: (<>
      <ul>
        <li>성명: [운영자 이름]</li>
        <li>이메일: <a href="mailto:support@crowdians.com">support@crowdians.com</a></li>
      </ul>
      <p>개인정보 침해에 대한 상담이 필요하면 개인정보침해신고센터(privacy.kisa.or.kr, 국번 없이 118), 개인정보분쟁조정위원회(www.kopico.go.kr, 1833-6972)에 문의할 수 있습니다.</p>
    </>),
  },
  {
    id: "section-11", title: "11. 방침의 변경",
    body: (<>
      <p>이 방침이 바뀌면 시행 7일 전부터 서비스에 공지합니다. 이용자에게 불리하게 바뀌는 경우에는 30일 전에 공지합니다. 한국어본과 영문본의 내용이 다르면 한국어본이 우선합니다.</p>
    </>),
  },
];

const enSections: LegalSection[] = [
  {
    id: "section-1", title: "1. Personal Information Collected",
    body: (<>
      <div role="region" aria-label="1. Personal Information Collected" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Category</th><th scope="col">Items</th></tr></thead>
          <tbody>
            <tr><td>Required for email sign-up</td><td>Email address, password (stored using irreversible cryptographic hashing)</td></tr>
            <tr><td>Social sign-in (optional)</td><td>Account identifier and display name from Google, X, or GitHub</td></tr>
            <tr><td>Profile</td><td>Nickname, date of birth (to verify age 14+), role, interest tags, and recent experience (optional, used to improve search and recommendations), profile image (optional, stored with metadata stripped)</td></tr>
            <tr><td>Optional personal plan launch notice</td><td>Separately entered email address, account ID, time and notice version for collection and promotional email consent</td></tr>
            <tr><td>Consent records</td><td>Browser visit preferences, account analytics collection and transfer choices, change times and notice version</td></tr>
            <tr><td>Service usage</td><td>Repository information, submitted commit IDs and links, titles and bodies of submitted drafts, saved documents and revision histories, connected client (CLI/MCP) details, access and read logs</td></tr>
            <tr><td>Automatically generated data</td><td>IP address (stored as a hash for rate limiting), cookies, browser identifier (stored on the server as a separate hash for each account), browser and operating system types, times of sign-in, last activity and identity verification, and service usage logs</td></tr>
          </tbody>
        </table>
      </div>
      <p>The Service does not automatically collect raw agent conversations, source code, or diffs. Drafts sent to the inbox are stored on the server before you register them as documents. However, any content you directly include in a document is stored as written, so please avoid entering sensitive information such as passwords, tokens, or third-party personal data. Titles and bodies of drafts submitted to the inbox may be sent to an external classification model to suggest document types. This may include conversation excerpts you add to a draft.</p>
    </>),
  },
  {
    id: "section-2", title: "2. Purposes of Use",
    body: (<>
      <ul>
        <li>User registration, identity verification, sign-in, and account management</li>
        <li>Providing core Service features such as storing, searching, and linking documents</li>
        <li>Abuse prevention and security, including rate limiting, access logging, reviewing signed-in devices and ending sessions</li>
        <li>Send one promotional email announcing the personal plan to members who request it. Cancel in Settings under Plan.</li>
        <li>Usage analytics and product improvement when consented by the User</li>
        <li>Sending verification codes and new browser sign-in alerts in the app and by email for accounts registered with an email address</li>
        <li>Automatic document type suggestions for submitted drafts</li>
      </ul>
    </>),
  },
  {
    id: "section-3", title: "3. Retention and Destruction",
    body: (<>
      <div role="region" aria-label="3. Retention and Destruction" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Data</th><th scope="col">Retention Period</th></tr></thead>
          <tbody>
            <tr><td>Account and service data unless listed separately</td><td>Retained for 30 days after account deletion, then destroyed without delay</td></tr>
            <tr><td>Unverified sign-up information</td><td>7 days after creation</td></tr>
            <tr><td>Personal plan launch notice details</td><td>Until the earliest of delivery, cancellation, account deletion or 365 days after the request</td></tr>
            <tr><td>User-deleted documents</td><td>7 days after deletion during the free beta, or destroyed immediately when you delete them permanently</td></tr>
            <tr><td>User-deleted repositories</td><td>30 days after deletion, or destroyed immediately when you delete them permanently</td></tr>
            <tr><td>Drafts you delete from the inbox</td><td>Destroyed immediately</td></tr>
            <tr><td>Sign-in and read logs</td><td>3 months from the date of occurrence</td></tr>
            <tr><td>Verification codes</td><td>Invalidated 5 minutes after issuance</td></tr>
          </tbody>
        </table>
      </div>
      <p>Upon account deletion, you are immediately signed out of all devices and all connected CLI/MCP grants and social sign-in connections are revoked. Deleted accounts cannot be restored. After the retention period expires, only non-identifiable records (random identifier, type, timestamp) may remain.</p>
      <p>A daily job removes expired records from the live database. Disaster recovery backups may still contain earlier copies. We encrypt backups and keep the decryption key separately.</p>
      <p>We rotate backups after 7 days on the server in Korea and 30 days in Object Storage in Korea, measured from creation. We keep the two most recent backups for recovery. Expired copies are deleted after synchronization and integrity verification succeed. Backup or sync failures can extend retention.</p>
    </>),
  },
  {
    id: "section-4", title: "4. Data Processors",
    body: (<>
      <div role="region" aria-label="4. Data Processors" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Processor</th><th scope="col">Delegated Tasks</th></tr></thead>
          <tbody>
            <tr><td>NAVER Cloud Corp.</td><td>Hosting, database storage and encrypted backups (Object Storage) in South Korea</td></tr>
            <tr><td>Plus Five Five, Inc. (Resend)</td><td>Sending signup verification, password reset and new browser sign-in emails</td></tr>
            <tr><td>PostHog, Inc.</td><td>Visit and account analytics with separate optional permissions</td></tr>
            <tr><td>OpenRouter, Inc. and TypeSafe AI, Inc.</td><td>Routing and processing document type suggestions</td></tr>
          </tbody>
        </table>
      </div>
    </>),
  },
  {
    id: "section-5", title: "5. Cross-Border Data Transfers",
    body: (<>
      <div role="region" aria-label="5. Cross-Border Data Transfers" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Recipient</th><th scope="col">Country</th><th scope="col">Items</th><th scope="col">Purpose</th><th scope="col">Timing &amp; Method</th><th scope="col">Retention Period</th></tr></thead>
          <tbody>
            <tr><td>Plus Five Five, Inc. (Resend) (Contact: privacy@resend.com)</td><td>United States</td><td>Email address and contents of verification, password reset and new browser sign-in emails (sign-in alerts include the browser and operating system types and sign-in time)</td><td>Sending signup verification, password reset and new browser sign-in emails</td><td>Transmitted over network upon sending</td><td>Sent emails and logs are retained for 30 days.</td></tr>
            <tr><td>PostHog, Inc. ({contact})</td><td>United States</td><td>Random IDs, visit, copy and feature counts and times, referral category (including the free tool and its language edition), sign-in method, channel, AI tool type, feature entry points, age ranges since first document registration and revision saving or registration, registration counts, document count and revision depth ranges, plan views, multiple-choice responses, notice status and cancellations</td><td>Analytics and product improvement</td><td>HTTPS during use</td><td>{retentionMonths} months</td></tr>
            <tr><td>OpenRouter, Inc. (privacy@openrouter.ai) and model provider TypeSafe AI, Inc. (privacy@typesafe.ai)</td><td>Both companies are based in the United States. Processing locations may vary by route.</td><td>Title and body of drafts submitted to the inbox</td><td>Document type suggestion</td><td>HTTPS when requesting a suggestion for a submitted draft</td><td>We request processing with data collection denied. For standard processing, TypeSafe retains data as necessary to provide its services and does not publish a fixed period.</td></tr>
          </tbody>
        </table>
      </div>
      <p>For operations and plan evaluation, we calculate totals across accounts regardless of analytics consent, excluding designated internal accounts. These cover active and new accounts, interests set at signup, analytics consent, launch notice signups, repositories, documents, pending drafts, connections, document count ranges, repeated registrations, revision availability and storage. Daily reports to PostHog in the US contain numbers only, without emails, account identifiers or individual records. They are sent over HTTPS and kept for {retentionMonths} months. Individual deletion does not change previously sent totals.</p>
      <p>Visit and account analytics are separate. We send individual browser visits and account activity to PostHog only with both collection and international transfer consent for that scope. Account analytics covers web, CLI and MCP. Decline on your first home visit or withdraw in Settings without losing access. Withdrawal or account deletion stops account analytics and queues deletion of previous profiles and events. We retry failed requests. Provider processing may take time. Email addresses, documents, conversations, queries and repository names are excluded. Requesting or cancelling a launch email does not require analytics consent. Accounts registered with an email address may receive security emails for new browser sign-ins. To avoid these emails, use social sign-in without registering an email address. Email registration and password resets require email delivery. If you do not want draft titles and bodies sent for document type suggestions, create and save documents directly instead of submitting drafts to the inbox; automatic type suggestions will not run and you can choose the document type yourself.</p>
    </>),
  },
  {
    id: "section-6", title: "6. Cookies",
    body: (<>
      <ul>
        <li><strong>Essential cookies</strong>: These cookies keep you signed in, protect against forged requests and detect sign-ins from new browsers. A random identifier is stored for 90 days each time you sign in. When inactivity ends a session, a flag helps preserve unfinished drafts until the next sign-in, for up to 7 days. Blocking essential cookies may prevent sign-in.</li>
        <li><strong>Analytics cookies</strong>: We store a random ID in your browser with permission for guest visit analytics. Withdrawal here or in Settings stops collection and requests deletion of past visits. We keep the ID locally for retries until the request is accepted. Account consent is separate. <WithdrawVisitConsent /></li>
        <li>Preferences such as display theme are stored only in your browser.</li>
      </ul>
    </>),
  },
  {
    id: "section-7", title: "7. Children Under 14",
    body: (<>
      <p>The Service does not accept registrations from children under the age of 14.</p>
    </>),
  },
  {
    id: "section-8", title: "8. Your Rights",
    body: (<>
      <p>You may request access to, correction of, deletion of, or suspension of processing of your personal information, or withdraw consent at any time. You can update your profile and consent preferences directly in Settings, and delete your account in Settings &gt; Account. You may also act through a legal or authorized representative. Send requests to the email in Section 10. We will verify identity or authority and respond without delay in accordance with applicable law.</p>
      <p>Deleting your account may not automatically revoke app permissions granted on Google, X, or GitHub. You can revoke them directly in each provider&apos;s account settings.</p>
    </>),
  },
  {
    id: "section-9", title: "9. Security Measures",
    body: (<>
      <p>We store passwords and refresh tokens as hashes and use HTTPS for access to the Service. We restrict access to the minimum necessary and maintain access logs.</p>
    </>),
  },
  {
    id: "section-10", title: "10. Privacy Officer",
    body: (<>
      <ul>
        <li>Name: [Operator name]</li>
        <li>Email: <a href="mailto:support@crowdians.com">support@crowdians.com</a></li>
      </ul>
      <p>For privacy-related inquiries or dispute resolution in Korea, you may contact the Personal Information Infringement Report Center (privacy.kisa.or.kr, dial 118) or the Personal Information Dispute Mediation Committee (www.kopico.go.kr, 1833-6972).</p>
    </>),
  },
  {
    id: "section-11", title: "11. Changes to This Policy",
    body: (<>
      <p>Changes to this Privacy Policy will be announced on the Service at least 7 days before taking effect, or at least 30 days in advance for changes unfavorable to Users. In the event of any discrepancy between the Korean and English versions, the Korean version shall prevail.</p>
    </>),
  },
];

export default async function PrivacyPage() {
  const locale = await requestLocale();
  const ko = locale === "ko";
  return (
    <LegalDocument
      kind="privacy"
      sections={ko ? koSections : enSections}
      effectiveDate={ko ? "시행일: 2026년 12월 28일" : "Effective date: December 28, 2026"}
      introduction={
        ko
          ? "Crowdians(이하 \"서비스\") 운영자 [운영자 이름](이하 \"운영자\")은 「개인정보 보호법」 등 관련 법령을 지키며, 이용자의 개인정보를 다음과 같이 처리합니다."
          : "[Operator name] (the \"Operator\"), operator of Crowdians (the \"Service\"), complies with the Personal Information Protection Act and related laws, and processes users' personal information as follows."
      }
    />
  );
}
