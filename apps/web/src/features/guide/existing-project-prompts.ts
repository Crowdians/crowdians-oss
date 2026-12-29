export const projectDecisionsPrompt = {
  ko: "진행 중인 이 프로젝트를 살펴보고 확인된 주요 결정을 최대 6개까지 Crowdians에 로컬 후보로 각각 저장해 줘. 부족한 정보는 한 번에 물어보고, 결정 이유를 추측하거나 검토함에 제출하지 마.",
  en: "Review this existing project and save up to 6 confirmed key decisions as separate local Crowdians drafts. Ask about missing context in one message. Don’t guess why we made a choice or submit anything.",
};

export const webChatSummaryPrompt = {
  ko: "이 대화에서 최종 확정한 결정과 직접 언급한 이유만 짧게 정리해 줘. 제안으로 끝난 내용, 민감한 정보, 코드는 빼 줘.",
  en: "Briefly list only the decisions we finalized in this chat and the reasons we gave. Leave out suggestions, sensitive details and code.",
};
