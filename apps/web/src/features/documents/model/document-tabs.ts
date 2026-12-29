export type DocumentTab = { documentId: string; title: string };

export function updateTabs(list: DocumentTab[], tab: DocumentTab, add: boolean) {
  const existing = list.find(item => item.documentId === tab.documentId);
  if (!existing) return add ? [...list, tab] : list;
  if (existing.title === tab.title) return list;
  return list.map(item => item === existing ? tab : item);
}

export function adjacentHref(list: DocumentTab[], id: string, repositoryId: string) {
  const index = list.findIndex(tab => tab.documentId === id);
  const next = list[index + 1] ?? list[index - 1];
  return next ? "/documents/" + next.documentId : "/repositories/" + repositoryId;
}
