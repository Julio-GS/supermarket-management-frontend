import type { CheckoutPort, CheckoutDraft, CheckoutItemDraft, CatalogLinePriceSnapshot } from "../application/checkout-port";
import type { Sale, SaleItem, PaymentAllocation } from "../domain/sale";
import { parseInvoiceStatus } from "../domain/sale";
import type { PaymentMethodCode } from "../domain/payment-method";
import type { CheckoutErrorCode } from "../domain/checkout-error";
import type { OfflineSaleInput, OfflineSaleItemInput, OfflineSalePaymentInput, OfflineSaleIpcResult } from "@/shared/infrastructure/market-desktop-config";

// ---------------------------------------------------------------------------
// Serialization helpers — convert CheckoutDraft -> OfflineSaleInput
// ---------------------------------------------------------------------------

/**
 * Catalog rows are persisted from the cart price snapshot. The desktop store writes
 * the supplied amounts as-is, so a row without a snapshot must not be sent as zeros.
 */
function requireCatalogSnapshot(productId: string, snapshot: CatalogLinePriceSnapshot | undefined): CatalogLinePriceSnapshot {
  if (!snapshot) {
    const err = new Error(`Falta el precio del producto ${productId} para la venta sin conexión.`) as Error & { code: CheckoutErrorCode };
    err.code = "SERVER_ERROR";
    throw err;
  }
  return snapshot;
}

function serializeCheckoutItem(item: CheckoutItemDraft): OfflineSaleItemInput {
  switch (item.kind) {
    case "catalog-fixed": {
      const snapshot = requireCatalogSnapshot(item.productId, item.priceSnapshot);
      return {
        productId: item.productId,
        name: snapshot.name,
        quantity: item.quantity,
        unitPrice: snapshot.unitPrice,
        subtotal: snapshot.subtotal,
        discountAmount: snapshot.discountAmount,
      };
    }
    case "catalog-manual":
      return {
        productId: item.productId,
        name: item.priceSnapshot?.name ?? item.productId,
        quantity: 1,
        unitPrice: item.lineTotal,
        subtotal: item.lineTotal,
        discountAmount: item.priceSnapshot?.discountAmount ?? "0",
      };
    case "ad-hoc":
      return {
        productId: item.draftId,
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: (parseFloat(item.unitPrice) * item.quantity).toFixed(2),
        discountAmount: "0",
      };
  }
}

function serializePaymentMethod(method: string): string {
  return method;
}

// ---------------------------------------------------------------------------
// Deserialization — convert OfflineSaleIpcResult -> Sale
// ---------------------------------------------------------------------------

function normalizePaymentMethod(method: string): PaymentMethodCode {
  const valid: PaymentMethodCode[] = ["cash", "transfer", "card", "qr"];
  if (valid.includes(method as PaymentMethodCode)) return method as PaymentMethodCode;
  return "cash";
}

function normalizeInvoiceStatus(value: string | undefined): Sale["invoiceStatus"] {
  if (value === "issued" || value === "failed") return value;
  return "none";
}

// ---------------------------------------------------------------------------
// Adapter
// ---------------------------------------------------------------------------

/**
 * Returns true when the desktop offline sales bridge is available
 * and offline mode is ready.
 */
export function isDesktopSalesAvailable(): boolean {
  if (typeof window === "undefined") return false;
  return window.marketDesktop?.sales?.complete !== undefined;
}

/**
 * Desktop offline checkout adapter.
 *
 * Routes non-fiscal sales through the local IPC sales handler.
 * Fiscal/invoice sales return a FISCAL_BLOCKED error.
 */
export function createDesktopCheckoutAdapter(): CheckoutPort {
  return {
    async save(draft: CheckoutDraft): Promise<Sale> {
      const bridge = window.marketDesktop?.sales;
      if (!bridge) {
        const err = new Error("Desktop sales bridge is not available") as Error & { code: CheckoutErrorCode };
        err.code = "SERVER_ERROR";
        throw err;
      }

      const input: OfflineSaleInput = {
        items: draft.items.map(serializeCheckoutItem),
        payments: draft.paymentMethods.map((pm): OfflineSalePaymentInput => ({
          method: serializePaymentMethod(pm.method),
          amount: pm.amount,
        })),
        invoiceRequested: draft.invoiceRequested,
        total: draft.saleTotal,
        manualDiscount: draft.manualDiscount,
      };

      const result: OfflineSaleIpcResult = await bridge.complete(input);

      if (!result.success) {
        if (result.errorCode === "FISCAL_BLOCKED") {
          const err = new Error(result.error ?? "Las ventas con factura requieren conexión. Usá Ticket no fiscal.") as Error & { code: CheckoutErrorCode };
          err.code = "INVOICE_FAILED";
          throw err;
        }
        if (result.errorCode === "OFFLINE_AUTH_REQUIRED") {
          const err = new Error(
            "Sesión offline no disponible. Iniciá sesión con conexión al menos una vez para habilitar el modo sin conexión."
          ) as Error & { code: CheckoutErrorCode };
          err.code = "SERVER_ERROR";
          throw err;
        }
        const err = new Error(result.error ?? "No se pudo completar la venta") as Error & { code: CheckoutErrorCode };
        err.code = "SERVER_ERROR";
        throw err;
      }

      // The complete result already carries the persisted sale details. Use them when
      // present (a persisted sale always has at least one item and one payment). Otherwise
      // use the rows and discount that were sent: the desktop store writes them as-is.
      const s = result.sale!;
      const hasDetails = Array.isArray(s.items) && s.items.length > 0
        && Array.isArray(s.paymentMethods) && s.paymentMethods.length > 0;
      const md = draft.manualDiscount;
      const sentItems: SaleItem[] = input.items.map((item): SaleItem => ({
        productId: item.productId,
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        discountAmount: item.discountAmount,
        appliedPromotions: [],
        appliedPromotionId: null,
        appliedPromotionType: null,
      }));
      const sale: Sale = {
        id: s.id,
        createdAt: s.createdAt,
        updatedAt: s.createdAt,
        customer: s.customer,
        items: hasDetails ? s.items : sentItems,
        total: s.total,
        paymentMethods: (hasDetails ? s.paymentMethods : draft.paymentMethods).map((pm): PaymentAllocation => ({
          method: normalizePaymentMethod(pm.method),
          amount: pm.amount,
        })),
        invoiceStatus: normalizeInvoiceStatus(s.invoiceStatus),
        cae: null,
        caeVto: null,
        cbteNro: null,
        cbteTipo: null,
        ptoVta: null,
        invoiceRequestedAt: null,
        splitTicketGroups: null,
        manualDiscountAmount: hasDetails ? (s.manualDiscountAmount ?? null) : (md?.amount ?? "0.00"),
        manualDiscountModality: hasDetails ? (s.manualDiscountModality ?? null) : (md?.modality ?? null),
        manualDiscountPercentage: hasDetails ? (s.manualDiscountPercentage ?? null) : (md?.modality === "percentage" ? md.percentage : null),
      };

      // Emit warnings if any
      if (result.warnings && result.warnings.length > 0) {
        for (const w of result.warnings) {
          console.warn("[desktop-checkout]", w);
        }
      }

      return sale;
    },
  };
}
