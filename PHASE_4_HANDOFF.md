# Phase 4 → Phase 5 developer handoff

**Phase 4 implementation status: Implemented; acceptance evidence remains incomplete.** Trip planning, Demo routing, live OSRM driving routes, .ics export, Google Calendar integration, per-plan Trip preferences, and Calendar deletion reconciliation are implemented. Live Calendar authorization requires an authorized test account. The public OSRM endpoint is used without a key and supports driving only; walking, bicycling, and transit are available in Demo but are not supported by live routing.

## Completed functionality

- Replaced the Trip placeholder with a responsive plan workspace.
- Added plan switching and trip-date filtering.
- Added all-days and individual-day controls.
- Added driving, walking, bicycling, and transit selection.
- Added return-to-origin selection.
- Added route calculation and route-order suggestions.
- Added manual stop reordering and preview/apply route-order behavior.
- Added confirmed and unresolved location presentation.
- Added daily and visible-trip known-cost summaries.
- Added Demo data labeling and controlled offline route estimates.
- Added a visible Try Demo / Exit Demo toggle.
- Added public OSRM driving routes and route-order suggestions.
- Added partial-leg and unavailable-leg representations.
- Added `.ics` download with stable UIDs, escaped text, resolved UTC-backed activity instants, and IANA `TZID` values.
- Added on-demand Google Calendar authorization and create/update/delete operations through the Google Calendar API.
- Added duplicate-prevention mappings and removed-activity keep/delete decision controls.
- Added explicit live and Demo Calendar result wording.

## Architecture

| Area | Implementation |
|---|---|
| Trip UI | [TripPage.tsx](src/pages/TripPage.tsx) |
| App routing | [App.tsx](src/App.tsx) |
| Demo routes | [routing.ts](src/services/routing.ts) |
| Live routes | [routing.ts](src/services/routing.ts) |
| Route contracts | [contracts.ts](src/services/contracts.ts) |
| Route and partial-leg model | [models.ts](src/domain/models.ts) |
| `.ics` generation | [calendar.ts](src/domain/calendar.ts) |
| Google Calendar | [google-calendar.ts](src/services/google-calendar.ts) |
| Trip styling | [App.css](src/App.css) |

Live routing uses the public OSRM driving endpoint and requires an internet connection. It does not provide walking, bicycling, or transit routes; selecting those modes in live mode produces an explicit unsupported-mode error. Demo routing uses bundled fixture locations and clearly labeled estimated distances and times for all supported UI modes. Google Maps APIs and keys are out of scope.

Google Calendar uses `VITE_GOOGLE_CALENDAR_CLIENT_ID` and requests the `calendar.events` scope only during authorization. Access and refresh tokens are retained only in the browser authorization session and are never persisted or exported. A missing client ID produces a fallback `.ics` instruction rather than a fake success.

## Requirements compliance matrix

| Requirement | Status | Evidence | Remaining limitation |
|---|---|---|---|
| Selected-plan Trip itinerary | Complete | Trip plan selector and independent plan state | None |
| Trip date-range filtering | Complete | `availableDates` and checked day controls | None |
| Day grouping and scheduled details | Complete | Trip itinerary cards | None |
| Travel-mode selection | Partial | Driving, walking, bicycling, and transit controls; preferences belong to each plan | Live OSRM supports driving only; other modes are Demo-only |
| Return to origin | Complete | Controlled route request option | Live verification pending |
| Route-order suggestions | Partial | Demo nearest-stop and OSRM driving suggestion previews | Controlled road-time fixture and live response verification pending |
| Manual stop reordering | Complete | Move-up/down controls and persisted route order | None |
| Missing coordinates | Complete | Confirmed/unconfirmed labels and unresolved-stop retention | Live route verification pending |
| Route error and partial states | Complete | Loading, unavailable, and partial-leg route status | Real quota and denial behavior pending |
| Google Calendar create/update | Complete with fixture | Google provider with create/update event-ID mappings | Live test calendar verification pending |
| Duplicate prevention | Complete with fixture | Deterministic IDs reconcile an ambiguous create response and verify a conflicting event before update | Authorized Calendar end-to-end verification pending |
| Removed activity decisions | Complete | Keep outside plan and confirmed-delete controls | Live deletion verification pending |
| Deleted mapping failure | Complete | Deletion-failed mapping remains and can retry | Live retry verification pending |
| `.ics` export | Complete | IANA zone, activity instants, stable UID, escaping | Import verification in Calendar apps pending |
| Demo Calendar behavior | Complete | Explicit no-real-event message | None |
| Independent plan isolation | Complete | Plan-specific Trip preferences, route order, and Calendar mappings | Plan-switch browser verification remains pending |
| Demo operation | Complete | Bundled plans and route estimates require no external API | None |

## Testing

Final implementation validation passed:

- `38` Node tests passed
- `npm run typecheck` passed
- `npm run lint` passed
- `npm run build` passed
- `git diff --check` passed
- Local Vite server returned HTTP `200`
- Current local UI with no persisted plans showed Trip's create-a-plan guidance. The Try Demo toggle opened Plan A with its bundled itinerary and map.
- Automated tests cover version 1/2 migration to per-plan preferences, independent plan defaults, Calendar tombstone validation, deterministic create reconciliation, conflicting event IDs, and idempotent deletion.

Live and browser scenarios not performed:

- Controlled road-time fixtures, live OSRM denial/quota behavior, and partial coverage
- Authorized Google Calendar create, update, retry, and delete operations
- `.ics` import in desktop and mobile Calendar applications
- Safari, Firefox, Edge, and current assistive-technology coverage
- Full responsive browser pass for the new Trip screen
- Cold-offline Demo operation

## Outstanding Phase 4 limitations

- Live routing is limited to OSRM driving; walking, bicycling, and transit require a separately approved route service before they can be offered live.
- Google Calendar create/update/delete, OAuth, and `.ics` imports still need authorized live verification.
- Whole-plan deletion preserves unresolved Calendar events as tombstones, but the browser keep/delete/retry flow still needs end-to-end verification.
- Live route directions are not a persisted route-result record; recalculation is on demand.
- Route results are transient and invalidated when their plan, day, travel mode, stops, order, or return-to-origin inputs change.
- Public OSRM behavior is subject to service availability, rate limits, and route coverage.

## Verification commands

```sh
npm ci
npm run typecheck
npm run lint
npm run build
node --test tests/*.test.mjs
git diff --check
npm run dev
```

## Phase 5 recommendations

- Do not add Google Maps APIs or keys; use OSM/OSRM in scope. Obtain an authorized Calendar test account for live create/update/delete verification.
- Verify `.ics` import in Chrome/Edge plus Safari and mobile Calendar apps.
- Obtain approval for a non-Google live walking/bicycling/transit route provider, or restrict live mode to driving.
- Decide whether persisted route results and more detailed partial-leg reporting are required.
- Verify per-plan Trip preferences and whole-plan Calendar tombstone decisions in the browser.
- Complete browser and accessibility validation for the Trip screen.
