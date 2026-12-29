"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/keys";
import { useSession } from "@/features/session/SessionProvider";
import { homeApi } from "../api";

export function useHome() {
  const user = useSession();
  return useQuery({ queryKey: queryKeys.home(user.id), queryFn: homeApi.getHome, staleTime: 30_000 });
}
