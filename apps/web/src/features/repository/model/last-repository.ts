import { AppError } from "@/lib/http/app-error";

const changeEvent = "crowdians:last-repository-changed";

export function lastRepositoryKey(userId: string) {
  return `crowdians:last-repository:${userId}`;
}

export function readLastRepository(userId: string) {
  try {
    const id = localStorage.getItem(lastRepositoryKey(userId));
    return id && /^[a-zA-Z0-9_-]+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function setLastRepository(userId: string, id: string | null) {
  try {
    const key = lastRepositoryKey(userId);
    if (id === null) localStorage.removeItem(key);
    else localStorage.setItem(key, id);
    // storage 이벤트는 값을 변경한 탭에는 전달되지 않는다.
    window.dispatchEvent(new Event(changeEvent));
  } catch {
    // 저장이 제한된 브라우저에서도 전체 저장소 목록은 열 수 있다.
  }
}

export function subscribeLastRepository(notify: () => void) {
  window.addEventListener(changeEvent, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(changeEvent, notify);
    window.removeEventListener("storage", notify);
  };
}

export function repositoryUnavailable(error: unknown) {
  return error instanceof AppError && (error.status === 403 || error.status === 404);
}

export function repositoryDestination(id: string | null, error: unknown = null) {
  if (!id || error) return "/repositories";
  return `/repositories/${id}?panel=documents`;
}
