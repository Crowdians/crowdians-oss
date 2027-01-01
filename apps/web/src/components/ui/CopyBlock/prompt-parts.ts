const CODE = new RegExp("(" + [
  String.raw`https?:\/\/[\w./:%?=&~-]*[\w/]`,
  String.raw`\bcrowdians (?:quiet remove|--version|(?:init|doctor|submit|login|link|agent add|save|list)(?: (?:--[a-z-]+|<[^>]+>))*)`,
  String.raw`\b(?:client_id|resource|scope)=[\w./:-]*[\w/]`,
  String.raw`--[a-z][a-z-]*(?: <[^>]+>)?`,
  String.raw`\.crowdians(?!\.?\w)`,
  String.raw`\b(?:client_id|user_code|record_conversation|candidates:submit|crowdians-muse)`,
].join("|") + ")");

/** 프롬프트를 일반 글과 명령·식별자로 나눈다. 이어 붙이면 원문과 같다. */
export function promptParts(text: string) {
  return text.split(CODE).map((part, i) => ({ text: part, code: i % 2 === 1 })).filter(part => part.text);
}
