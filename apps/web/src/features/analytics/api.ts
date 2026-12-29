import { browserClient } from "@/lib/http/client";

export type AccountChoice = { collection: boolean; transfer: boolean };
export type ConsentState = AccountChoice & { decided: boolean };
export const declined: AccountChoice = { collection: false, transfer: false };
const endpoint = "/users/me/analytics";

export async function loadConsent() {
  return (await browserClient.get<ConsentState>(endpoint)).data;
}

/** 방금 바꾼 항목만 보낸다. 나머지는 서버에 저장된 최신 값을 유지한다. */
export async function updateConsent(change: Partial<AccountChoice>) {
  return (await browserClient.patch<ConsentState>(endpoint + "?notice=v2", change)).data;
}

export async function saveInitialConsent(choice: AccountChoice) {
  return (await browserClient.put<ConsentState>(endpoint + "?initial=true&notice=v2", choice)).data;
}
