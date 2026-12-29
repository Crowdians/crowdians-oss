import { publicMetadata } from "@/app/public-site";
import { pageTitle, requestLocale } from "@/i18n/server";
import { LegalDocument, type LegalSection } from "@/features/legal/LegalDocument";

export async function generateMetadata() {
  const locale = await requestLocale();
  const { title } = await pageTitle("이용약관 · Crowdians");
  return publicMetadata("/terms", title, locale === "ko" ? "Crowdians 서비스 이용 조건과 회원의 권리 및 책임을 확인하세요." : "Read the terms of use and your rights and responsibilities on Crowdians.", locale);
}

const koSections: LegalSection[] = [
  {
    id: "section-1", title: "제1조 (목적)",
    body: (<>
      <p>이 약관은 [운영자 이름](이하 &quot;운영자&quot;)이 제공하는 Crowdians(이하 &quot;서비스&quot;)의 이용 조건과 절차, 운영자와 이용자의 권리·의무를 정합니다.</p>
    </>),
  },
  {
    id: "section-2", title: "제2조 (정의)",
    body: (<>
      <ol>
        <li>&quot;이용자&quot;는 이 약관에 동의하고 서비스에 가입한 사람을 말합니다.</li>
        <li>&quot;콘텐츠&quot;는 이용자가 서비스에 저장하거나 제출한 문서, 저장소 정보, 프로필 등을 말합니다.</li>
        <li>&quot;연결 클라이언트&quot;는 이용자가 서비스와 연결한 CLI, MCP 서버, AI 에이전트 등을 말합니다.</li>
      </ol>
    </>),
  },
  {
    id: "section-3", title: "제3조 (약관의 효력과 변경)",
    body: (<>
      <ol>
        <li>이 약관은 서비스에 게시하고, 이용자가 가입할 때 동의하면 효력이 생깁니다.</li>
        <li>운영자는 관련 법령을 어기지 않는 범위에서 약관을 바꿀 수 있습니다. 바꿀 때는 시행 7일 전부터 공지하고, 이용자에게 불리한 변경은 30일 전부터 공지합니다.</li>
        <li>변경에 동의하지 않으면 이용을 중단하고 탈퇴할 수 있습니다. 법령상 별도 동의가 필요한 변경은 동의를 받은 뒤 적용합니다.</li>
      </ol>
    </>),
  },
  {
    id: "section-4", title: "제4조 (가입)",
    body: (<>
      <ol>
        <li>만 14세 이상이면 누구나 이메일 또는 소셜 계정으로 가입할 수 있습니다.</li>
        <li>다른 사람의 정보를 도용하거나 허위 정보로 가입한 경우 운영자는 가입을 거절하거나 이용을 제한할 수 있습니다.</li>
      </ol>
    </>),
  },
  {
    id: "section-5", title: "제5조 (서비스의 제공과 변경)",
    body: (<>
      <ol>
        <li>서비스는 현재 무료 베타로 제공되며, 기능과 이용 한도(저장 용량, 에이전트 호출 횟수 등)는 운영 상황에 따라 바뀔 수 있습니다.</li>
        <li>운영자는 점검, 장애, 운영상 필요가 있으면 서비스의 전부 또는 일부를 변경·중단할 수 있습니다. 가능하면 미리 공지합니다.</li>
        <li>유료 서비스를 도입하면 별도 조건을 정해 미리 안내하고 동의를 받습니다.</li>
      </ol>
    </>),
  },
  {
    id: "section-6", title: "제6조 (이용자의 의무)",
    body: (<>
      <p>이용자는 다음 행위를 해서는 안 됩니다.</p>
      <ol>
        <li>다른 사람의 계정이나 정보를 도용하는 행위</li>
        <li>다른 사람의 저작권 등 권리를 침해하거나 법령에 어긋나는 콘텐츠를 저장·제출하는 행위</li>
        <li>서비스나 연결 클라이언트를 이용해 비정상적으로 많은 요청을 보내거나 시스템을 방해하는 행위</li>
        <li>서비스의 보안 장치를 우회하거나 취약점을 악용하는 행위</li>
        <li>계정, 접속 키, 토큰을 다른 사람에게 넘기거나 공유하는 행위</li>
      </ol>
      <p>이용자는 계정과 연결 클라이언트에 발급된 접속 키를 안전하게 관리해야 합니다.</p>
    </>),
  },
  {
    id: "section-7", title: "제7조 (콘텐츠)",
    body: (<>
      <ol>
        <li>콘텐츠의 권리는 이를 작성한 이용자에게 있습니다.</li>
        <li>운영자는 서비스를 제공하는 데 필요한 범위(저장, 검색, 문서 유형 추천, 연결 클라이언트에 대한 제공, 백업)에서만 콘텐츠를 이용합니다.</li>
        <li>이용자는 콘텐츠에 비밀번호, 토큰, 다른 사람의 개인정보 같은 민감한 정보를 넣지 않도록 주의해야 합니다.</li>
        <li>연결 클라이언트는 이용자가 승인한 권한 범위 안에서만 콘텐츠를 읽고 제출할 수 있습니다. 이용자는 연결을 언제든 해제할 수 있습니다.</li>
      </ol>
    </>),
  },
  {
    id: "section-8", title: "제8조 (외부 서비스 연동)",
    body: (<>
      <p>GitHub 등 외부 서비스를 연결하면 이용자가 허락한 권한 범위에서 정보를 가져옵니다. 외부 서비스 자체의 이용은 해당 서비스의 약관을 따릅니다.</p>
    </>),
  },
  {
    id: "section-9", title: "제9조 (이용 제한)",
    body: (<>
      <p>이용자가 제6조를 어기면 운영자는 경고, 일시 정지, 이용 해지 순으로 조치할 수 있습니다. 다만 위반이 중대하면 바로 이용을 해지할 수 있습니다. 조치할 때는 사유를 알리고, 이용자는 <a href="mailto:support@crowdians.com">support@crowdians.com</a>으로 이의를 제기할 수 있습니다.</p>
    </>),
  },
  {
    id: "section-10", title: "제10조 (탈퇴)",
    body: (<>
      <ol>
        <li>이용자는 환경설정 &gt; 계정에서 언제든 탈퇴할 수 있습니다.</li>
        <li>탈퇴 즉시 계정으로 서비스에 접근할 수 없으며 연결된 클라이언트의 권한이 해제됩니다. 탈퇴한 계정은 복구할 수 없습니다. 회원 정보와 서비스 데이터는 원칙적으로 탈퇴 30일 후 파기합니다. 접속 기록과 백업의 보관 및 파기 기준은 개인정보처리방침 제3항을 따릅니다.</li>
      </ol>
    </>),
  },
  {
    id: "section-11", title: "제11조 (손해배상과 책임)",
    body: (<>
      <ol>
        <li>운영자와 이용자는 각자의 고의 또는 과실로 상대방에게 손해를 입힌 경우 관련 법령에 따라 책임을 집니다.</li>
        <li>천재지변이나 외부 서비스 장애 등으로 서비스 이용에 문제가 생긴 경우에도 운영자에게 책임이 있는 범위에서는 관련 법령에 따라 배상합니다.</li>
        <li>이용자는 연결 클라이언트에 부여한 권한과 공유할 콘텐츠를 확인하고, 원하지 않는 접근이 발생하면 연결을 해제하고 운영자에게 알려 주세요.</li>
      </ol>
    </>),
  },
  {
    id: "section-12", title: "제12조 (준거법과 분쟁 해결)",
    body: (<>
      <p>이 약관은 대한민국 법률을 따릅니다. 서비스 이용과 관련한 분쟁은 「민사소송법」에 따른 관할 법원에서 해결합니다. 한국어본과 영문본의 내용이 다르면 한국어본이 우선합니다.</p>
    </>),
  },
  {
    id: "contact", title: "문의",
    body: (<>
      <p><a href="mailto:support@crowdians.com">support@crowdians.com</a></p>
    </>),
  },
];

const enSections: LegalSection[] = [
  {
    id: "section-1", title: "Article 1 (Purpose)",
    body: (<>
      <p>These Terms of Service govern the conditions and procedures for using Crowdians (the &quot;Service&quot;) provided by [Operator name] (the &quot;Operator&quot;), as well as the rights and obligations of the Operator and users.</p>
    </>),
  },
  {
    id: "section-2", title: "Article 2 (Definitions)",
    body: (<>
      <ol>
        <li>&quot;User&quot; means any person who agrees to these Terms and registers an account for the Service.</li>
        <li>&quot;Content&quot; means documents, repository information, profile details, and other materials stored or submitted by a User through the Service.</li>
        <li>&quot;Connected Client&quot; means any CLI, MCP server, AI agent, or similar client connected to the Service by a User.</li>
      </ol>
    </>),
  },
  {
    id: "section-3", title: "Article 3 (Effect and Amendment of Terms)",
    body: (<>
      <ol>
        <li>These Terms take effect when posted on the Service and agreed to by the User upon registration.</li>
        <li>The Operator may amend these Terms within the scope permitted by applicable law. Amendments will be announced at least 7 days before the effective date, or at least 30 days in advance for changes unfavorable to Users.</li>
        <li>If you disagree with a change, you may stop using the Service and close your account. Where the law requires separate consent, changes apply only after you consent.</li>
      </ol>
    </>),
  },
  {
    id: "section-4", title: "Article 4 (Registration)",
    body: (<>
      <ol>
        <li>Anyone aged 14 or older may sign up using an email address or a supported social account.</li>
        <li>The Operator may refuse registration or restrict access if a User impersonates another person or provides false information.</li>
      </ol>
    </>),
  },
  {
    id: "section-5", title: "Article 5 (Provision and Changes to the Service)",
    body: (<>
      <ol>
        <li>The Service is currently provided as a free beta, and features or usage limits (such as storage capacity and agent request limits) may change depending on operational needs.</li>
        <li>The Operator may modify or suspend all or part of the Service due to maintenance, outages, or operational necessity, and will provide advance notice where practicable.</li>
        <li>If paid plans are introduced, separate terms will be provided in advance and require your consent.</li>
      </ol>
    </>),
  },
  {
    id: "section-6", title: "Article 6 (User Obligations)",
    body: (<>
      <p>Users must not engage in any of the following activities:</p>
      <ol>
        <li>Using another person&apos;s account or personal information without authorization.</li>
        <li>Storing or submitting Content that infringes third-party copyrights or other rights, or violates applicable laws.</li>
        <li>Sending excessive requests or interfering with the Service through the Service or a Connected Client.</li>
        <li>Bypassing security controls or exploiting vulnerabilities in the Service.</li>
        <li>Transferring or sharing accounts, access keys, or tokens with others.</li>
      </ol>
      <p>Users are responsible for keeping their account credentials and Connected Client access keys secure.</p>
    </>),
  },
  {
    id: "section-7", title: "Article 7 (Content)",
    body: (<>
      <ol>
        <li>Users retain all rights to the Content they create.</li>
        <li>The Operator uses Content only as necessary to operate the Service (storage, search, document type suggestions, delivery to Connected Clients, and backups).</li>
        <li>Users should avoid including sensitive information such as passwords, tokens, or third-party personal data in Content.</li>
        <li>Connected Clients may read and submit Content only within the permission scope approved by the User, and Users may revoke access at any time.</li>
      </ol>
    </>),
  },
  {
    id: "section-8", title: "Article 8 (Third-Party Integrations)",
    body: (<>
      <p>When you connect external services such as GitHub, the Service accesses information only within the permissions you grant. Your use of any external service is governed by that service&apos;s own terms.</p>
    </>),
  },
  {
    id: "section-9", title: "Article 9 (Restrictions on Use)",
    body: (<>
      <p>If a User violates Article 6, the Operator may issue a warning, temporarily suspend access, or terminate the account in stages, or immediately terminate access in the case of a serious violation. The Operator will notify the User of the reason, and the User may appeal by contacting <a href="mailto:support@crowdians.com">support@crowdians.com</a>.</p>
    </>),
  },
  {
    id: "section-10", title: "Article 10 (Account Deletion)",
    body: (<>
      <ol>
        <li>Users may delete their account at any time in Settings &gt; Account.</li>
        <li>Closing your account ends access to the Service and revokes Connected Client permissions. You cannot restore a closed account. We normally delete account and service data after 30 days. Section 3 of the Privacy Policy explains the separate retention and deletion rules for access logs and backups.</li>
      </ol>
    </>),
  },
  {
    id: "section-11", title: "Article 11 (Liability)",
    body: (<>
      <ol>
        <li>The Operator and Users are each liable under applicable law for harm caused to the other party by their intentional acts or negligence.</li>
        <li>In the event of a natural disaster or third-party outage, the Operator remains liable to the extent required by applicable law.</li>
        <li>Check the permissions and Content you share with Connected Clients. If you notice unauthorized access, disconnect the client and notify the Operator.</li>
      </ol>
    </>),
  },
  {
    id: "section-12", title: "Article 12 (Governing Law and Dispute Resolution)",
    body: (<>
      <p>These Terms are governed by the laws of the Republic of Korea. Any dispute arising out of or in connection with the Service shall be resolved by the competent court under the Civil Procedure Act of the Republic of Korea. In the event of any discrepancy between the Korean and English versions of these Terms, the Korean version shall prevail.</p>
    </>),
  },
  {
    id: "contact", title: "Contact",
    body: (<>
      <p><a href="mailto:support@crowdians.com">support@crowdians.com</a></p>
    </>),
  },
];

export default async function TermsPage() {
  const locale = await requestLocale();
  const ko = locale === "ko";
  return (
    <LegalDocument
      kind="terms"
      sections={ko ? koSections : enSections}
      effectiveDate={ko ? "시행일: 2026년 12월 25일" : "Effective date: December 25, 2026"}
    />
  );
}
