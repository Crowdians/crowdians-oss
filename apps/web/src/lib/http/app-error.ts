export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** 실패한 요청의 경로(BFF 기준). 인증 폼 오류와 세션 만료를 구분할 때 쓴다. */
    readonly url?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** 요금제 저장 용량을 넘어 새 수정본을 저장하지 못한 경우. */
export const isStorageFull = (error: unknown) => error instanceof AppError && error.code === "storage_limit_exceeded";
