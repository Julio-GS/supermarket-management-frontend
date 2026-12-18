import { apiRequest } from "@/shared/infrastructure/api-client"
import type { BusinessReportPort } from "../application/business-report-port"
import type { BusinessReport, ReportQuery } from "../domain/report-read-models"
import { argentinaLocalDayToUtcRange } from "../domain/argentina-date-boundary"

/** Query-string params (no leading "?") for a ReportQuery, shared by every report endpoint. */
export function buildReportQueryParams(query: ReportQuery): string {
  switch (query.kind) {
    case "fixed":
      return `window=${query.window}`
    case "custom-single-day": {
      const range = argentinaLocalDayToUtcRange(query.date)
      return `from=${range.from}&to=${range.to}`
    }
    case "custom-range": {
      const start = argentinaLocalDayToUtcRange(query.startDate)
      const end = argentinaLocalDayToUtcRange(query.endDate)
      return `from=${start.from}&to=${end.to}`
    }
  }
}

export function createApiBusinessReportAdapter(): BusinessReportPort {
  return {
    async getReport(query: ReportQuery): Promise<BusinessReport> {
      const data = await apiRequest<BusinessReport>(`/reports?${buildReportQueryParams(query)}`)
      return data
    },
  }
}
