import "server-only";
import { isIP } from "node:net";
import type { NextRequest } from "next/server";

// API의 IP별 요청 제한에 쓰는 실제 클라이언트 IP. 브라우저가 보낸 X-Client-IP는 쓰지 않는다.
//
// X-Forwarded-For는 클라이언트가 직접 보낼 수 있고 Next도 덮어쓰지 않으므로 기본적으로 신뢰하지 않는다.
// BFF 앞에 신뢰하는 리버스 프록시가 N개 있고 각각 연결 상대의 주소를 오른쪽에 덧붙이도록 설정했을 때만
// TRUSTED_PROXY_HOPS=N으로 켠다. 그때 오른쪽에서 N번째 값이 실제 클라이언트다.
// 설정하지 않으면 "unknown"으로 보낸다(이메일별 제한은 그대로 동작한다).
export function clientIp(request: NextRequest): string {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 0);
  if (!Number.isInteger(hops) || hops < 1) return "unknown";
  const parts = (request.headers.get("x-forwarded-for") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const candidate = parts[parts.length - hops];
  return candidate && isIP(candidate) ? candidate : "unknown";
}
