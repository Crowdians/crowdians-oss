import type { NextRequest } from "next/server";
import { callApi } from "@/server/api-gateway";
import { clearAccount } from "@/server/clear-account";

export async function POST(request: NextRequest) {
  const response = await callApi(request, "POST", "/auth/logout-all");
  if (response.status === 204) clearAccount(response);
  return response;
}
