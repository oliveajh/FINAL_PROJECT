# Phase 3 → Phase 4 developer handoff

**Full Phase 3 sign-off: NOT READY. Architectural readiness to begin Phase 4: READY.** The corrected planning model is usable for Trip routing and Calendar development with controlled fixtures. Live pricing coverage and provider verification are still open acceptance items. The specification remains authoritative. [Phase sequence](spec.md#proposed-build-sequence-planning-only)

## 1. Completed functionality

- Plan supports seven-day, calendar-week, and month views. Saved places can be scheduled from a searchable panel, a phone drawer, or desktop drag-and-drop. Manual entry, editing, moving, and removal are available.
- Plans can be created, renamed, duplicated, switched, compared, deleted, and reopened after refresh. Comparison shows schedule counts, weather fit, costs, budget status, and bundled travel estimates where available in Demo.
- Activities retain their local schedule, IANA time zone, and duration. The editor supports explicit repeated-time selection, confirmed coordinates, and unresolved locations. Opening-hours checks cover overnight intervals when sufficient data is available.
- Pricing uses traveler counts, applicable selected quote snapshots, and stored conversion rates. It distinguishes estimates, missing prices, incomplete totals, and budget overruns. The adult price cap was verified with supplied offers. Quote replacement requires user confirmation.
- Demo supports planning and quote workflows with labeled fixtures and separate plans. Trip presents the active plan, with per-plan day and travel-mode preferences. When no plan is persisted, Trip explains how to create one. [Plan UI](src/pages/PlanPage.tsx#L90) · [Activity editor](src/components/ActivityEditor.tsx#L27) · [Trip page](src/pages/TripPage.tsx)

## 2. Architecture and data contracts

| Contract | What to reuse |
|---|---|
| **Scheduled activity identity** | `ScheduledActivity.id` identifies an occurrence in a plan. Edits and moves retain it. Two visits to the same place have distinct IDs. Use the occurrence ID for route stops and Calendar mappings. `savedActivityId` and `providerPlaceId` refer to different entities and may be absent. [Model](src/domain/models.ts#L174) · [Creation](src/domain/planning.ts#L241) · [Updates](src/pages/PlanPage.tsx#L203) |
| **Plan identity and selection** | `Plan.id` identifies an independent itinerary. App owns `selectedPlanId` for the active workspace. Duplicating a plan creates a new plan ID and activity IDs, remaps route order, and clears Calendar mappings. Preserve this isolation in Trip. [Plan model](src/domain/models.ts#L200) · [Duplication](src/pages/PlanPage.tsx#L153) · [Selection handoff](src/App.tsx#L168) |
| **Coordinates and location confirmation** | `coordinates` is an optional latitude/longitude pair in decimal degrees. It comes from a saved place or an explicitly selected Photon geocoding result. In-progress location text is separate from confirmed data. Confirming a replacement clears the previous place-specific associations. An unresolved activity retains its text and remains schedulable. Keep it in the itinerary and show routing as unavailable. [Coordinate model](src/domain/models.ts#L20) · [Editor confirmation](src/components/ActivityEditor.tsx#L67) · [Geocoding](src/services/openstreetmap.ts) |
| **Local time and instants** | `date` is a local `YYYY-MM-DD`, `startTime` is local `HH:mm`, and `timeZone` is an IANA identifier. `timeOccurrence` selects the earlier or later instant when the same local time occurs twice. `activityInstants(activity)` returns `{ start, end }` in epoch milliseconds or `null` for an unresolved or invalid schedule. End is calculated by adding elapsed duration to start. Use these instants for sync and export, including overnight and daylight-saving transitions. `activityEnd()` is for local display. [Time helpers](src/domain/planning.ts#L29) · [Instant resolution](src/domain/planning.ts#L61) |
| **Plan date range** | `dateRange.startDate` and `lengthDays` define an inclusive Trip window ending at `shiftDate(startDate, lengthDays - 1)`. Group by the activity’s stored local date. Plan can hold entries outside that range. Changing the range preserves their times and locations. The calendar viewport and Trip day selection are separate controls. [Date range](src/domain/models.ts#L74) · [Date arithmetic](src/domain/planning.ts#L10) · [Plan settings](src/pages/PlanPage.tsx#L166) |
| **Route order and results** | `routeOrderByDate` maps local dates to ordered scheduled activity IDs. Reconcile the order with the current day’s entries, retaining valid IDs and inserting newly scheduled stops deterministically. `RouteRequest` accepts stop IDs and coordinates, travel mode, and return-to-origin. Results use meters and seconds internally and reference stop IDs on each leg. [Plan model](src/domain/models.ts#L200) · [Provider interfaces](src/services/contracts.ts#L56) · [Route models](src/domain/models.ts#L61) |
| **Pricing and budgets** | Reuse `activityCost()`, `totals()`, and `budgetStatus()`. Calculate from selected, eligible snapshots and the activity’s traveler counts. Preserve quoted currency, timestamp, fees, and stored rate. Compute budget status from the unrounded aggregate. The Plan budget covers all scheduled dates, while Trip day totals should use only the appropriate day’s activities. Display conversion is presentation; USD remains the budget and price-filter basis. [Calculations](src/domain/planning.ts#L100) · [Price display](src/components/DisplayPrice.tsx#L5) |
| **Live and Demo workspaces** | Live plans and selection are top-level fields; `demoPlanning` stores separate Demo plans, selection, and calendar date. App derives the active workspace and routes edits accordingly. Trip preferences are stored independently on each plan. Demo Explore and Saved use a session workspace. [App workspace](src/App.tsx#L61) · [Workspace writes](src/App.tsx#L114) · [App state](src/domain/models.ts#L213) |
| **Storage and validation** | `near-me.app-state` stores versioned JSON. The loader validates nested live and Demo plans, activities, snapshots, date ranges, and mapping states. App blocks persistence if the original load failed, allowing in-memory use while preserving the original record. Add validation alongside any new persisted fields, retain compatibility with valid older records, and preserve unknown future versions. Full backup, restore, and migration UX are deferred. [Storage](src/storage/app-state.ts#L7) · [Nested guards](src/storage/app-state.ts#L164) · [App save guard](src/App.tsx#L81) |

## 3. Phase 4 integration guidance

This guidance is a historical handoff; the current implementation and remaining acceptance work are recorded in [PHASE_4_HANDOFF.md](PHASE_4_HANDOFF.md).

### Trip routing and travel times

- Trip now derives visible activities from the active plan and stores day and travel-mode preferences per plan. Route results are scoped to plan, day, stops, order, mode, and return preference; request IDs prevent stale async responses from applying. Browser verification of plan switching and route invalidation remains open.
- Derive the displayed order for a day first. The first scheduled location shown is the fixed origin. Use confirmed coordinates and surface unresolved stops or unavailable legs explicitly. If the origin lacks coordinates, show routing unavailable for that request so the itinerary still represents its actual origin. Keep partial results distinguishable and sum only successfully calculated legs. Default to labeled miles and minutes for display. Live OSRM supports driving only; other travel modes are Demo-only unless a separately approved provider is added.
- Treat optimization as a preview. Verify that a suggestion preserves the origin and refers to the current day’s eligible stop IDs. Persist an order only when the user applies a suggestion or manually reorders it. Preserve unsupported and failed suggestions as separate UI states. The current `RouteResult` describes successful legs; add an explicit representation for missing legs when designing the adapter. [Routing requirements](spec.md#route-planning) · [Route edge cases](spec.md#routes) · [Route contracts](src/services/contracts.ts#L56)

### Google Calendar and .ics export

- Authorize on demand with Google Identity Services and the minimum scope the operation needs. Keep OAuth credentials in the authorization session. Persist only the allowed authorization/sync metadata. Capture the requested plan ID at the start of each save so a later plan switch cannot redirect updates.
- Use `plan.calendarEvents[activity.id]` as the event mapping. Create when the mapping is absent, update when present, and record successful operations individually so a retry can target the remaining work. Define how to reconcile a create request whose response is lost and prevent duplicate events from concurrent saves. The current `CalendarProvider.syncPlan()` interface exposes aggregate counts; the integration also needs per-activity outcomes and event IDs. [Calendar provider](src/services/contracts.ts#L90) · [Calendar requirements](spec.md#google-calendar)
- Send each activity’s stored location and zone, with start and end derived from `activityInstants()`. Export the selected plan as a one-time `.ics` download with stable UIDs derived from plan and scheduled activity IDs, escaped text, and timestamps that preserve the resolved occurrence. UTC event timestamps are one way to preserve this instant unambiguously. Report entries that cannot be resolved. Offer download when authorization fails or is canceled, and make clear that importing it does not enable synchronization.
- Trip map date filtering and Calendar export scope are separate. The spec calls for the selected plan’s scheduled activities in Calendar. A Trip day toggle should not silently change which activities are exported. [Trip and Calendar outputs](spec.md#trip-page)

### Edits, deletions, and independent plans

- An edited activity keeps its ID, so the next save updates the same Calendar event. Moving it removes its prior route-order entry. Reconcile it into the destination day’s order and invalidate affected route results. A new location also invalidates the relevant route results.
- Activity removal marks a current Calendar mapping `decision-required`. Prompt for keep or delete. Persist `kept-outside-plan` without repeatedly prompting, and preserve a failed delete for retry. Remove the mapping only after confirmed external deletion. Keep Calendar actions local or simulated in Demo.
- Whole-plan deletion now retains unresolved Calendar events as app-level tombstones, and deterministic event IDs support recovery after an ambiguous create response. These behaviors have fixture tests but still need authorized Calendar and browser verification. A removed activity later rescheduled with a new occurrence ID still requires a user-confirmed reconciliation design. Calendar mappings must never be copied into duplicate plans. [Move and remove behavior](src/pages/PlanPage.tsx#L203) · [Mapping statuses](src/domain/models.ts#L14) · [Calendar edge cases](spec.md#google-calendar-1)

## 4. Outstanding Phase 3 requirements

| Open item | Dependency and evidence still needed | Phase 4 impact |
|---|---|---|
| Live supplier pricing in Explore | Wire the approved adapter into Explore and verify place-to-product identity, date and ticket eligibility, unavailable prices, and filter behavior using authorized offers. No authorized activity-price provider is configured, so live results intentionally show no supplier offers. | **Parallel.** Trip can reuse saved snapshots, estimates, and unknown costs. |
| Authorized supplier integration | Approved access, provider terms, a server-side adapter, and fixtures plus an authorized end-to-end run for matching, fees, ages, refresh, and withdrawn quotes. Keep secrets on the server. [Pricing client](src/services/pricing.ts#L44) · [Adapter setup](README.md#plan-and-pricing) | **Parallel.** Routing and Calendar depend on activity identity, location, and timing. |
| Live exchange rates | A configured rate source and adapter response with currency coverage, rate, source, and timestamp. Verify missing rates, minor-unit rounding, and USD budget invariance. [Rate client](src/services/pricing.ts#L31) | **Parallel.** USD and Demo fixtures cover development. |
| Live OpenStreetMap geocoding and place search | Verify Photon and Overpass normal, ambiguous, missing, throttled, and unavailable responses. Controlled fixtures can cover these without Google credentials. | **Parallel.** OSRM driving routes need confirmed coordinates and use the public endpoint without a key. |
| Live weather failure behavior | Exercise Open-Meteo and controlled timeout, quota, invalid-response, and offline cases in a live-configured browser. Cache and stale fallback have automated fixture coverage. [Weather client](src/services/open-meteo.ts#L45) | **Parallel.** Missing forecasts should leave schedule, routing, and export available. |
| Deferred accessibility and browser testing | Current Safari, Firefox, Edge, device clock behavior, keyboard and screen-reader scenarios, plus responsiveness across representative devices. Chrome smoke checks and the primary-button contrast correction are already recorded. [Accessibility requirements](spec.md#drag-and-keyboard-behavior) | **Parallel.** Carry accessibility requirements into new screens and close coverage gaps before release. |

## 5. Verification and reproduction

The remediation run passed typecheck, lint, production build, Git whitespace checks, and **all 16 automated tests**. This document records that run. It does not claim a fresh application test run for the handoff.

- **Six planning tests** cover mixed ticket counts and stored rates, over-budget plus incomplete warnings, stale quotes and missing rates or fees, daylight-saving gaps and folds, full-duration opening hours, and weather thresholds and fallback. [Planning tests](tests/planning.test.mjs)
- **Ten remediation tests** cover precision and budget verdicts, adult quote eligibility, invalid nested storage, IANA and overnight handling, replacement quote matching, multi-location caching and stale fallback, date-key bounds, traveler ages, supplier response validation, and a **24-hour** activity spanning three local dates during a daylight-saving transition. The core failures were reproduced before correction. [Remediation tests](tests/remediation.test.mjs)
- **Chrome** covered scheduling and drag defaults, editing and rescheduling, local overnight entries, plan creation and comparison, deletion isolation, traveler and price updates, accepted and declined quote refresh, Explore adult-cap filtering, plan reload, storage protection, Demo location resolution and reverted edits, keyboard date navigation, phone drawer focus return, and Explore/Saved smoke regression. Demo was exercised offline after initial load.
- **Unverified:** cold offline launch, live supplier and rate verification, provider failure paths, full backup/restore, comprehensive browser and assistive-technology coverage, controlled route-edge cases, authorized Calendar sync, and `.ics` import.

Run these commands from the repository root with a compatible Node.js installation. Install the locked dependencies with `npm ci` first if needed.

```sh
npm run typecheck
npm run lint
npm run build
node --test tests/*.test.mjs
git diff --check
npm run dev
```

Open the URL Vite prints in a disposable browser profile. Choose **Try Demo → Plan**. Schedule a saved activity, drag it to another date or edit its date, change its duration or time zone, and compare and duplicate plans. For a price check, refresh the Provo Activity Center quote in Plan B and verify both declining and accepting the replacement. In Explore, search Provo and apply a **USD 20 per person** exact-price cap with unknown prices excluded. The child quote must not qualify the activity center. Refresh to verify storage, and switch the browser offline after loading to exercise Demo. Use a disposable profile for malformed-storage tests so real data is preserved.

## 6. Readiness determination

- **Full Phase 3 sign-off — NOT READY.** Live Explore offer coverage and authorized supplier and exchange-rate verification are substantive acceptance gaps. Live and accessibility validation are also incomplete.
- **Architectural readiness to begin Phase 4 — READY.** Stable plan and activity IDs, optional confirmed coordinates, local date ranges, shared instant resolution, route-order storage, quote-based totals, and isolated Demo plans provide the contracts needed to start. Develop with controlled routes and Calendar fixtures while Phase 3 provider verification proceeds. Treat event reconnection, whole-plan deletion, and partial sync reconciliation as Phase 4 design requirements before enabling live Calendar writes.
