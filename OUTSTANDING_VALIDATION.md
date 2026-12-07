# Outstanding validation

The original audit contains **161 checks: 126 PASS, 2 FAIL, 22 BLOCKED, and 11 NOT TESTED**; it is preserved in [FINAL_VALIDATION_REPORT.md](./FINAL_VALIDATION_REPORT.md). After the approved scope revision, **19 checks are archived**: eleven live Google Calendar checks, five live supplier-pricing checks, and three unverified-browser checks. The current specification therefore has **142 in-scope checks: 132 PASS, 0 FAIL, 2 BLOCKED, and 8 NOT TESTED**.

The two remaining blocked checks require an assistive-technology session:

- [Cross-cutting keyboard and screen-reader workflows](./spec.md#cross-cutting-validation-checks) — Chromium focus and calendar navigation were checked, but screen-reader announcements were not.
- [Case 14 dynamic status announcements](./spec.md#case-14-keyboard-and-assistive-technology) — Actual spoken status updates remain unverified.

The remaining in-scope untested checks are:

| Specification check | What remains to verify |
|---|---|
| [Combined Explore filters and saved-search reload](./spec.md#validation-plan) | Exercise category, optional rating/price fields, date filtering, same-name places, saving, refresh, and restoration in one controlled fixture. |
| [Input boundary workflows](./spec.md#validation-plan) | Complete UI checks for trip-length bounds, duration increments, and every name-length limit; radius boundary checks now pass. |
| [List and plan lifecycle](./spec.md#validation-plan) | Complete list/plan create, rename, delete, drag and keyboard scheduling, independent duplication, edit, and reload in one run. |
| [Multi-week totals and quote changes](./spec.md#validation-plan) | Combine dates across weeks, mixed quote types, missing rates, fees, manual estimates, whole-plan totals, and confirm/decline quote replacement. |
| [Device time preference across views](./spec.md#cross-cutting-validation-checks) | Verify both system clock preferences with Device default across the calendar, itinerary, and hourly forecast. |
| [Device-default afternoon time case](./spec.md#case-11-device-time-format-activity-time-zones-and-daylight-saving-changes) | Verify the specified afternoon time in all three views on devices exposing both clock preferences. |
| [Full keyboard traversal](./spec.md#case-14-keyboard-and-assistive-technology) | Complete keyboard-only traversal of all tabs, filters, calendars, drawers, and dialogs; the sampled focus checks passed. |
| [Currency-filter invariance after reload](./spec.md#case-16-traveler-counts-and-currency-conversion) | A JPY 1,500 filter (USD 10.00 equivalent) returned the same Demo activity before and after the currency switch. Re-run the result comparison after reload in a persistent in-scope fixture. |

## Archived checks

- **Live Google Calendar:** authorization and token handling, event creation/update/deletion, and external event reconciliation are out of scope. The one-time `.ics` export remains in scope and is separately verified.
- **Live supplier ticket pricing:** live quote retrieval, live quote-price filtering, and supplier refresh are out of scope. Demo and retained quote-snapshot calculations remain covered by automated and controlled checks.
- **Safari, Firefox, and Edge compatibility:** no cross-browser compatibility claim is made; Chromium is the only browser verified for this submission.

The archive preserves check rows and original evidence in [spec.md](./spec.md#validation-cases). It does not treat an archived or untested behavior as passing.
