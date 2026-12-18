import { useQuery } from "@tanstack/react-query"

import { PROVIDER_PURCHASES_REPORT_KEY } from "@/shared/infrastructure/query-keys"
import type { ReportQuery } from "@/modules/reportes"
import type { ProviderPurchaseReport } from "../domain/provider-purchase"
import { providerPurchaseRepository } from "../infrastructure/provider-purchase-repository-instance"

/** Scalar query key so equal queries share cache and changed dates refetch. */
function queryKeyPart(query: ReportQuery | null): readonly (string | null)[] {
  if (query === null) return [null]
  switch (query.kind) {
    case "fixed":
      return ["fixed", query.window]
    case "custom-single-day":
      return ["custom-single-day", query.date]
    case "custom-range":
      return ["custom-range", query.startDate, query.endDate]
  }
}

export function useProviderPurchaseReport(
  query: ReportQuery | null
) {
  const {
    data: report = null,
    isLoading,
    error,
  } = useQuery({
    queryKey: [...PROVIDER_PURCHASES_REPORT_KEY, ...queryKeyPart(query)],
    queryFn: () => providerPurchaseRepository.report(query!),
    enabled: query !== null,
    retry: false,
  })

  return {
    report: report as ProviderPurchaseReport | null,
    isLoading,
    error: error ?? null,
  }
}
