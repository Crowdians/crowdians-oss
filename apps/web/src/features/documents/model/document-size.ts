export function documentSize(markdown: string) {
  const bytes = new TextEncoder().encode(markdown).length;
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}
