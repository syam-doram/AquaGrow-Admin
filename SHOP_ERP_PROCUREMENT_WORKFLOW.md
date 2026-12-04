# KAKATIYA AQUA NEEDS ERP — Procurement & Supplier Settlement Workflow (Phase 2B)

**Code References:** [`services/procurementService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/procurementService.ts), [`services/supplierReturnService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/supplierReturnService.ts), [`routes/purchaseOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/purchaseOrders.ts), [`routes/suppliers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/suppliers.ts)

---

## 1. Purchase Order State Machine (`PO_ALLOWED_TRANSITIONS`)

```mermaid
stateDiagram-v2
    [*] --> DRAFT: createPurchaseOrder() (Zero Stock Mutation)
    DRAFT --> APPROVED: POST /:id/approve
    DRAFT --> CANCELLED: DELETE /:id
    APPROVED --> ORDERED: POST /:id/order
    APPROVED --> PARTIALLY_RECEIVED: POST /:id/receive (partial)
    APPROVED --> RECEIVED: POST /:id/receive (full)
    APPROVED --> CANCELLED: DELETE /:id
    ORDERED --> DISPATCHED: POST /:id/dispatch
    ORDERED --> PARTIALLY_RECEIVED: POST /:id/receive (partial)
    ORDERED --> RECEIVED: POST /:id/receive (full)
    ORDERED --> CANCELLED: DELETE /:id
    DISPATCHED --> PARTIALLY_RECEIVED: POST /:id/receive (partial)
    DISPATCHED --> RECEIVED: POST /:id/receive (full)
    DISPATCHED --> CANCELLED: DELETE /:id
    PARTIALLY_RECEIVED --> RECEIVED: POST /:id/receive (remaining)
    PARTIALLY_RECEIVED --> CLOSED: POST /:id/close (short-close)
    RECEIVED --> CLOSED: POST /:id/close
```

- Invalid or backward transitions return HTTP `409 INVALID_PO_TRANSITION`.
- Direct GRN inward against a `DRAFT` or `CANCELLED` PO is rejected (`409`).
- Legacy lowercase status values (`pending`, `partial`, `received`, `cancelled`) map transparently through `normalizePoStatus()`.

---

## 2. Wholesale Pricing, Schemes & Landed Cost Math (`computePurchaseLineCostPaise`)

For each PO line item (`ratePaise`, `billedQty`, `freeQty`, `discountPercent`, `discountAmountPaise`, `gstPercent`, `rateTaxBasis`):
1. `grossPaise = ratePaise * billedQty` (via exact BigInt scaling).
2. Line percentage discount + flat `discountAmountPaise` capped at `grossPaise` -> `netAfterDiscPaise`.
3. `rateTaxBasis === 'exclusive'`: `taxablePaise = netAfterDiscPaise`, `gstPaise = round(net * gst / 100)`, `totalPayablePaise = net + gstPaise`.
   `rateTaxBasis === 'inclusive'`: `taxablePaise = round(net * 100 / (100 + gst))`, `gstPaise = net - taxablePaise`, `totalPayablePaise = net`.
4. Order-level discounts (`orderDiscountPercent` / `orderDiscountPaise`) further reduce expected PO total cleanly in integer paise.
5. Free promotional scheme units (`freeQty`) increase `totalUnitsReceived = billedQty + freeQty`, diluting `effectiveUnitCostPaise = totalPayablePaise / totalUnitsReceived` without increasing payable.

---

## 3. Partial / Multiple GRNs (`POST /api/purchase-orders/:id/receive`)

1. Supports repeated partial deliveries against a PO until ordered + scheme free quantities are fulfilled (`PO -> PARTIALLY_RECEIVED -> RECEIVED`).
2. **Over-Receipt Protection:** If `acceptedQty > remainingOrdered` or `freeAcceptedQty > remainingFree`, throws `409 OVER_RECEIPT_NOT_ALLOWED`.
3. **Physical Segregation:**
   - **Sellable Inventory (`acceptedQty + freeAcceptedQty`):** Converted to base stock unit, added into `Batch.availableQuantity` and `Product.stockQuantity`, and logged as `StockMovement IN`.
   - **Damaged on Receipt (`damagedQty`):** Stored in `Batch.damagedQuantity` ONLY (`0` added to sellable `Product.stockQuantity`).
   - **Rejected on Receipt (`rejectedQty`):** Recorded on `Batch.rejectedQuantity` & `PurchaseOrder` item `rejectedQty` (`0` added to sellable stock).
   - **Short / Missing (`missingQty`):** Logged on GRN and PO `missingQty` (`0` added to sellable stock).
4. **Expiry & Manufacture Guards:** Rejects `expiryDate <= manufactureDate` and rejects already-expired batches at inward (`receiveStockIntoBatch`).
5. **Owned vs. Consignment Payable Separation:**
   - `purchaseType === 'owned'`: Accrues `grCostPaise` onto `Supplier.outstandingPayablePaise` (atomic GRN cost accrual).
   - `purchaseType === 'consignment'`: Marks batch `ownershipType: 'consignment'`, increases sellable physical stock, and accrues **₹0 payable** until sold units are settled via `settleConsignmentStock()`.

---

## 4. Transport & Labour Expenses + Pro-Rata Batch Allocation

1. Financial users post expenses (`transport`, `truck_rent`, `own_vehicle_fuel`, `vehicle_rental`, `loading`, `unloading`, `labour`, `other`) via `POST /api/purchase-orders/:id/expenses`.
2. `POST /api/purchase-orders/:id/expenses/allocate` runs `allocatePurchaseOrderExpenses()`:
   - Supports `allocationMethod: 'by_value'` (proportional to batch landed/receipt value) or `'by_quantity'` (proportional to batch received quantity).
   - Uses `allocateProRataPaise()` (`BigInt` weights + deterministic largest-weight remainder distribution = zero paise loss).
   - Atomically guards with `{ allocatedToBatches: false }` to return `409 EXPENSES_ALREADY_ALLOCATED` on replay.
   - Updates each `Batch.allocatedExpensePaise`, `Batch.landedCostPaise`, `PurchaseOrder.totalLandedCostPaise`, and `Product.landedCostPerUnitPaise`.

---

## 5. Multi-PO & FIFO Supplier Payments + Date-Wise Ledger

- `POST /api/suppliers/:id/payments` accepts:
  - Explicit split `poAllocations: [{ purchaseOrderId, amount }]`, OR
  - Single `purchaseOrderId`, OR
  - Automatic FIFO settlement (`autoAllocateFifo: true`, settling earliest unpaid/partial `owned` POs first).
- Generates `SPAY-YYYYMMDD-XXXX`, reduces `Supplier.outstandingPayablePaise`, updates each targeted PO's `paidAmountPaise`, `balancePaise`, and `paymentStatus`.
- `GET /api/suppliers/:id/ledger` computes chronological date-wise `DEBIT` (owned GRNs/POs & consignment settlements) and `CREDIT` (supplier payments & return credit notes) with exact integer-paise running balance (Staff denied `403`).

---

## 6. Supplier Returns, Credit Notes & Consignment Settlement

- **Supplier Returns (`POST /api/suppliers/returns` -> `POST /api/suppliers/returns/:returnId/approve`):**
  - Supports `expired`, `damaged`, `unsold_returnable`, `unsold_consignment`, `defective`.
  - Blocks `unsold_returnable` when `Product.isReturnable === false` (`422 PRODUCT_NOT_RETURNABLE`).
  - Separates `stockPool: 'sellable'` (deducts `Batch.availableQuantity` + `Product.stockQuantity` + creates `StockMovement OUT` `supplier_return`) from `stockPool: 'damaged'` (deducts ONLY `Batch.damagedQuantity` without double-deducting sellable stock).
  - Applies credit notes (`payable_adjustment` reduces `Supplier.outstandingPayablePaise` and linked `PurchaseOrder.balancePaise`; `cash_refund` records refund).
- **Consignment Settlement (`POST /api/suppliers/consignments/settlements`):**
  - Enforces `settleQty <= (Batch.soldQuantity - Batch.settledQuantity)` (`409 EXCEEDS_SOLD_CONSIGNMENT_QTY`).
  - Increments `Batch.settledQuantity`, generates `CSET-YYYYMMDD-XXXX`, and either creates an immediate `SPAY-*` record (`recordImmediatePayment: true`) or credits `Supplier.outstandingPayablePaise`.
