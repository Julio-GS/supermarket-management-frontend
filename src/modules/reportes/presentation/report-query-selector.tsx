"use client"

import { useState } from "react"
import { Calendar } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { FixedReportWindow, ReportQuery } from "../domain/report-read-models"

const WINDOW_OPTIONS: { value: FixedReportWindow; label: string }[] = [
  { value: "day", label: "Hoy" },
  { value: "week", label: "Semana" },
  { value: "month", label: "Mes" },
]

const CUSTOM_OPTIONS = [
  { value: "single", label: "Un día" },
  { value: "range", label: "Rango" },
] as const

function todayArgentina(): string {
  // Argentina calendar date in YYYY-MM-DD
  const now = new Date()
  // Convert to Argentina time and format
  const argTime = new Date(now.toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" }))
  const y = argTime.getFullYear()
  const m = String(argTime.getMonth() + 1).padStart(2, "0")
  const d = String(argTime.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function isFixedActive(query: ReportQuery, window: FixedReportWindow): boolean {
  return query.kind === "fixed" && query.window === window
}

export interface ReportQuerySelectorProps {
  query: ReportQuery
  onQueryChange: (q: ReportQuery) => void
}

/**
 * Hoy / Semana / Mes buttons plus the "Personalizado" date controls
 * (single day or range). Shared by Reportes and Compras a Proveedores.
 */
export function ReportQuerySelector({ query, onQueryChange }: ReportQuerySelectorProps) {
  const [customMode, setCustomMode] = useState<"single" | "range">("single")
  const [singleDate, setSingleDate] = useState(todayArgentina())
  const [rangeStart, setRangeStart] = useState(todayArgentina())
  const [rangeEnd, setRangeEnd] = useState(todayArgentina())
  const [dateError, setDateError] = useState<string | null>(null)

  const isCustomActive = query.kind === "custom-single-day" || query.kind === "custom-range"

  const handleCustomApply = () => {
    setDateError(null)

    if (customMode === "single") {
      if (!singleDate) {
        setDateError("Seleccioná una fecha")
        return
      }
      onQueryChange({ kind: "custom-single-day", date: singleDate })
    } else {
      if (!rangeStart || !rangeEnd) {
        setDateError("Seleccioná ambas fechas")
        return
      }
      if (rangeEnd < rangeStart) {
        setDateError("La fecha final debe ser igual o posterior a la inicial")
        return
      }
      onQueryChange({ kind: "custom-range", startDate: rangeStart, endDate: rangeEnd })
    }
  }

  return (
    <>
      {/* Window selector */}
      <div className="flex flex-wrap items-center gap-2">
        <Calendar className="size-4 text-muted-foreground" />
        <div className="flex rounded-lg border border-border bg-background p-1">
          {WINDOW_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onQueryChange({ kind: "fixed", window: opt.value })}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                isFixedActive(query, opt.value)
                  ? "bg-[#006c3a] text-white shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Custom date toggle */}
        <button
          type="button"
          onClick={() => {
            if (!isCustomActive) {
              handleCustomApply()
            }
          }}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors border ${
            isCustomActive
              ? "bg-[#006c3a] text-white shadow-sm border-[#006c3a]"
              : "border-border text-muted-foreground hover:text-foreground"
          }`}
        >
          Personalizado
        </button>
      </div>

      {/* Custom date controls */}
      {isCustomActive && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-3">
          {/* Mode toggle */}
          <div className="flex rounded-lg border border-border bg-background p-1">
            {CUSTOM_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setCustomMode(opt.value)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  customMode === opt.value
                    ? "bg-[#006c3a] text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {customMode === "single" ? (
            <div className="flex items-center gap-2">
              <label className="text-sm text-muted-foreground">Fecha:</label>
              <Input
                type="date"
                value={singleDate}
                onChange={(e) => setSingleDate(e.target.value)}
                className="w-44"
              />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <label className="text-sm text-muted-foreground">Desde:</label>
                <Input
                  type="date"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  className="w-44"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-sm text-muted-foreground">Hasta:</label>
                <Input
                  type="date"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  className="w-44"
                />
              </div>
            </>
          )}

          <Button
            type="button"
            size="sm"
            onClick={handleCustomApply}
            className="bg-[#006c3a] hover:bg-[#005a30] text-white"
          >
            Aplicar
          </Button>

          {dateError && (
            <p className="text-sm text-destructive w-full">{dateError}</p>
          )}
        </div>
      )}
    </>
  )
}
