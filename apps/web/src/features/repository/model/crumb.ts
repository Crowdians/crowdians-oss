export const repositorySections = [
  { slug: "", label: "개요", icon: "M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z" },
  { slug: "documents", label: "문서", icon: "M5 2H14L19 7V22H5ZM14 2V7H19M9 12H15M9 16H14" },
  { slug: "inbox", label: "검토함", icon: "M3 13L6 4H18L21 13V20H3Z M3 13H8L10 16H14L16 13H21" },
  { slug: "graph", label: "그래프", icon: "M15 5A3 3 0 1 1 9 5A3 3 0 1 1 15 5 M8 18A3 3 0 1 1 2 18A3 3 0 1 1 8 18 M22 18A3 3 0 1 1 16 18A3 3 0 1 1 22 18 M6 15L10 8M18 15L14 8M8 18H16" },
  { slug: "timeline", label: "타임라인", icon: "M3 11A9 9 0 1 1 5 18M3 5V11H9M12 7V12L16 14" },
  { slug: "connect", label: "연결", icon: "M10 14A5 5 0 0 0 17 14L21 10A5 5 0 0 0 14 3L11 6M14 10A5 5 0 0 0 7 10L3 14A5 5 0 0 0 10 21L13 18" },
] as const;

export const repositoryNavigation = [
  ...repositorySections,
  { slug: "settings", label: "저장소 설정", icon: "M3 6H7M11 6H21M3 12H13M17 12H21M3 18H5M9 18H21M11 6A2 2 0 1 1 7 6A2 2 0 1 1 11 6M17 12A2 2 0 1 1 13 12A2 2 0 1 1 17 12M9 18A2 2 0 1 1 5 18A2 2 0 1 1 9 18" },
] as const;

export function sectionFor(pathname: string) {
  const slug = pathname.startsWith("/documents/") ? "documents" : pathname.split("/")[3];
  return repositoryNavigation.find((section) => section.slug === slug) ?? repositorySections[0];
}
