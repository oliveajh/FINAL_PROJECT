# Final submission validation

## Validation outcome

The original audit has **161 checks: 126 PASS, 2 FAIL, 22 BLOCKED, and 11 NOT TESTED**. After the approved scope revision, **19 checks are archived** and **142 checks remain in scope: 132 PASS, 0 FAIL, 2 BLOCKED, and 8 NOT TESTED**. The preserved audit remains in [FINAL_VALIDATION_REPORT.md](./FINAL_VALIDATION_REPORT.md); active outcomes and evidence are recorded in [spec.md](./spec.md).

The **59 automated tests passed**. TypeScript typecheck, lint, production build, and `git diff --check` passed. A tracked-file scan found no matches for common API-key, GitHub-token, or AWS-access-key patterns.

The production preview was checked in Chromium at **320-pixel, 375-pixel, and 768-pixel viewport widths**. Explore, Saved, Plan, and Trip had no page-level horizontal overflow at those widths. At **320 pixels**, the return-to-start checkbox remained inside its **203-pixel** label. Trip showed the currently selected Demo plan and its itinerary; the no-plan state also explained how to create a plan. These were manual checks in the integrated browser. The separate `node tests/explore.browser.mjs` script could not connect because the Chrome DevTools endpoint at `127.0.0.1:9227` was unavailable.

## Approved scope changes

- The maximum live activity-search radius is **50 kilometers (about 31.07 miles)**. Geoapify and Overpass reject requests above that limit; Demo keeps its separate radius behavior.
- Live Google Calendar authorization, synchronization, external event management, and reconciliation are out of scope. Built-in itineraries and one-time `.ics` export remain.
- Live supplier ticket pricing, venue ratings, and venue price levels are out of scope where providers do not supply them. Manual expense estimates, currency conversion, Demo quotes, and retained quote snapshots remain.
- Live walking, bicycling, and transit routing are out of scope. Live driving routes and Demo travel modes remain.
- Chromium is the only browser verified; compatibility with other browsers is not claimed.
- Activity discovery is documented as sampled, provider-limited, and potentially partial. Place descriptions, opening hours, websites, and enrichment are optional.

## Remaining limitations

- **2 checks remain BLOCKED** pending an assistive-technology session to verify screen-reader announcements.
- **8 in-scope checks remain NOT TESTED**; details and exact evidence gaps are in [OUTSTANDING_VALIDATION.md](./OUTSTANDING_VALIDATION.md).
- Live public services can throttle, return partial results, or be unavailable. Discovery is not exhaustive.
- The production build reports a bundle-size warning: the JavaScript chunk is **525.43 kilobytes**, above the **500-kilobyte** warning threshold.

## Deployment record

- Published URL: <https://oliveajh.github.io/FINAL_PROJECT/>
- Application and scope commit: `e584e815fc04f095d5ad04d89d01356bb190813f`.
- [GitHub Pages workflow run 36](https://github.com/oliveajh/FINAL_PROJECT/actions/runs/47873889041) completed successfully, including build and deploy jobs.

## Published-site verification

- The published Explore flow resolved **Provo, Utah**, then returned **73 places** within the selected **10-mile** radius. It identified the results as a selection and disclosed that the result limit had been reached.
- **Try Demo** opened the temporary workspace. Saved showed its sample list and places, Plan showed the selected Plan A and its scheduled item, and Trip showed Plan A’s itinerary across two dates.
- The published app returned HTTP **200**. The workflow build includes the revised Calendar and routing scope text. The local Chromium checks above separately cover phone-width overflow.
