// Pixso 문자열 변수와 동일한 오류 문구.
export const messages = {
  login: {
    error: "이메일 혹은 비밀번호를 확인해주세요",
    // OAuth 오류 문구는 시안에 없어 임시 문구다(확정 필요).
    oauthCancelled: "로그인이 취소되었어요",
    oauthFailed: "로그인하지 못했어요. 잠시 후 다시 시도해 주세요",
  },
  // 아래 문구는 시안에 없어 임시로 둔 것이다(확정 필요).
  auth: {
    resendCooldown: "이미 인증 코드를 보냈어요. {0}초 뒤에 다시 보낼 수 있어요",
    rateLimited: "잠시 후 다시 시도해 주세요",
    resetLimited: "비밀번호 재설정 시도 횟수를 초과했어요. 약 {0}시간 뒤에 다시 시도해 주세요",
    mailLimited: "인증 메일 발송 횟수를 초과했어요. 약 {0}시간 뒤에 다시 시도해 주세요",
    mailUnavailable: "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요",
    passwordBlocked: "너무 흔하거나 유출된 비밀번호, 서비스 이름과 비슷한 비밀번호는 사용할 수 없어요. 다른 비밀번호를 입력해 주세요.",
    failed: "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요",
  },
  usage: {
    sharedReads: "공유 문서 조회",
    storageHelp: "과거 수정본과 검토함의 후보도 포함해요.",
    storageFull: "저장 용량이 부족해요. 필요 없는 문서를 완전히 삭제한 뒤 다시 시도해 주세요.",
    sharedReadsHelp: "다른 사람의 저장소를 검색할 때만 차감돼요.",
    sharedReadsReset: "주 20회 · 매주 월요일 00:00 (KST) 초기화",
  },
  home: {
    registerFailed: "등록하지 못했어요. 잠시 후 다시 시도해 주세요",
    typeRequired: "유형을 정해야 하는 후보가 있어요. 검토함에서 확인해 주세요",
    loadFailed: "홈을 불러오지 못했어요",
  },
  onboarding: { saveFailed: "저장하지 못했어요. 잠시 후 다시 시도해 주세요" },
  // 검색 결과 없음 문구는 시안에 없어 임시로 둔 것이다(확정 필요).
  // 저장소를 찾을 수 없을 때 문구는 시안에 없어 임시로 둔 것이다(확정 필요).
  repository: { notFound: "저장소를 찾을 수 없어요", loadFailed: "저장소를 불러오지 못했어요", createFailed: "저장소를 만들지 못했어요. 잠시 후 다시 시도해 주세요" },
  // 아래 검토함 문구 중 시안에 없는 것은 임시로 둔 것이다(확정 필요).
  inbox: {
    loadFailed: "검토함을 불러오지 못했어요",
    registerFailed: "등록하지 못했어요. 잠시 후 다시 시도해 주세요",
    typeRequired: "유형을 정해야 하는 후보가 있어요. 후보를 열어 유형을 골라 주세요",
    conflict: "다른 곳에서 바뀐 후보예요. 작성한 내용을 먼저 복사해 두세요. 새로고침한 뒤 최신 내용과 비교해 다시 편집해 주세요.",
    registerFailedTitle: "등록하지 못했어요",
    networkFailed: "네트워크가 불안정해요. 입력한 내용은 그대로 남아 있으니 다시 시도해 주세요.",
    gone: "이미 처리된 후보예요. 검토함으로 돌아가 주세요",
    submissionMissing: "이 제출을 찾을 수 없어요",
    submissionMissingHint: "이미 등록했거나 삭제된 제출일 수 있어요",
    deleteTitle: "이 후보를 삭제할까요?",
    deleteDescription: "삭제한 후보는 검토함에서 사라지고 되돌릴 수 없어요.",
    emptyTitle: "검토할 기록이 없어요",
    emptyDescription: "에이전트가 새 기록을 보내면 여기에 모여요.",
    emptyConnectDescription: "에이전트를 연결하고 작업 중에 결정한 내용을 기록해 보세요.",
    unspecifiedType: "유형 미정",
    unknownDocument: "알 수 없는 문서",
  },
  // 아래 문서 화면 문구 중 시안에 없는 것은 임시로 둔 것이다(확정 필요).
  timeline: {
    loadFailed: "타임라인을 불러오지 못했어요",
    undoFailed: "되돌리지 못했어요. 일괄 등록 이후 수정된 문서가 있으면 되돌릴 수 없어요",
    undoTitle: "이 일괄 등록에 포함된 문서 {0}건을 모두 되돌릴까요?",
    undoDescription: "이 일괄 등록으로 등록된 문서가 다시 검토함의 후보로 돌아가요",
    empty: "아직 타임라인에 쌓인 기록이 없어요",
  },
  review: {
    loadFailed: "검토할 목록을 불러오지 못했어요",
    noMatch: "조건에 맞는 제출이 없어요",
    registerFailed: "등록하지 못했어요. 잠시 후 다시 시도해 주세요",
  },
  connect: {
    revokeFailed: "연결을 해제하지 못했어요",
    revokeTitle: (name: string) => `${name} 연결을 해제할까요?`,
    revokeDescription: "해제하면 이 에이전트는 더 이상 이 저장소에 기록하거나 불러올 수 없어요",
    githubFailed: "GitHub 연결에 실패했어요. 잠시 후 다시 시도해 주세요",
    githubCancelled: "GitHub 연결을 취소했어요",
    githubNotConfigured: "GitHub 연결이 아직 설정되지 않았어요",
    githubExpired: "GitHub 인증이 만료됐어요. 계정 변경으로 다시 연결해 주세요",
    githubLinkFailed: "저장소를 연결하지 못했어요",
  },
  search: {
    failed: "검색하지 못했어요",
  },
  document: {
    loadFailed: "문서를 불러오지 못했어요",
    notFound: "문서를 찾을 수 없어요",
    saveFailed: "저장하지 못했어요. 잠시 후 다시 시도해 주세요",
    conflict: "다른 곳에서 바뀐 문서예요. 작성한 내용을 먼저 복사해 두세요. 새로고침한 뒤 최신 내용과 비교해 다시 편집해 주세요.",
    linkMissing: "링크한 문서를 찾을 수 없어요. 링크를 확인해 주세요",
    manual: "직접 추가",
    createFailed: "문서를 등록하지 못했어요. 잠시 후 다시 시도해 주세요",
    typeRequired: "문서 유형을 골라 주세요",
    graphLoadFailed: "링크 그래프를 불러오지 못했어요",
    privateScope: "비공개 · 나만 볼 수 있어요",
    publicScope: "공개 · 지금은 나만 볼 수 있어요",
    unknownDocument: "알 수 없는 문서",
  },
  repositories: { loadFailed: "저장소 목록을 불러오지 못했어요", noResults: (q: string) => `‘${q}’에 해당하는 저장소가 없어요` },
  signUp: {
    emailError: "올바른 이메일 형식을 입력해주세요",
    passwordError: "비밀번호는 8자 이상으로 입력해주세요",
    passwordConfirmError: "비밀번호와 일치하지 않습니다",
  },
  verifyEmail: { codeError: "잘못되거나 만료된 번호입니다" },
  profile: {
    nicknamePlaceholder: "2~12자로 입력해주세요",
    nicknameRequired: "닉네임을 입력해주세요",
    nicknameLength: "닉네임은 2~12자 사이로 입력해주세요",
  },
} as const;
