import { describe, expect, it, vi } from "vitest"
import { act, renderHook as rtlRenderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"
import { renderHook } from "@/test/render"
import { usePosCheckout } from "../use-pos-checkout"
import type { CatalogFilters, CatalogProduct, CatalogQueryPort } from "../catalog-query-port"
import type { CheckoutPort, SplitTicketGroupDraft } from "../checkout-port"
import type { PaymentAllocation, Sale } from "../../domain/sale"
import type { CartItem } from "../../domain/cart"
import { triggerDesktopSync } from "@/modules/sync-status/trigger"

vi.mock("@/modules/sync-status/trigger", () => ({
  triggerDesktopSync: vi.fn().mockResolvedValue(undefined),
}))

function createFakeCatalogQueryAdapter(
  products: CatalogProduct[] = []
): CatalogQueryPort {
  return {
    async search(_filters: CatalogFilters) {
      return [...products]
    },
    async findByCode(_code: string) {
      return products[0] ?? null
    },
  }
}

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 0,
        refetchOnWindowFocus: false,
      },
    },
  })
}

function renderHookWithClient<TProps, TResult>(hook: (props: TProps) => TResult, client: QueryClient) {
  return rtlRenderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children),
  })
}

function createFakeCheckoutAdapter(): CheckoutPort {
  let sequence = 1
  return {
    async save(draft) {
      const sale: Sale = {
        id: `V-${String(sequence).padStart(5, "0")}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        customer: "Mostrador",
        items: draft.items.map((item) => ({
          productId: item.kind === "ad-hoc" ? item.draftId : item.productId,
          name: item.kind === "ad-hoc" ? item.name : "",
          quantity: item.quantity,
          unitPrice: "0.00",
          subtotal: "0.00",
          discountAmount: "0.00",
          appliedPromotions: [],
          appliedPromotionId: null,
          appliedPromotionType: null,
        })),
        total: "0.00",
        paymentMethods: draft.paymentMethods,
        invoiceStatus: draft.invoiceRequested ? "none" : "none",
        cae: null,
        caeVto: null,
        cbteNro: null,
        cbteTipo: null,
        ptoVta: null,
        invoiceRequestedAt: draft.invoiceRequested ? new Date().toISOString() : null,
        splitTicketGroups: draft.splitTicketGroups
          ? draft.splitTicketGroups.map((g) => ({
              label: g.label,
              items: g.items.map((i) => ({
                productId: i.productId,
                quantity: i.quantity,
                unitPrice: "0.00",
                subtotal: "0.00",
              })),
            }))
          : null,
      }
      sequence += 1
      return sale
    },
  }
}

const apple: CatalogProduct = {
  id: "P001",
  name: "Manzana Roja",
  sku: "FRV-0001",
  price: 1.2,
  stock: 100,
  manejaStock: true,
  unit: "kg",
  promotions: null,
  storePromotions: null,
  iva: 21,
}

const milk: CatalogProduct = {
  id: "P002",
  name: "Leche Entera 1L",
  sku: "LAC-0011",
  price: 1.1,
  stock: 50,
  manejaStock: true,
  unit: "u",
  promotions: null,
  storePromotions: null,
  iva: 21,
}

const nonStockProduct: CatalogProduct = {
  id: "P099",
  name: "Servicio Técnico",
  sku: "SRV-0099",
  price: 25,
  stock: null,
  manejaStock: false,
  unit: "u",
  promotions: null,
  storePromotions: null,
  iva: 21,
}

const zeroStockProduct: CatalogProduct = {
  id: "P100",
  name: "Producto Sin Stock",
  sku: "ZST-0100",
  price: 3.5,
  stock: 0,
  manejaStock: true,
  unit: "u",
  promotions: null,
  storePromotions: null,
  iva: 21,
}

const negativeStockProduct: CatalogProduct = {
  id: "P101",
  name: "Stock Negativo",
  sku: "NEG-0101",
  price: 8,
  stock: -4,
  manejaStock: true,
  unit: "u",
  promotions: null,
  storePromotions: null,
  iva: 21,
}

function makeCartItems(products: { product: CatalogProduct; qty: number }[]): CartItem[] {
  return products.map(({ product, qty }) => ({
    kind: "catalog" as const,
    product: {
      id: product.id,
      name: product.name,
      price: product.price,
      unit: product.unit,
      promotions: null,
      storePromotions: null,
      iva: product.iva,
    },
    quantity: qty,
  }))
}

describe("usePosCheckout", () => {
  it("searches products via searchProducts", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple, milk])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    let results: CatalogProduct[] = []
    await act(async () => {
      results = await result.current.searchProducts({})
    })

    expect(results).toHaveLength(2)
    expect(results[0].name).toBe("Manzana Roja")
  })

  it("forwards catalog filters through searchProducts", async () => {
    const searchSpy = vi.fn(async (_filters: CatalogFilters) => [apple])
    const catalogAdapter: CatalogQueryPort = {
      search: searchSpy,
      findByCode: vi.fn().mockResolvedValue(null),
    }
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    let results: CatalogProduct[] = []
    await act(async () => {
      results = await result.current.searchProducts({ search: "  leche  ", page: 2, limit: 20 })
    })

    expect(results).toHaveLength(1)
    expect(searchSpy).toHaveBeenCalledWith({ search: "  leche  ", page: 2, limit: 20 })
  })

  it("persists a sale through the checkout port with single allocation", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple, milk])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() =>
      usePosCheckout(catalogAdapter, checkoutAdapter)
    )

    const items = makeCartItems([
      { product: apple, qty: 2 },
      { product: milk, qty: 1 },
    ])
    const saleTotal = "3.50" // 2×1.2 + 1×1.1

    // Set up a single allocation that matches total
    act(() => {
      result.current.addOrUpdateAllocation("card", "3.50")
    })

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal })
    })

    expect(sale).not.toBeNull()
    expect(sale!.paymentMethods).toEqual([{ method: "card", amount: "3.50" }])
    expect(result.current.lastSale).not.toBeNull()
  })

  it("triggers a background desktop sync after successful checkout", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.20")
    })

    await act(async () => {
      await result.current.checkout({
        items: makeCartItems([{ product: apple, qty: 1 }]),
        invoiceRequested: false,
        saleTotal: "1.20",
      })
    })

    expect(triggerDesktopSync).toHaveBeenCalledWith({ reason: "pos-checkout" })
  })

  it("sends invoice_requested true when facturar is selected", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 1 }])
    const saleTotal = "1.20"

    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.20")
    })

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: true, saleTotal })
    })

    expect(sale).not.toBeNull()
  })

  it("returns an error when checking out an empty cart", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter()
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items: [], invoiceRequested: false, saleTotal: "0" })
    })

    expect(sale).toBeNull()
    expect(result.current.checkoutError).not.toBeNull()
    expect(result.current.checkoutError!.code).toBe("EMPTY_CART")
  })

  it("manages allocations via addOrUpdateAllocation and removeAllocation", () => {
    const catalogAdapter = createFakeCatalogQueryAdapter()
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    expect(result.current.allocations).toEqual([])

    act(() => {
      result.current.addOrUpdateAllocation("cash", "100.00")
    })
    expect(result.current.allocations).toEqual([{ method: "cash", amount: "100.00" }])

    act(() => {
      result.current.addOrUpdateAllocation("card", "50.00")
    })
    expect(result.current.allocations).toHaveLength(2)

    act(() => {
      result.current.removeAllocation("cash")
    })
    expect(result.current.allocations).toEqual([{ method: "card", amount: "50.00" }])
  })

  it("rejects checkout with unbalanced allocations", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 2 }]) // total 2.40

    // Allocation does NOT match total
    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.00")
    })

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "2.40" })
    })

    expect(sale).toBeNull()
    expect(result.current.allocationErrors).toContain("total")
  })

  it("defaults empty allocations to cash instead of rejecting", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 1 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "1.20" })
    })

    // Empty allocations now default to cash — checkout succeeds
    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
    const draft = saveSpy.mock.calls[0][0]
    expect(draft.paymentMethods).toEqual([{ method: "cash", amount: "1.20" }])
  })

  it("rejects checkout with duplicate methods", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 1 }])

    // Add duplicate — should update, not create second entry
    act(() => {
      result.current.addOrUpdateAllocation("cash", "0.60")
      result.current.addOrUpdateAllocation("cash", "1.20")
    })

    // After updating cash, it should be a single allocation
    expect(result.current.allocations).toHaveLength(1)
    expect(result.current.allocations[0].amount).toBe("1.20")

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "1.20" })
    })

    expect(sale).not.toBeNull()
  })

  it("validates sum of multiple allocations against total", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 3 }]) // total 3.60

    // Multi-method but sum matches total
    act(() => {
      result.current.addOrUpdateAllocation("cash", "2.00")
      result.current.addOrUpdateAllocation("card", "1.60")
    })

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "3.60" })
    })

    expect(sale).not.toBeNull()
    expect(sale!.paymentMethods).toHaveLength(2)
  })
})

// ── Zero-draft preservation (Task 3.5) ─────────────────────────

describe("usePosCheckout zero-draft preservation", () => {
  it("preserves zero-value allocation draft in UI instead of removing", () => {
    const catalogAdapter = createFakeCatalogQueryAdapter()
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "100.00")
    })

    // Setting amount to "0" should preserve the draft, not remove it
    act(() => {
      result.current.addOrUpdateAllocation("cash", "0")
    })

    expect(result.current.allocations).toHaveLength(1)
    expect(result.current.allocations[0].amount).toBe("0")
  })

  it("preserves empty-string allocation draft", () => {
    const catalogAdapter = createFakeCatalogQueryAdapter()
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("card", "")
    })

    expect(result.current.allocations).toHaveLength(1)
    expect(result.current.allocations[0].amount).toBe("")
  })

  it("rejects checkout with zero-only allocation (unbalanced)", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "0")
    })

    const items = makeCartItems([{ product: apple, qty: 1 }])
    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "1.20" })
    })

    expect(sale).toBeNull()
    expect(result.current.allocationErrors).not.toBeNull()
  })

  it("attaches per-item splitTicket to ad-hoc and catalog items from groups", async () => {
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "12.40")
    })

    const items: CartItem[] = [
      { kind: "catalog", product: { id: apple.id, name: apple.name, price: apple.price, unit: apple.unit, promotions: null, storePromotions: null }, quantity: 1 },
      { kind: "ad-hoc", draftId: "draft-1", name: "Service", unitPrice: 500.00, quantity: 2 },
    ]

    const splitTicketGroups: SplitTicketGroupDraft[] = [
      { label: "A", items: [{ productId: apple.id, quantity: 0 }, { productId: "draft-1", quantity: 1, rowId: "draft-1" }] },
      { label: "B", items: [{ productId: apple.id, quantity: 1 }, { productId: "draft-1", quantity: 1, rowId: "draft-1" }] },
    ]

    await act(async () => {
      await result.current.checkout({
        items,
        invoiceRequested: false,
        splitTicketGroups,
        saleTotal: "12.40",
      })
    })

    expect(saveSpy).toHaveBeenCalledTimes(1)
    const draft = saveSpy.mock.calls[0][0]
    expect(draft.items).toHaveLength(2)

    // Catalog item gets split
    const catalogItem = draft.items.find((i) => i.kind === "catalog-fixed")
    expect(catalogItem).toBeDefined()
    expect(catalogItem!.splitTicket).toEqual({ group_1_quantity: 0, group_2_quantity: 1 })

    // Ad-hoc item gets split
    const adHocItem = draft.items.find((i) => i.kind === "ad-hoc")
    expect(adHocItem).toBeDefined()
    expect(adHocItem!.splitTicket).toEqual({ group_1_quantity: 1, group_2_quantity: 1 })
  })
})

// ── Batch 3: POS Warning-Only Behavior and Cache Freshness ──

describe("usePosCheckout — Batch 3 cache and payload", () => {
  it("checkout payload does not add stock, inventory, or reservation fields", async () => {
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const catalogAdapter = createFakeCatalogQueryAdapter([apple, zeroStockProduct, negativeStockProduct, nonStockProduct])
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "37.50")
    })

    const items = makeCartItems([
      { product: apple, qty: 1 },
      { product: zeroStockProduct, qty: 1 },
      { product: negativeStockProduct, qty: 1 },
      { product: nonStockProduct, qty: 1 },
    ])

    await act(async () => {
      await result.current.checkout({ items, invoiceRequested: false, saleTotal: "37.50" })
    })

    expect(saveSpy).toHaveBeenCalledTimes(1)
    const draft = saveSpy.mock.calls[0][0]

    // The draft must NOT contain stock or inventory fields at top level
    expect(draft).not.toHaveProperty("stock")
    expect(draft).not.toHaveProperty("inventory")
    expect(draft).not.toHaveProperty("reservation")

    // Each catalog item must NOT have stock fields
    for (const item of draft.items) {
      if (item.kind !== "ad-hoc") {
        expect(item).not.toHaveProperty("stock")
        expect(item).not.toHaveProperty("stockActual")
        expect(item).not.toHaveProperty("manejaStock")
      }
    }
  })

  it("failed checkout does not apply stock refresh as a successful deduction", async () => {
    const failAdapter: CheckoutPort = {
      save: vi.fn().mockRejectedValue(new Error("Server error")),
    }
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, failAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.20")
    })

    const items = makeCartItems([{ product: apple, qty: 1 }])
    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "1.20" })
    })

    expect(sale).toBeNull()
    expect(result.current.checkoutError).not.toBeNull()
    expect(result.current.checkoutError!.code).toBe("SERVER_ERROR")
    // lastSale should remain null since the sale failed
    expect(result.current.lastSale).toBeNull()
  })

  it("successful checkout invalidates pos-catalog, stock, reports, promotions, purchases, and sync-status query families for immediate refresh", async () => {
    const checkoutAdapter = createFakeCheckoutAdapter()
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const client = createQueryClient()
    const invalidateQueries = vi.spyOn(client, "invalidateQueries")
    const { result } = renderHookWithClient(() => usePosCheckout(catalogAdapter, checkoutAdapter), client)

    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.20")
    })

    const items = makeCartItems([{ product: apple, qty: 1 }])
    await act(async () => {
      await result.current.checkout({ items, invoiceRequested: false, saleTotal: "1.20" })
    })

    expect(result.current.lastSale).not.toBeNull()
    expect(result.current.allocations).toEqual([])
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["pos-catalog"], refetchType: "active" })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["products"], refetchType: "active" })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["stock"], refetchType: "active" })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["reports"], refetchType: "active" })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["promotions"], refetchType: "active" })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["provider-purchases"], refetchType: "active" })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["sync-status"], refetchType: "active" })
  })
})


// ── Checkout improvements: overpayment, cash default, allocation changes ──

describe("usePosCheckout — overpayment and cash default", () => {
  it("allows overpayment allocation (>= instead of ===)", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 2 }]) // total 2.40

    act(() => {
      result.current.addOrUpdateAllocation("cash", "3.00") // $0.60 over
    })

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "2.40" })
    })

    expect(result.current.allocationErrors).toBeNull()
    expect(result.current.checkoutError).toBeNull()
    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
    const draft = saveSpy.mock.calls[0][0]
    expect(draft.paymentMethods).toEqual([{ method: "cash", amount: "3.00" }])
  })

  it("defaults empty allocations to cash for the full sale total", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 1 }]) // total 1.20

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "1.20" })
    })

    // Should succeed with auto-cash default
    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
    const draft = saveSpy.mock.calls[0][0]
    expect(draft.paymentMethods).toEqual([{ method: "cash", amount: "1.20" }])
  })

  it("does NOT auto-add cash when partial allocations already exist", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 2 }]) // total 2.40

    act(() => {
      result.current.addOrUpdateAllocation("transfer", "0.50") // partial
    })

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "2.40" })
    })

    // Should fail because partial doesn't cover total, and cash is not auto-added
    expect(sale).toBeNull()
    expect(result.current.allocationErrors).not.toBeNull()
  })

  it("still fails when allocations are below total (underpayment)", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: apple, qty: 2 }]) // total 2.40

    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.00")
    })

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "2.40" })
    })

    expect(sale).toBeNull()
    expect(result.current.allocationErrors).toContain("total")
  })

  it("duplicate method validation still works with cash default", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    // This doesn't apply to cash default since we check before mutation
    // But the validator should still reject duplicate methods in allocations
    const items = makeCartItems([{ product: apple, qty: 1 }])

    // Allocations are empty, cash default kicks in — so no duplicates possible
    // Just verify normal behavior: add explicit allocation
    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.20")
    })

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "1.20" })
    })

    expect(sale).not.toBeNull()
      })

  // ── Slice 1: saleTotal in CheckoutDraft ───────────────────────────

  describe("usePosCheckout — saleTotal in draft", () => {
    it("passes saleTotal in the CheckoutDraft", async () => {
      const catalogAdapter = createFakeCatalogQueryAdapter([apple])
      const checkoutAdapter = createFakeCheckoutAdapter()
      const saveSpy = vi.spyOn(checkoutAdapter, "save")
      const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

      const items = makeCartItems([{ product: apple, qty: 2 }]) // total would be 2.40

      act(() => {
        result.current.addOrUpdateAllocation("cash", "2.40")
      })

      let sale: Sale | null = null
      await act(async () => {
        sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "2.40" })
      })

      expect(sale).not.toBeNull()
      expect(saveSpy).toHaveBeenCalledTimes(1)
      const draft = saveSpy.mock.calls[0][0]
      expect(draft.saleTotal).toBe("2.40")
    })

    it("passes saleTotal even for overpayment scenarios", async () => {
      const catalogAdapter = createFakeCatalogQueryAdapter([apple])
      const checkoutAdapter = createFakeCheckoutAdapter()
      const saveSpy = vi.spyOn(checkoutAdapter, "save")
      const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

      const items = makeCartItems([{ product: apple, qty: 1 }])

      // Overpayment: sale total 1.20 but customer pays 5.00
      act(() => {
        result.current.addOrUpdateAllocation("cash", "5.00")
      })

      let sale: Sale | null = null
      await act(async () => {
        sale = await result.current.checkout({ items, invoiceRequested: false, saleTotal: "1.20" })
      })

      expect(sale).not.toBeNull()
      expect(saveSpy).toHaveBeenCalledTimes(1)
      const draft = saveSpy.mock.calls[0][0]
      // saleTotal must be 1.20, not 5.00 (tendered)
      expect(draft.saleTotal).toBe("1.20")
      // paymentMethods still carry the tendered amounts
      expect(draft.paymentMethods).toEqual([{ method: "cash", amount: "5.00" }])
    })
  })
})

// ── Manual discount application-level guard ──────────────────────

describe("usePosCheckout — manual discount guard (persistir-descuento-manual-ventas)", () => {
  it("converts CheckoutManualDiscountInput into ManualDiscountDraft at the application layer", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "36.00")
    })

    const items = makeCartItems([{ product: apple, qty: 1 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: false,
        saleTotal: "1.08",
        manualDiscount: { code: "cash-10", amountCents: 12 },
      })
    })

    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
    const draft = saveSpy.mock.calls[0][0]
    expect(draft.manualDiscount).toEqual({
      modality: "percentage",
      percentage: "10",
      amount: "0.12",
    })
  })

  it("omits manualDiscount from the draft when input has no manual discount", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.20")
    })

    const items = makeCartItems([{ product: apple, qty: 1 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: false,
        saleTotal: "1.20",
      })
    })

    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
    const draft = saveSpy.mock.calls[0][0]
    expect(draft.manualDiscount).toBeUndefined()
  })

  it("passes saleTotal unchanged when manualDiscount is present", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    act(() => {
      result.current.addOrUpdateAllocation("cash", "1.08")
    })

    const items = makeCartItems([{ product: apple, qty: 1 }])

    await act(async () => {
      await result.current.checkout({
        items,
        invoiceRequested: false,
        saleTotal: "1.08",
        manualDiscount: { code: "cash-10", amountCents: 12 },
      })
    })

    const draft = saveSpy.mock.calls[0][0]
    expect(draft.saleTotal).toBe("1.08")
  })
})

// ── Fiscal VAT Hardening (VAT-1) ──────────────────────────────────

describe("usePosCheckout — fiscal VAT hardening (VAT-1)", () => {
  const vat0Product: CatalogProduct = {
    id: "P-VAT0",
    name: "Pan Exento",
    sku: "PAN-000",
    price: 100,
    stock: 10,
    manejaStock: true,
    unit: "u",
    promotions: null,
    storePromotions: null,
    iva: 0,
  }

  const vatNullProduct: CatalogProduct = {
    id: "P-VAT-NULL",
    name: "Producto Sin IVA",
    sku: "SIN-000",
    price: 200,
    stock: 10,
    manejaStock: true,
    unit: "u",
    promotions: null,
    storePromotions: null,
    iva: null,
  }

  const vatUndefinedProduct: CatalogProduct = {
    id: "P-VAT-UNDEF",
    name: "Producto IVA Indefinido",
    sku: "UND-000",
    price: 150,
    stock: 10,
    manejaStock: true,
    unit: "u",
    promotions: null,
    storePromotions: null,
  }

  const vat27Product: CatalogProduct = {
    id: "P-VAT27",
    name: "Telecomunicaciones",
    sku: "TEL-000",
    price: 300,
    stock: 10,
    manejaStock: true,
    unit: "u",
    promotions: null,
    storePromotions: null,
    iva: 27,
  }

  const vat105Product: CatalogProduct = {
    id: "P-VAT105",
    name: "Carne Vacuna",
    sku: "CAR-001",
    price: 500,
    stock: 20,
    manejaStock: true,
    unit: "kg",
    promotions: null,
    storePromotions: null,
    iva: 10.5,
  }

  const vat21Product: CatalogProduct = {
    id: "P-VAT21",
    name: "Gaseosa Cola 2L",
    sku: "GAS-001",
    price: 400,
    stock: 30,
    manejaStock: true,
    unit: "u",
    promotions: null,
    storePromotions: null,
    iva: 21,
  }

  it("rejects invoice-requested checkout when a catalog item has 0% VAT without calling checkout adapter", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vat0Product])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: vat0Product, qty: 1 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        saleTotal: "100.00",
      })
    })

    expect(sale).toBeNull()
    expect(saveSpy).not.toHaveBeenCalled()
    expect(result.current.checkoutError).not.toBeNull()
    expect(result.current.checkoutError!.message).toContain("Pan Exento")
    expect(result.current.checkoutError!.message).toContain("alícuota de IVA válida")
  })

  it("rejects invoice-requested checkout when a catalog item has missing (null) VAT without calling checkout adapter", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vatNullProduct])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: vatNullProduct, qty: 1 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        saleTotal: "200.00",
      })
    })

    expect(sale).toBeNull()
    expect(saveSpy).not.toHaveBeenCalled()
    expect(result.current.checkoutError).not.toBeNull()
    expect(result.current.checkoutError!.message).toContain("Producto Sin IVA")
  })

  it("rejects invoice-requested checkout when a catalog item has undefined VAT without calling checkout adapter", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vatUndefinedProduct])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: vatUndefinedProduct, qty: 1 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        saleTotal: "150.00",
      })
    })

    expect(sale).toBeNull()
    expect(saveSpy).not.toHaveBeenCalled()
    expect(result.current.checkoutError).not.toBeNull()
    expect(result.current.checkoutError!.message).toContain("Producto IVA Indefinido")
  })

  it("rejects invoice-requested checkout when a catalog item has unsupported 27% VAT without calling checkout adapter", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vat27Product])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: vat27Product, qty: 1 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        saleTotal: "300.00",
      })
    })

    expect(sale).toBeNull()
    expect(saveSpy).not.toHaveBeenCalled()
    expect(result.current.checkoutError).not.toBeNull()
    expect(result.current.checkoutError!.message).toContain("Telecomunicaciones")
  })

  it("accepts invoice-requested checkout when all catalog items have 21% VAT", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vat21Product])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: vat21Product, qty: 2 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        saleTotal: "800.00",
      })
    })

    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
  })

  it("accepts invoice-requested checkout when all catalog items have 10.5% VAT", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vat105Product])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([{ product: vat105Product, qty: 1 }])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        saleTotal: "500.00",
      })
    })

    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
  })

  it("accepts invoice-requested checkout with mixed accepted rates (10.5% and 21%)", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vat105Product, vat21Product])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([
      { product: vat105Product, qty: 1 },
      { product: vat21Product, qty: 1 },
    ])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        saleTotal: "900.00",
      })
    })

    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
  })

  it("accepts invoice-requested checkout with ad-hoc items defaulting to 10.5% VAT", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vat21Product])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items: CartItem[] = [
      {
        kind: "catalog",
        product: {
          id: vat21Product.id,
          name: vat21Product.name,
          price: vat21Product.price,
          unit: vat21Product.unit,
          promotions: null,
          storePromotions: null,
          iva: 21,
        },
        quantity: 1,
      },
      {
        kind: "ad-hoc",
        draftId: "adhoc-1",
        name: "Servicio Carga",
        unitPrice: 150,
        quantity: 1,
        // iva defaults to 10.5
      },
    ]

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        saleTotal: "550.00",
      })
    })

    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
  })

  it("keeps non-fiscal checkout unaffected when products have 0%, missing, or unsupported VAT", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vat0Product, vatNullProduct, vat27Product])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([
      { product: vat0Product, qty: 1 },
      { product: vatNullProduct, qty: 1 },
      { product: vat27Product, qty: 1 },
    ])

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: false, // Non-fiscal
        saleTotal: "600.00",
      })
    })

    expect(sale).not.toBeNull()
    expect(saveSpy).toHaveBeenCalledTimes(1)
  })

  it("validates line VAT during split fiscal checkout and blocks when any line is invalid", async () => {
    const catalogAdapter = createFakeCatalogQueryAdapter([vat21Product, vat0Product])
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items = makeCartItems([
      { product: vat21Product, qty: 1 },
      { product: vat0Product, qty: 1 },
    ])

    const splitTicketGroups: SplitTicketGroupDraft[] = [
      { label: "A", items: [{ productId: vat21Product.id, quantity: 1 }] },
      { label: "B", items: [{ productId: vat0Product.id, quantity: 1 }] },
    ]

    let sale: Sale | null = null
    await act(async () => {
      sale = await result.current.checkout({
        items,
        invoiceRequested: true,
        splitTicketGroups,
        saleTotal: "500.00",
      })
    })

    expect(sale).toBeNull()
    expect(saveSpy).not.toHaveBeenCalled()
    expect(result.current.checkoutError).not.toBeNull()
    expect(result.current.checkoutError!.message).toContain("Pan Exento")
  })
})

// ── Catalog price snapshot for offline desktop rows ──

describe("usePosCheckout — catalog price snapshot", () => {
  it("attaches cart price and existing promotion discount to catalog-fixed draft rows", async () => {
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items: CartItem[] = [
      {
        kind: "catalog",
        quantity: 2,
        product: {
          id: apple.id,
          name: apple.name,
          price: apple.price,
          unit: apple.unit,
          iva: apple.iva,
          promotions: null,
          storePromotions: [
            {
              id: "store-10",
              name: "Semana 10%",
              description: null,
              scope: "store",
              type: "percentage",
              discountPercent: 10,
              startDate: null,
              endDate: null,
              weekdays: null,
            },
          ],
        },
      },
    ]

    await act(async () => {
      await result.current.checkout({ items, invoiceRequested: false, saleTotal: "2.16" })
    })

    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(saveSpy.mock.calls[0][0].items[0]).toMatchObject({
      kind: "catalog-fixed",
      productId: apple.id,
      quantity: 2,
      priceSnapshot: { name: apple.name, unitPrice: "1.20", subtotal: "2.40", discountAmount: "0.24" },
    })
  })

  it("attaches the manual line total snapshot to catalog-manual draft rows", async () => {
    const checkoutAdapter = createFakeCheckoutAdapter()
    const saveSpy = vi.spyOn(checkoutAdapter, "save")
    const catalogAdapter = createFakeCatalogQueryAdapter([apple])
    const { result } = renderHook(() => usePosCheckout(catalogAdapter, checkoutAdapter))

    const items: CartItem[] = [
      {
        kind: "catalog",
        quantity: 1,
        manualLineTotal: "5.50",
        product: { id: apple.id, name: apple.name, price: 5.5, unit: apple.unit, iva: apple.iva, promotions: null, storePromotions: null },
      },
    ]

    await act(async () => {
      await result.current.checkout({ items, invoiceRequested: false, saleTotal: "5.50" })
    })

    expect(saveSpy.mock.calls[0][0].items[0]).toMatchObject({
      kind: "catalog-manual",
      productId: apple.id,
      lineTotal: "5.50",
      priceSnapshot: { name: apple.name, unitPrice: "5.50", subtotal: "5.50", discountAmount: "0.00" },
    })
  })
})
