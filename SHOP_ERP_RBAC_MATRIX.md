# KAKATIYA AQUA NEEDS SHOP ERP — Canonical RBAC Permission Matrix

**Updated (IST):** 2026-12-04 (Reflects Post-Phase 3B Migration State in `aquagrow_staging.shoproles`)  
**Sources:** [`constants/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/constants/roles.ts), [`models/role.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/role.ts), [`src/erp/rbac/erpPermissions.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/rbac/erpPermissions.ts)

---

## 1. System Permissions (`40` Canonical Permissions)

| Domain | Permissions (`ALL_SYSTEM_PERMISSIONS`) | Financial-Confidential Gated? |
|---|---|---|
| **Products & Pricing (`6`)** | `products:view`, `products:create`, `products:edit`, `products:delete`, `products:rates:view`, `products:pricing:manage` | `products:rates:view` = Yes (`FINANCIAL_AUTHORIZED_ROLES` only) |
| **Sales & Returns (`5`)** | `sales:view`, `sales:create`, `sales:discount:override`, `sales:return`, `sales:cancel` | No (Invoice COGS/margin redacted server-side for non-financial roles) |
| **Wholesale Purchases & Logistics (`6`)** | `purchases:view`, `purchases:create`, `purchases:receive`, `purchases:expenses`, `purchases:rates:view`, `purchases:logistics:manage` | `purchases:rates:view`, `purchases:expenses` = Yes |
| **Farmers & Cultures (`5`)** | `farmers:view`, `farmers:create`, `farmers:edit`, `farmers:credit:manage`, `cultures:manage` | Agreements & cheque refs redacted server-side for staff |
| **Orders, DayClose & Harvests (`6`)** | `orders:view`, `orders:manage`, `dayclose:submit`, `dayclose:approve`, `harvests:submit`, `harvests:review` | Confidential profit/cost excluded for non-financial roles |
| **Finance & Operating Expenses (`4`)** | `finance:ledger:view`, `finance:reports:view`, `finance:profit:view`, `finance:expenses:manage` | `finance:profit:view`, `finance:expenses:manage` = Yes |
| **Administration & Shop HRMS (`8`)** | `staff:manage`, `attendance:view`, `attendance:manage`, `payroll:view`, `payroll:manage`, `roles:manage`, `audit:view`, `whatsapp:manage` | `payroll:view`, `payroll:manage` = Yes; `roles:manage` = Owner/Super Admin only |

**Confidential Financial Roles (`FINANCIAL_AUTHORIZED_ROLES`):**
- Backend (`constants/roles.ts`): `owner`, `super_admin`, `finance_admin`, `admin`
- Frontend UX gate (`erpPermissions.ts`): `owner`, `super_admin`, `finance_admin`, `accountant`, `admin`

---

## 2. Verified `aquagrow_staging.shoproles` State (`13` Seeded Canonical Roles)

| Role Key (`roleKey`) | Portal Type | Staging DB Count | Financial / Cost Access? | Phase 3B Additive Permissions Applied |
|---|---|---|---|---|
| `owner` | Admin | **40** | **Yes** | `+ purchases:logistics:manage`, `finance:expenses:manage`, `attendance:view`, `attendance:manage`, `payroll:view`, `payroll:manage` |
| `super_admin` | Admin | **40** | **Yes** | `+ purchases:logistics:manage`, `finance:expenses:manage`, `attendance:view`, `attendance:manage`, `payroll:view`, `payroll:manage` |
| `shop_admin` | Admin | **33** * | **No** | Untouched by the 8-role Phase 3B migration list (`DEFAULT_ROLE_PERMISSIONS.shop_admin` in code includes `39`, excluding `roles:manage`; excluded from `FINANCIAL_AUTHORIZED_ROLES`) |
| `finance_admin` | Admin | **23** | **Yes** | `+ finance:expenses:manage`, `attendance:view`, `payroll:view`, `payroll:manage` |
| `operations_admin` | Admin | **27** | **No** | `+ purchases:logistics:manage`, `attendance:view`, `attendance:manage` |
| `shop_manager` | Shop Staff | **20** | **No** | `+ purchases:logistics:manage`, `attendance:view` |
| `sales_admin` | Admin | **18** | **No** | Unchanged (retains Sales, Farmers, Cultures, Credit Ledger, Reports, WhatsApp) |
| `inventory_admin` | Admin | **14** | **No** | `+ purchases:logistics:manage` |
| `billing_staff` | Shop Staff | **10** | **No** | Unchanged (Billing, Farmers, Cultures, DayClose submit, Ledger view) |
| `stock_staff` | Shop Staff | **6** | **No** | `+ purchases:logistics:manage` (Purchases view/receive/logistics, Products view, DayClose submit, Orders view) |
| `hr_admin` | Admin | **3** | **No** | `+ attendance:view`, `attendance:manage` (`staff:manage` retained; Payroll & Financial Expenses strictly blocked) |
| `support_admin` | Admin | **2** | **No** | Unchanged (`farmers:view`, `orders:view`) |
| `technical_admin` | Admin | **1** | **No** | Unchanged (`audit:view`) |
| `farmer` / `provider` | Mobile Only | **Denied (403)** | **No** | Explicitly blocked on all Shop ERP, HRMS & Admin API routes |

*\*Note on `shop_admin` & `accountant`:* `migrate-phase3b-foundation.mjs` updated the `8` canonical staging roles listed in `roleUpdates`; `shop_admin` retained its Phase 2A `33` permissions in DB (excluded from `FINANCIAL_AUTHORIZED_ROLES`), and `accountant` exists as a UI/fallback role definition in code rather than a separate seeded document among the `13` canonical staging roles.

---

## 3. Non-Negotiable RBAC & Security Invariants

1. **Zero Confidential Financial Leakage:** Non-financial roles (`inventory_admin`, `hr_admin`, `operations_admin`, `sales_admin`, `shop_manager`, `billing_staff`, `stock_staff`) never receive wholesale purchase cost, batch `unitCost`/`landedCost`, supplier ledgers/payables, gross profit/margin, Operating Expenses (`/erp/expenses`), or Payroll/Salary data (`/erp/payroll`).
2. **Custom Role Guardrails:** Custom roles (`POST /api/shop-erp/roles` / `/erp/staff`) reject `roles:manage` assignment by non-owners, block self-role modification, block any modification to `owner`, and reject financial-only permissions (`FINANCIAL_ONLY_PERMISSIONS`) from non-financial role assignments.
3. **Graceful Restricted UI (`<ErpRestrictedPanel />`):** When a role lacks route permission or financial authorization, Admin routes render an explicit restricted panel instead of triggering background `403` console/API noise.
