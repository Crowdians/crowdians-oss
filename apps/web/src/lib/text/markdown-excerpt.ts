function plainLine(line: string) {
  const text = line.replace(/^\s*(?:>\s*)+/, "").trim();
  if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(text) || /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?$/.test(text)) return "";
  return text
    .replace(/^(?:#{1,6}|[-*+]|\d+\.)\s+/, "")
    .replace(/(!?)\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, (_, image, label) => image ? "" : label)
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\x60([^\x60]+)\x60/g, "$1")
    .replace(/(\*{1,3})([^*]+)\1/g, "$2")
    .replace(/(?<!\w)(_{1,3})([^_]+)\1(?!\w)/g, "$2")
    .replace(/\|/g, " ");
}

export function markdownExcerpt(markdown: string) {
  let fenced = false;
  return markdown.split(/\r?\n/).map((line) => {
    if (/^\s*\x60{3}/.test(line)) {
      fenced = !fenced;
      return "";
    }
    return fenced ? line : plainLine(line);
  }).join(" ").replace(/\s+/g, " ").trim();
}
