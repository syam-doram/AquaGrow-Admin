# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3 UI Route Map (`aquagrow-admin`)

**Router Source:** [`src/App.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/App.tsx)  
**Sidebar Rules:** [`src/erp/rbac/erpPermissions.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/rbac/erpPermissions.ts) (`ERP_ROUTE_RULES`), [`src/erp/layouts/ErpLayout.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/layouts/ErpLayout.tsx), [`src/components/Layout.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/components/Layout.tsx)

---

## 1. Phase 3 Shop ERP Workspace Routes (`/erp/*`)

Every `/erp/*` route wraps in `<ErpRoute rule={...}>` inside `<ErpI18nProvider>` and `<ErpLayout>`. Unauthorized users receive an explicit `<ErpRestrictedPanel />` rather than exposing data.

| Route | Page Component | Nav Section | Required Permissions | Confidential Financial Behavior |
|---|---|---|---|---|
| `/erp` | Redirects to `/erp/dashboard` | — | Authenticated Admin | — |
| `/erp/dashboard` | `ErpDashboardPage` | Overview | Authenticated Admin | Hides Profit, Margin, Valuation & Supplier Payable unless `isFinancialRole` |
| `/erp/companies` | `ErpCompaniesPage` | Companies & Suppliers | `products:view` | Hides company credit limit & bank/GST financial fields unless `isFinancialRole` |
| `/erp/suppliers` | `ErpSuppliersPage` | Companies & Suppliers | `purchases:view` | Hides GSTIN, bank, payable & ledger/payment tabs unless `isFinancialRole` + `purchases:rates:view` |
| `/erp/products` | `ErpProductsPage` | Product Catalog | `products:view` | Hides wholesale purchase rate & margin unless `isFinancialRole` |
| `/erp/products/review` | `ErpProductReviewPage` | Product Catalog | `products:view` | Auditing `CPF-12` MRP > selling rate discrepancy & HSN/GST tax status (`products:pricing:manage` to approve) |
| `/erp/products/:id` | `ErpProductDetailPage` | Detail (via Products) | `products:view` | Hides wholesale purchase/landed cost breakdown unless `isFinancialRole` |
| `/erp/purchases` | `ErpPurchasesPage` | Purchases & Inventory | `purchases:view` | Hides PO rates, tax, totals, expenses & costing inputs unless `isFinancialRole` |
| `/erp/inventory` | `ErpInventoryPage` | Purchases & Inventory | `products:view` | Hides Valuation tab/KPI (`403`) unless `isFinancialRole` |
| `/erp/farmers` | `ErpFarmersPage` | Farmers, Sales & Credit | `farmers:view` | Directory + search; credit limits managed in detail view |
| `/erp/farmers/:id` | `ErpFarmerDetailPage` | Detail (via Farmers) | `farmers:view` | Gates cheque references, credit approval, suspend/reactivate, opening balances & adjustments to `isFinancialRole` |
| `/erp/cultures` | `ErpCulturesPage` | Farmers, Sales & Credit | `cultures:manage` | Pond-optional multi-cycle management & summary modal |
| `/erp/sales` | `ErpSalesBillingPage` | Farmers, Sales & Credit | `sales:view` | Walk-in & credit billing, GST invoice print, payment collection, safe WhatsApp prepare |
| `/erp/ledger` | `ErpCreditLedgerPage` | Farmers, Sales & Credit | `finance:ledger:view` | Overdue aging buckets, recovery receipts, safe credit reminder prepare |
| `/erp/harvests` | `ErpHarvestSettlementPage` | Harvest, Returns & Closing | `harvests:review` OR `harvests:submit` | Draft conversion, proceeds auth lock, partial/final atomic settlement & print statement |
| `/erp/returns-consignment` | `ErpReturnsConsignmentPage` | Harvest, Returns & Closing | `sales:view` OR `purchases:view` | Farmer returns (`CN-*`), Supplier returns (`SRET-*` approve requires `isFinancialRole`), Consignment settle requires `isFinancialRole` |
| `/erp/dayclose` | `ErpDayClosePage` | Harvest, Returns & Closing | `dayclose:approve` OR `dayclose:submit` | Server preview, submit, approve (`applyStockAdjustment`), reject, audited reopen |
| `/erp/staff` | `ErpStaffPage` | Harvest, Returns & Closing | `staff:manage` OR `audit:view` | Staff CRUD (`staff:manage`), Role edit (`roles:manage`), Audit logs (`audit:view`), Missing API Contracts notice |
| `/erp/reports` | `ErpReportsPage` | Reports & Governance | `finance:reports:view` OR `purchases:rates:view` OR `finance:profit:view` | Financial Profit / COGS / Purchases tab strictly gated to `isFinancialRole`; CSV export & print |

---

## 2. Legacy Shop ERP Redirects (Backward Bookmark Compatibility)

| Legacy Route | Redirects Cleanly To |
|---|---|
| `/shop-dashboard` | `/erp/dashboard` |
| `/shop-staff` | `/erp/staff` |
| `/costing-pricing` | `/erp/products/review` |
| `/daily-sales`, `/sales` | `/erp/sales` |
| `/stock-inward-review`, `/wholesale-orders` | `/erp/purchases` |
| `/dayclose-approval` | `/erp/dayclose` |
| `/farmer-ledger` | `/erp/ledger` |
| `/harvest-drafts` | `/erp/harvests` |
| `/farmer-register` | `/erp/farmers` |
| `/suppliers` | `/erp/suppliers` |
| `/cultures` | `/erp/cultures` |
| `/reports`, `/sales-calendar` | `/erp/reports` |

---

## 3. Preserved AquaGrow Mobile, IoT & Platform Routes (Untouched)

All platform routes remain mounted inside [`Layout.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/components/Layout.tsx) and [`App.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/App.tsx) completely separate from `/erp/*`:
- Core: `/`, `/farm-intelligence`, `/alerts`, `/settings`
- Platform Operations: `/harvests`, `/certifications`, `/providers`, `/employees`, `/iot-devices`
- Platform Commerce & Governance: `/order-management`, `/products`, `/price-control`, `/buyers`, `/supply-chain`, `/finance`, `/subscriptions`, `/revenue`, `/marketing`, `/content`, `/support`, `/ai-control`, `/operations`, `/rbac`
- Mobile Shop Orders & Legacy Messaging: `/shop-orders` (`ShopOrder`), `/whatsapp`
