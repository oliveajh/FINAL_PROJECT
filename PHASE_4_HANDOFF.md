# Phase 4 → Phase 5 developer handoff

**Phase 4 implementation status: READY WITH MINOR CORRECTIONS.** The Trip workspace, Demo routing, live routing adapter, .ics export, Google Calendar adapter, and calendar-event mapping UI are implemented. Live Google Directions and Google Calendar authorization require real credentials and an authorized test calendar for end-to-end verification.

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
- Added Google Directions integration behind a configured API-key adapter.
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
| Live routes | [google-routing.ts](src/services/google-routing.ts) |
| Route contracts | [contracts.ts](src/services/contracts.ts) |
| Route and partial-leg model | [models.ts](src/domain/models.ts) |
| `.ics` generation | [calendar.ts](src/domain/calendar.ts) |
| Google Calendar | [google-calendar.ts](src/services/google-calendar.ts) |
| Trip styling | [App.css](src/App.css) |

Live routing uses Google Directions only when `VITE_GOOGLE_MAPS_API_KEY` is configured. Without a key, the app presents plain-language unavailable routing. Demo routing uses bundled fixture locations and clearly labeled estimated distances and times.

Google Calendar uses `VITE_GOOGLE_CALENDAR_CLIENT_ID` and requests the `calendar.events` scope only during authorization. Access and refresh tokens are retained only in the browser authorization session and are never persisted or exported. A missing client ID produces a fallback `.ics` instruction rather than a fake success.

## Requirements compliance matrix

| Requirement | Status | Evidence | Remaining limitation |
|---|---|---|---|
| Selected-plan Trip itinerary | Complete | Trip plan selector and independent plan state | None |
| Trip date-range filtering | Complete | `availableDates` and checked day controls | None |
| Day grouping and scheduled details | Complete | Trip itinerary cards | None |
| Travel-mode selection | Complete | Driving, walking, bicycling, and transit controls | Live Directions verification pending |
| Return to origin | Complete | Controlled route request option | Live verification pending |
| Route-order suggestions | Complete | Demo nearest-stop and Google optimization previews | Live result verification pending |
| Manual stop reordering | Complete | Move-up/down controls and persisted route order | None |
| Missing coordinates | Complete | Confirmed/unconfirmed labels and unresolved-stop retention | Live route verification pending |
| Route error and partial states | Complete | Loading, unavailable, and partial-leg route status | Real quota and denial behavior pending |
| Google Calendar create/update | Complete with fixture | Google provider with create/update event-ID mappings | Live test calendar verification pending |
| Duplicate prevention | Complete with fixture | Existing mapping is updated rather than recreated | Lost-create reconciliation is a deferred risk |
| Removed activity decisions | Complete | Keep outside plan and confirmed-delete controls | Live deletion verification pending |
| Deleted mapping failure | Complete | Deletion-failed mapping remains and can retry | Live retry verification pending |
| `.ics` export | Complete | IANA zone, activity instants, stable UID, escaping | Import verification in Calendar apps pending |
| Demo Calendar behavior | Complete | Explicit no-real-event message | None |
| Independent plan isolation | Complete | Plan-specific route order and calendar mappings | Whole-plan tombstones remain a Phase 5 reconciliation concern |
| Demo operation | Complete | Bundled plans and route estimates require no external API | None |

## Testing

Final implementation validation passed:

- `20` Node tests passed
- `npm run typecheck` passed
- `npm run lint` passed
- `npm run build` passed
- `git diff --check` passed
- Local Vite server returned HTTP `200`
- Chrome smoke testing opened the app, enabled Demo, opened Trip, displayed Plan A itinerary and confirmed locations, and downloaded a `.ics` file with success feedback

Live and browser scenarios not performed:

- Authorized Google Directions responses
- Route quota, denied API, and partial-leg failure responses
- Authorized Google Calendar create, update, retry, and delete operations
- `.ics` import in desktop and mobile Calendar applications
- Safari, Firefox, Edge, and current assistive-technology coverage
- Full responsive browser pass for the new Trip screen

## Outstanding Phase 4 limitations

- Google Maps Directions and Google Calendar credentials are environment-specific and were not live-authorized in this environment.
- Lost Calendar-create responses can still cause duplicate reconciliation risk; event tombstones and create-response recovery are not fully modeled.
- Whole-plan deletion does not preserve a tombstone for later reconciliation.
- Live route directions are not a persisted route-result record; recalculation is on demand.
- `selectedTripDays` and `selectedTravelMode` remain top-level app state and are not independently cloned for duplicate plans.
- Live route suggestions are subject to Google waypoint and quota behavior.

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

- Configure a restricted Google Maps key and a dedicated Google Calendar OAuth client ID.
- Use a dedicated test calendar and approved fixtures for live Calendar create/update/delete verification.
- Verify `.ics` import in Chrome/Edge plus Safari and mobile Calendar apps.
- Add per-plan Trip preferences if selected days or travel mode must differ between independent plans.
- Add route-result persistence, stale-result invalidation, and partial-leg UI where required.
- Extend Calendar mappings with create-response reconciliation and whole-plan tombstones.
- Complete browser and accessibility validation for the Trip screen.
