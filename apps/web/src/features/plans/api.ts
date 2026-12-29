import { browserClient } from "@/lib/http/client";
import type { Feedback, PlanOrigin } from "@/features/analytics/activity";

type NoticeState = {
  masked_email: string | null;
  document_count: number;
  document_limit: number;
  history_limit: number;
};
export type LaunchChoice = { email: string; collection: boolean; launch_email: boolean };
const path = "/users/me/plan-notice";

export const plansApi = {
  async read() {
    return (await browserClient.get<NoticeState>(path)).data;
  },
  async request(origin: PlanOrigin, choice: LaunchChoice) {
    return (await browserClient.put<NoticeState>(path, {
      origin, email: choice.email.trim(), collection: choice.collection, launch_email: choice.launch_email,
      consent_version: "personal-launch-v1",
    })).data;
  },
  async cancel(origin: PlanOrigin) {
    return (await browserClient.delete<NoticeState>(path, { params: { origin } })).data;
  },
  async feedback(origin: PlanOrigin, answer: Feedback) {
    await browserClient.post("/users/me/analytics/activity", { event: "plan_feedback", origin, answer });
  },
};
