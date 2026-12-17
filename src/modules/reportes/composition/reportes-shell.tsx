"use client"

import { Calendar, TrendingUp, AlertCircle } from "lucide-react"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { formatCurrency } from "@/shared/presentation/currency"
import { PAYMENT_METHOD_LABELS } from "@/modules/ventas"
import { useReportWindow } from "../application/use-report-window"
import { useBusinessReport } from "../application/use-business-report"
import { businessReportPort } from "./reportes-ports"
import { ReportQuerySelector } from "../presentation/report-query-selector"
import type { BusinessReportFiscalBucket, FiscalIncidentAvailability } from "../domain/report-read-models"

function formatRangeLabel(startsAt: string, endsAt: string): string {
  try {
    const start = new Date(startsAt).toLocaleDateString("es-AR", {
      day: "2-digit",
      month: "2-digit",
    })
    const end = new Date(endsAt).toLocaleDateString("es-AR", {
      day: "2-digit",
      month: "2-digit",
    })
    return `${start} – ${end}`
  } catch {
    return `${startsAt} – ${endsAt}`
  }
}

function FiscalMetric({
  label,
  bucket,
  availability,
}: {
  label: string
  bucket: BusinessReportFiscalBucket
  availability: FiscalIncidentAvailability
}) {
  return (
    <div className="rounded-lg border border-border px-4 py-3">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="text-xl font-bold text-foreground">{formatCurrency(bucket.amount)}</p>
      <p className="text-xs text-muted-foreground">
        {bucket.sale_count} {bucket.sale_count === 1 ? "venta" : "ventas"}
      </p>
      {availability !== "complete" && (
        <Badge variant="secondary" className="mt-2 text-xs">
          {availability === "degraded" ? "Datos parciales" : "No disponible"}
        </Badge>
      )}
    </div>
  )
}

function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  )
}

export function ReportesShell() {
  const { query, setQuery } = useReportWindow()
  const { report, isLoading, error } = useBusinessReport(businessReportPort, query)

  return (
    <div className="flex flex-col gap-4">
      <ReportQuerySelector query={query} onQueryChange={setQuery} />

      {/* Loading state */}
      {isLoading && <ReportSkeleton />}

      {/* Error state — fail-closed: no partial metrics render */}
      {error && !isLoading && (
        <Card className="rounded-xl border-destructive/30 bg-destructive/10">
          <CardContent className="flex items-center gap-3 p-6">
            <AlertCircle className="size-5 shrink-0 text-destructive" />
            <div>
              <p className="font-semibold text-destructive">No se pudieron cargar los reportes</p>
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Real report data */}
      {report && !isLoading && !error && (
        <>
          {/* Range label */}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Calendar className="size-4" />
            <span>Período: {formatRangeLabel(report.range.startsAt, report.range.endsAt)}</span>
          </div>

          {/* Total collected */}
          <Card className="rounded-xl border-[#006c3a]/30 bg-[#F0F4F2]">
            <CardContent className="flex items-center justify-between p-6">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total cobrado</p>
                <p className="text-3xl font-bold text-foreground">
                  {formatCurrency(report.totalCollectedAmount)}
                </p>
              </div>
              <TrendingUp className="size-10 text-[#006c3a]" />
            </CardContent>
          </Card>

          {/* Fiscal status */}
          <Card className="rounded-xl border-border bg-card">
            <CardHeader>
              <CardTitle className="text-lg">Estado fiscal</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <FiscalMetric label="Fiscal confirmado" bucket={report.fiscal.issued} availability="complete" />
              <FiscalMetric label="No fiscal confirmado" bucket={report.fiscal.none} availability="complete" />
              <FiscalMetric
                label="Fiscal pendiente / incidente"
                bucket={report.fiscal.incident}
                availability={report.fiscalIncidentAvailability}
              />
            </CardContent>
          </Card>

          {/* Payment method breakdown */}
          <Card className="rounded-xl border-border bg-card">
            <CardHeader>
              <CardTitle className="text-lg">Desglose por método de pago</CardTitle>
              <CardDescription>
                Total cobrado por cada método en el período seleccionado
              </CardDescription>
            </CardHeader>
            <CardContent>
              {report.paymentMethodBreakdown.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No se registraron pagos en este período
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {report.paymentMethodBreakdown.map((pm) => (
                    <div
                      key={pm.method}
                      className="flex items-center justify-between rounded-lg border border-border px-4 py-3"
                    >
                      <span className="text-sm font-medium text-foreground">
                        {PAYMENT_METHOD_LABELS[pm.method as keyof typeof PAYMENT_METHOD_LABELS] ?? pm.method}
                      </span>
                      <Badge variant="secondary" className="text-sm font-semibold">
                        {formatCurrency(pm.amount)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Top products */}
          <Card className="rounded-xl border-border bg-card">
            <CardHeader>
              <CardTitle className="text-lg">Productos más vendidos</CardTitle>
              <CardDescription>
                Ranking por unidades vendidas en el período seleccionado
              </CardDescription>
            </CardHeader>
            <CardContent>
              {report.topProducts.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No se vendieron productos en este período
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {report.topProducts.slice(0, 10).map((tp, idx) => (
                    <div
                      key={tp.productId}
                      className="flex items-center justify-between rounded-lg border border-border px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <Badge variant={idx === 0 ? "default" : "secondary"}>{idx + 1}</Badge>
                        <span className="text-sm font-medium text-foreground">{tp.detalle}</span>
                      </div>
                      <span className="text-sm text-muted-foreground">
                        {tp.units_sold} {tp.units_sold === 1 ? "unidad" : "unidades"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
