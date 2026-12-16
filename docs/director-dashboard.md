# Director Dashboard update — 16 December 2026

The `/director` page adds an executive dashboard backed by organization-scoped data. Its overview and shell-summary API routes both require `director.read`.

## Access

An administrator can assign the **Director** role through **Account access**. Administrator, operations-manager, operator and auditor roles do not receive Director access automatically. Users can hold both Administrator and Director roles when explicitly assigned.

Deployment now installs missing built-in roles even when accounts already exist. Existing account assignments, role permissions and passwords are preserved. This fixes upgrades from installations created before the Director role existed.

## Available reporting

- Employee totals, employees added during the selected period and department headcounts, including departments with no employees.
- Distributor totals and distributors added during the selected period.
- Catalog composition by product category and tracking method.
- Approved purchase values and amounts received against those purchase orders, shown in INR with Indian number formatting.
- Daily, weekly or monthly purchase trends and domestic/overseas procurement breakdowns.
- Inventory quantities grouped by product category and unit, stocked SKU counts, expired batches and configurable expiry windows.
- Pending vendor reviews, draft purchase approvals, stock-expiry alerts and recent organization activity.

The page includes date presets, a custom range, refresh controls, charts, searchable tables, responsive navigation and loading/error/empty states.

## Metric definitions and limits

Date filters use India Standard Time. Purchase reporting selects approved, partially received and received purchase orders **created within the selected period**; received amounts refer to those orders, rather than all receipts posted during that period. Draft/cancelled orders are excluded from purchase values. Non-INR approved orders are excluded from INR totals and disclosed separately.

Current headcounts, stock and catalog counts are snapshots. Inventory units are kept separate. Purchase commitments are not presented as expenses, and received quantities are not presented as inventory valuation.

Sales, service, expenses, investments, employee performance, low-stock policy, valuation and later project/reporting modules remain marked unavailable or pending where their underlying workflows are not implemented.

Expiry alerts default to disjoint 0–30, 31–60 and 61–90 day windows. `DIRECTOR_EXPIRY_ALERT_DAYS` optionally changes the thresholds; leaving it unset uses those defaults.

## Verification

The update includes unit checks for dates, INR formatting, trend gaps, expiry buckets and permission contracts; integration checks for organization isolation and actual aggregates; and browser checks for Director navigation, date filters and desktop/tablet/mobile layouts. The managed-hosting acceptance check also simulates an existing installation missing the Director role and verifies that upgrading restores the role without resetting its administrator.
