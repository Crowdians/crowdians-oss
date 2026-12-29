// Crowdians US project. Update the consent version when the destination or scope changes.
export const retentionMonths = 12;
export const contact = "privacy@posthog.com";
export const noticeReady = (process.env.NEXT_PUBLIC_ANALYTICS_ENVIRONMENT === "production" ||
  process.env.NEXT_PUBLIC_ANALYTICS_ENVIRONMENT === "staging") &&
  process.env.NEXT_PUBLIC_POSTHOG_HOST === "https://us.i.posthog.com" && Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY);
