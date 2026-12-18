import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createDesktopCheckoutAdapter } from "../desktop-checkout-adapter";
import type { OfflineSaleInput, OfflineSaleIpcResult } from "@/shared/infrastructure/market-desktop-config";
import type { CheckoutDraft } from "../../application/checkout-port";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mockSalesBridge(completeImpl?: (input: unknown) => Promise<OfflineSaleIpcResult>) {
  const complete = vi.fn();
  if (completeImpl) {
    complete.mockImplementation(completeImpl);
  }

  const get = vi.fn();

   
  (window as any).marketDesktop = { sales: { complete, get } };

  return { complete, get };
}

function clearSalesBridge() {
   
  delete (window as any).marketDesktop;
}

const nonFiscalCheckout: CheckoutDraft = {
  items: [
    {
      kind: "catalog-fixed" as const,
      productId: "prod-1",
      quantity: 2,
      priceSnapshot: { name: "Manzana Roja", unitPrice: "100.00", subtotal: "200.00", discountAmount: "0.00" },
    },
  ],
  paymentMethods: [{ method: "cash", amount: "200.00" }],
  invoiceRequested: false,
  saleTotal: "200.00",
};

const fiscalCheckout: CheckoutDraft = {
  ...nonFiscalCheckout,
  invoiceRequested: true,
};

function successResult(): OfflineSaleIpcResult {
  return {
    success: true,
    sale: {
      id: "sale-123",
      total: "200.00",
      customer: "Mostrador",
      invoiceStatus: "none" as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [] as never[],
      paymentMethods: [] as never[],
      splitTicketGroups: null,
      cae: null as string | null,
      caeVto: null as string | null,
      cbteNro: null as string | null,
      cbteTipo: null as string | null,
      ptoVta: null as string | null,
      invoiceRequestedAt: null as string | null,
    },
    warnings: [],
  };
}

function fiscalBlockedResult(): OfflineSaleIpcResult {
  return {
    success: false,
    error: "Fiscal/invoice sales are not available offline.",
    errorCode: "FISCAL_BLOCKED",
  };
}

function negativeStockResult(): OfflineSaleIpcResult {
  return {
    success: true,
    sale: {
      id: "sale-456",
      total: "1000.00",
      customer: "Mostrador",
      invoiceStatus: "none" as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [] as never[],
      paymentMethods: [] as never[],
      splitTicketGroups: null,
      cae: null as string | null,
      caeVto: null as string | null,
      cbteNro: null as string | null,
      cbteTipo: null as string | null,
      ptoVta: null as string | null,
      invoiceRequestedAt: null as string | null,
    },
    warnings: ["Negative stock for product prod-1 (Test): balance is -5. Will be reconciled on sync."],
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("createDesktopCheckoutAdapter", () => {
  beforeEach(() => {
    clearSalesBridge();
  });

  afterEach(() => {
    clearSalesBridge();
  });

  describe("non-fiscal offline sale", () => {
    it("completes a non-fiscal sale via IPC and returns a Sale", async () => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));

      const adapter = createDesktopCheckoutAdapter();
      const sale = await adapter.save(nonFiscalCheckout);

      expect(sale).toBeDefined();
      expect(sale.id).toBe("sale-123");
      expect(sale.total).toBe("200.00");
      expect(complete).toHaveBeenCalledTimes(1);
    });

    it("passes invoiceRequested: false to the IPC bridge", async () => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));

      const adapter = createDesktopCheckoutAdapter();
      await adapter.save(nonFiscalCheckout);

      const input = complete.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
      expect(input).toBeDefined();
      expect(input!.invoiceRequested).toBe(false);
    });

    it("passes items and payments to the IPC bridge", async () => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));

      const adapter = createDesktopCheckoutAdapter();
      await adapter.save(nonFiscalCheckout);

      const input = complete.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
      expect(input).toBeDefined();
      expect(input!.items).toHaveLength(1);
      expect(input!.payments).toHaveLength(1);
    });

    it("returns sale items in the domain Sale shape", async () => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));

      const adapter = createDesktopCheckoutAdapter();
      const sale = await adapter.save(nonFiscalCheckout);

      expect(sale.items).toHaveLength(1);
      expect(sale.paymentMethods).toHaveLength(1);
      expect(sale.paymentMethods[0].method).toBe("cash");
    });
  });

  describe("fiscal sale blocking", () => {
    it("throws when the IPC bridge returns FISCAL_BLOCKED", async () => {
      mockSalesBridge(() => Promise.resolve(fiscalBlockedResult()));

      const adapter = createDesktopCheckoutAdapter();
      await expect(adapter.save(fiscalCheckout)).rejects.toThrow("Fiscal");
    });

    it("throws with INVOICE_FAILED error code for fiscal blocking", async () => {
      mockSalesBridge(() => Promise.resolve(fiscalBlockedResult()));

      const adapter = createDesktopCheckoutAdapter();
      try {
        await adapter.save(fiscalCheckout);
        expect.unreachable("Expected error");
      } catch (err) {
        expect((err as Error & { code?: string }).code).toBe("INVOICE_FAILED");
      }
    });
  });

  describe("negative stock warning visibility", () => {
    it("completes the sale successfully even with negative stock warnings", async () => {
      mockSalesBridge(() => Promise.resolve(negativeStockResult()));

      const adapter = createDesktopCheckoutAdapter();
      const sale = await adapter.save(nonFiscalCheckout);

      expect(sale).toBeDefined();
      expect(sale.id).toBe("sale-456");
    });

    it("logs warnings via console.warn (does not throw)", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockSalesBridge(() => Promise.resolve(negativeStockResult()));

      const adapter = createDesktopCheckoutAdapter();
      await adapter.save(nonFiscalCheckout);

      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe("isDesktopSalesAvailable", () => {
    it("returns true when marketDesktop.sales.complete exists", async () => {
      const { isDesktopSalesAvailable } = await import("../desktop-checkout-adapter");
      mockSalesBridge(() => Promise.resolve(successResult()));
      expect(isDesktopSalesAvailable()).toBe(true);
    });

    it("returns false when marketDesktop.sales is undefined", async () => {
      const { isDesktopSalesAvailable } = await import("../desktop-checkout-adapter");
      clearSalesBridge();
      expect(isDesktopSalesAvailable()).toBe(false);
    });
  });

  describe("saleTotal overpayment source of truth", () => {
    it("uses draft.saleTotal instead of summing payments for offline total", async () => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));

      const adapter = createDesktopCheckoutAdapter();

      // sale total is 3500 but cash tendered is 4000
      const overpaymentCheckout: CheckoutDraft = {
        items: [
          {
            kind: "catalog-fixed" as const,
            productId: "prod-1",
            quantity: 1,
            priceSnapshot: { name: "Manzana Roja", unitPrice: "3500.00", subtotal: "3500.00", discountAmount: "0.00" },
          },
        ],
        paymentMethods: [{ method: "cash", amount: "4000.00" }],
        invoiceRequested: false,
        saleTotal: "3500.00",
      };

      await adapter.save(overpaymentCheckout);

      const input = complete.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
      expect(input).toBeDefined();
      // Must use saleTotal, not the payment sum (4000)
      expect(input!.total).toBe("3500.00");
    });
  });

  describe("restart-safe persistence simulation", () => {
    it("resolves to a Sale with a stable ID that could survive a restart lookup", async () => {
      const saleId = "offline-sale-restart-99";
      const { complete, get } = mockSalesBridge((input) => {
        // Return success for both complete and get
        return Promise.resolve({
          success: true,
          sale: {
            id: saleId,
            total: "300.00",
            customer: "Mostrador",
            invoiceStatus: "none" as const,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            items: [] as never[],
            paymentMethods: [] as never[],
            splitTicketGroups: null,
            cae: null as string | null,
            caeVto: null as string | null,
            cbteNro: null as string | null,
            cbteTipo: null as string | null,
            ptoVta: null as string | null,
            invoiceRequestedAt: null as string | null,
          },
        });
      });

      // Also mock get to return a successful lookup
      get.mockResolvedValue({
        success: true,
        sale: {
          id: saleId,
          total: "300.00",
          customer: "Mostrador",
          invoiceStatus: "none",
          createdAt: new Date().toISOString(),
        },
      });

      const adapter = createDesktopCheckoutAdapter();
      const sale = await adapter.save(nonFiscalCheckout);

      expect(sale.id).toBe(saleId);

      // Simulate a "restart" by looking up the sale from IPC
      const lookupResult = await get(saleId);
      expect(lookupResult.success).toBe(true);
      expect(lookupResult.sale?.id).toBe(saleId);
    });
  });

  describe("catalog price snapshot on offline sale rows", () => {
    const snapshotCheckout: CheckoutDraft = {
      items: [
        {
          kind: "catalog-fixed",
          productId: "prod-1",
          quantity: 2,
          priceSnapshot: { name: "Manzana Roja", unitPrice: "1.20", subtotal: "2.40", discountAmount: "0.24" },
        },
      ],
      paymentMethods: [{ method: "card", amount: "2.16" }],
      invoiceRequested: false,
      saleTotal: "2.16",
    };

    it("sends the cart price snapshot for catalog-fixed rows instead of zeros", async () => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));

      await createDesktopCheckoutAdapter().save(snapshotCheckout);

      const input = complete.mock.calls[0]?.[0] as OfflineSaleInput;
      expect(input.items[0]).toEqual({
        productId: "prod-1",
        name: "Manzana Roja",
        quantity: 2,
        unitPrice: "1.20",
        subtotal: "2.40",
        discountAmount: "0.24",
      });
    });

    it("fails closed without sending a catalog row that lacks a price snapshot", async () => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));
      const withoutSnapshot: CheckoutDraft = {
        ...snapshotCheckout,
        items: [{ kind: "catalog-fixed", productId: "prod-1", quantity: 2 }],
      };

      await expect(createDesktopCheckoutAdapter().save(withoutSnapshot)).rejects.toMatchObject({
        code: "SERVER_ERROR",
      });
      expect(complete).not.toHaveBeenCalled();
    });

    it("maps persisted items and payments from the complete result without a second IPC read", async () => {
      const { get } = mockSalesBridge(() => Promise.resolve({
        success: true,
        sale: {
          ...successResult().sale!,
          items: [
            {
              productId: "prod-1",
              name: "Manzana Roja",
              quantity: 2,
              unitPrice: "1.20",
              subtotal: "2.40",
              discountAmount: "0.24",
              appliedPromotions: [],
              appliedPromotionId: null,
              appliedPromotionType: null,
            },
          ],
          paymentMethods: [{ method: "card", amount: "2.16" }],
        },
      }));

      const sale = await createDesktopCheckoutAdapter().save(snapshotCheckout);

      expect(get).not.toHaveBeenCalled();
      expect(sale.items[0]).toMatchObject({ productId: "prod-1", name: "Manzana Roja", unitPrice: "1.20", subtotal: "2.40", discountAmount: "0.24" });
      expect(sale.paymentMethods).toEqual([{ method: "card", amount: "2.16" }]);
    });

    it("falls back to the sent rows when the complete result carries no details", async () => {
      const { get } = mockSalesBridge(() => Promise.resolve(successResult()));

      const sale = await createDesktopCheckoutAdapter().save(snapshotCheckout);

      expect(get).not.toHaveBeenCalled();
      expect(sale.items[0]).toMatchObject({ name: "Manzana Roja", unitPrice: "1.20", subtotal: "2.40", discountAmount: "0.24" });
      expect(sale.paymentMethods).toEqual([{ method: "card", amount: "2.16" }]);
    });

    it("sends the sale-level manual discount to the IPC bridge when the draft carries one", async () => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));
      const draft: CheckoutDraft = {
        ...snapshotCheckout,
        manualDiscount: { modality: "percentage", percentage: "10", amount: "0.22" },
      };

      await createDesktopCheckoutAdapter().save(draft);

      const input = complete.mock.calls[0]?.[0] as OfflineSaleInput;
      expect(input.manualDiscount).toEqual({ modality: "percentage", percentage: "10", amount: "0.22" });
      expect(input.items[0].discountAmount).toBe("0.24");
    });

    it("maps the persisted manual discount from the complete result onto the Sale", async () => {
      mockSalesBridge(() => Promise.resolve({
        success: true,
        sale: {
          ...successResult().sale!,
          items: [{ productId: "prod-1", name: "Manzana Roja", quantity: 2, unitPrice: "1.20", subtotal: "2.40", discountAmount: "0.24", appliedPromotions: [], appliedPromotionId: null, appliedPromotionType: null }],
          paymentMethods: [{ method: "card", amount: "2.16" }],
          manualDiscountAmount: "0.22",
          manualDiscountModality: "percentage",
          manualDiscountPercentage: "10",
        },
      }));

      const sale = await createDesktopCheckoutAdapter().save(snapshotCheckout);

      expect(sale).toMatchObject({ manualDiscountAmount: "0.22", manualDiscountModality: "percentage", manualDiscountPercentage: "10" });
    });

    it("keeps the sent manual discount on the Sale when the complete result carries no details", async () => {
      mockSalesBridge(() => Promise.resolve(successResult()));
      const draft: CheckoutDraft = {
        ...snapshotCheckout,
        manualDiscount: { modality: "fixed", amount: "1.00" },
      };

      const sale = await createDesktopCheckoutAdapter().save(draft);

      expect(sale).toMatchObject({ manualDiscountAmount: "1.00", manualDiscountModality: "fixed", manualDiscountPercentage: null });
    });

    it("reports a confirmed zero manual discount when none was captured", async () => {
      mockSalesBridge(() => Promise.resolve(successResult()));

      const sale = await createDesktopCheckoutAdapter().save(snapshotCheckout);

      expect(sale).toMatchObject({ manualDiscountAmount: "0.00", manualDiscountModality: null, manualDiscountPercentage: null });
    });

    it.each(["cash", "transfer", "card", "qr"] as const)("sends %s payments offline without a connectivity gate", async (method) => {
      const { complete } = mockSalesBridge(() => Promise.resolve(successResult()));
      const draft: CheckoutDraft = { ...snapshotCheckout, paymentMethods: [{ method, amount: "2.16" }] };

      const sale = await createDesktopCheckoutAdapter().save(draft);

      const input = complete.mock.calls[0]?.[0] as OfflineSaleInput;
      expect(input.payments).toEqual([{ method, amount: "2.16" }]);
      expect(sale.paymentMethods).toEqual([{ method, amount: "2.16" }]);
    });
  });
});
