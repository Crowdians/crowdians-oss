export function cleanSnippet(snippet: string): string {
  const inlineCode: string[] = [];
  const protectedText = snippet
    .replace(/^[ \t]*(?:```|~~~).*$/gm, "")
    .replace(/`([^`\n]+)`/g, (_, code: string) => {
      const index = inlineCode.push(code) - 1;
      return `\u0000CODE${index}\u0000`;
    });

  return protectedText
    .replace(/^[ \t]*(?:>[ \t]*)*(?:[-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/gm, "")
    .replace(/^[ \t]*>[ \t]*/gm, "")
    .replace(/(^|\s)#{1,6}[ \t]+/g, "$1")
    .replace(/!?\[([^\]\n]+)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, "$1")
    .replace(/^([^\[\n]*?)\]\([^)\s\n]*\)?/g, "$1")
    .replace(/!?\[([^\]\n]*)\]?\([^)\n]*$/g, "$1")
    .replace(/\[\[|\]\]|`+|\*\*|~~/g, "")
    .replace(/(?<![\p{L}\p{N}])(_{1,2}|\*)(\S(?:.*?\S)?)\1(?![\p{L}\p{N}])/gu, "$2")
    .replace(/\u0000CODE(\d+)\u0000/g, (_, index: string) => inlineCode[Number(index)] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}
