# Submission scope audit

The approved final scope preserves Explore, Saved, independently editable plans and calendar entries, manual expense estimates, currency conversion, plan comparison, the Trip map, live driving routes, Demo modes, and `.ics` export. This audit records the approved scope; it is no longer a request for approval. The original validation audit is preserved in [FINAL_VALIDATION_REPORT.md](./FINAL_VALIDATION_REPORT.md).

## Approved scope revisions

| Requirement | Submission behavior |
| --- | --- |
| [Activity discovery](./spec.md#places-results) | Geoapify pilot discovery searches six supported category groups, samples up to forty center-biased records, and samples four additional directional pages of up to twenty records each when the center page is capped. Overpass is the manual fallback and returns up to one hundred records normally or a limited sample of up to forty tourism nodes after a failed full query. Both providers enforce a maximum live radius of 50 kilometers (about 31.07 miles). Results are deduplicated and filtered to the selected circle. Provider limits, failed requests, optional descriptions/hours/websites, and partial coverage are identified; discovery is not exhaustive. |
| [Prices and ratings](./spec.md#activity-details-and-saved-lists) | Live supplier prices, live quote search/refresh, venue ratings, and venue price levels are out of scope. Existing Demo and retained quote snapshots remain distinct from live results. User-entered expense estimates and public currency conversion remain in scope. Price and rating controls appear only where the current data supports them. |
| [Routing](./spec.md#trip-page) | Live route estimates are driving-only through OSRM. Walking, bicycling, and transit remain available only in Demo. Saved unsupported modes are not silently rewritten. |
| [Calendar](./spec.md#calendar-file-export) | Built-in itinerary management and valid one-time `.ics` export are in scope. Live Google Calendar authorization, synchronization, external event creation/update/deletion, and reconciliation are out of scope. Legacy references remain for migration compatibility. |
| [Browser support](./spec.md#implementation-assumptions) | Chromium is the only browser verified for this submission. No compatibility claim is made for other browsers. |

## Remaining evidence and limitations

- **Accessibility.** The automated and Chromium checks verify visible keyboard focus, calendar navigation, drawer focus return, and sampled phone controls. Full assistive-technology announcements and a complete keyboard-only/screen-reader traversal were not available and remain blocked.
- **Uncompleted in-scope checks.** Combined saved-search/filter coverage, every input-boundary workflow, the full list/plan lifecycle with keyboard scheduling, combined multi-week budget totals, and both system clock preferences across all views still need evidence. The current [outstanding validation](./OUTSTANDING_VALIDATION.md) lists the exact active checks.
- **Public services.** Geoapify, Overpass, routing, weather, and exchange rates may throttle, return partial results, or be unavailable. Provider results are sampled and optional place details may be absent.
- **Offline Demo.** Bundled data works after the app has loaded and external access is removed. A cold offline launch, map tiles without a network, or public-service availability is not guaranteed.
