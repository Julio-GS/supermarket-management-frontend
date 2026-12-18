import type {
  ProviderPurchase,
  ProviderPurchaseInput,
  ProviderPurchasePatch,
  ProviderPurchaseReport,
} from "../domain/provider-purchase"
import type { ReportQuery } from "@/modules/reportes"

export interface ProviderPurchasePort {
  list(): Promise<ProviderPurchase[]>
  create(input: ProviderPurchaseInput): Promise<ProviderPurchase>
  update(id: string, patch: ProviderPurchasePatch): Promise<ProviderPurchase>
  delete(id: string): Promise<void>
  report(query: ReportQuery): Promise<ProviderPurchaseReport>
}
