# Near Me

Near Me is a local-first trip-planning web app for discovering nearby activities, saving places, and organizing trip days.
Website: https://oliveajh.github.io/FINAL_PROJECT/

## Explore and Saved build

Explore uses Geoapify for location lookup and nearby activities when its origin-restricted browser key is authorized. City lookup can fall back to Open-Meteo or Photon, and nearby activities can fall back to Overpass. Live searches are limited to a 50-kilometer radius. Geoapify samples the area using a center query and, when capped, up to four directional queries; provider result limits and failed subqueries are disclosed. Results are not a complete list of nearby activities. The map scrolls with the page; category and local name/type filters, sorting, and activity details work on the fetched dataset. Explicitly tagged hiking routes can appear as **Hikes and trails**; generic paths are not assumed to be hikes, and availability depends on provider coverage. Open-Meteo provides forecasts. Public geocoding, place-search, routing, weather, currency-rate, and map-tile services require an internet connection and may throttle requests or be temporarily unavailable. The map displays OpenStreetMap attribution.

Google Maps and Places are not used. Live Google Calendar synchronization and reconciliation, live supplier ticket pricing, and live walking, bicycling, and transit routing are outside this submission. The Trip page retains its built-in itinerary, budget and live driving routes, and exports one-time `.ics` calendar files. Other travel modes remain available in Demo. Live ratings and venue price levels are not supplied by the current discovery sources; rating and price controls appear only when the current data includes those fields. Descriptions, opening hours, websites and Wikidata enrichment are optional and appear only when supplied. Currency conversion and user-entered expense estimates remain available.

User searches, saved activities, and lists are stored in the browser's `localStorage`; they are not synchronized between devices. Demo workspace changes are temporary and separate from user data.

New plans start on today's local date. Existing plan dates and scheduled activities remain unchanged unless edited. Trip route actions are disabled when the visible itinerary has no located stops.

App data uses versioned local storage with validated migrations. Use **Backup and restore** near the top of the app to download a JSON backup, preview and confirm an import, or reset saved app data. Backups exclude credential-named fields. If saved data cannot be loaded or migrated, the recovery panel opens automatically and preserves the original data until reset or successful restore.

## Development

Requirements: Node.js and npm.

```sh
npm install
npm run dev
```

## Validation

```sh
node --test tests/*.test.mjs
npm run typecheck
npm run lint
npm run build
```

The tested browser for this submission is Chromium. Other browser compatibility has not been verified. See [spec.md](./spec.md) for product requirements and the staged implementation plan.

## Plan and pricing

Choose **Try Demo**, then **Plan** to compare the sample plans. Open an activity in
the saved-activities panel and choose **Schedule**, or drag it onto a calendar date
on a computer. Use **Details** for opening hours, forecast, quotes, and removal.
The calendar supports seven-day, week, and month views. Plan settings and schedules
persist in browser storage. Demo plans use separate storage from live plans.
Demo changes to Explore and Saved still last only for the current session.

Run the planning and remediation tests with `node --test tests/*.test.mjs`.

The public ExchangeRate-API feed supplies display-currency conversion. Live supplier
ticket pricing is out of scope. The optional pricing adapter is retained for future
work; it is not part of this submission. Manual cost estimates and Demo sample quotes
remain available.

Scheduled activities use their saved location time zone when available. New activities
without a known time zone default to `America/Denver`; change the field for places in
another time zone. When adding an activity from Explore or Saved, choose its destination
plan before setting the schedule.

Live routes use OSRM for driving only. Walking, bicycling, and transit estimates are
available only in Demo. Currency-rate access requires no application credential.

### Explore browser regression checks

Build and serve the production bundle with `npm run build` and
`npm run preview -- --host 127.0.0.1 --port 4191`.

- Chromium: start an isolated browser profile with remote debugging on port
  `9227`, then run `node tests/explore.browser.mjs`.
- Set `NEAR_ME_TEST_URL` to test a different preview or deployed URL.
  Append `--live` to report real-provider city-search outcomes. The default
  suite intercepts search provider calls in the browser for repeatable failure,
  recovery, timeout, and stale-response checks.

Explore logs request outcomes, durations, and HTTP statuses at debug level with
the `[near-me search]` label. If the provider cannot complete the full nearby
query, Explore can show clearly labeled partial live results from a smaller
area. Search errors and partial results can be retried from Explore.

### Activity discovery and GitHub Pages

Geoapify is the default when a browser key is configured. Explore displays the
active provider. A failed Geoapify request falls back to Overpass.
**Use Overpass fallback** reruns the current location search with Overpass. With no key configured, Explore starts on Overpass. Both live
providers enforce the 50-kilometer radius limit. Demo uses bundled data independently
of both providers.

For local use, add `VITE_GEOAPIFY_API_KEY` to the ignored `.env.local` and restart
Vite. The authorized local origin is `http://localhost:5173`. Open
`http://localhost:5173/FINAL_PROJECT/` and keep Vite on port 5173. The local
and GitHub Pages builds use separate origin-restricted browser keys.
Add `?places=overpass` to the URL to start on Overpass for testing.

For GitHub Pages:

1. Create a separate Free-plan browser key in
   [Geoapify MyProjects](https://myprojects.geoapify.com/). Use an access
   restriction for the published origin, `https://oliveajh.github.io`. The
   `/FINAL_PROJECT/` path is outside the origin. Follow the
   [Geoapify API key guide](https://myprojects.geoapify.com/help/api-keys/).
2. In the upstream repository, go to **Settings → Secrets and variables →
   Actions → New repository secret** and save it as `GEOAPIFY_BROWSER_KEY`.
   Keep keys out of source control, screenshots, and logs. The compiled site
   exposes its restricted browser key to visitors by design. Keep private
   server and supplier credentials out of Vite and Pages.
3. Run **Deploy GitHub Pages** from the Actions tab after changing the secret.
   In the published Explore view, confirm Geoapify is listed before switching
   providers. Search a city and confirm places appear. Then test **Use Overpass
   fallback**. If the secret is missing, the workflow warns and builds with
   Overpass.

The published app is at <https://oliveajh.github.io/FINAL_PROJECT/>. See
[Submission scope audit](SUBMISSION_SCOPE_AUDIT.md) for the approved scope and
[final validation report](FINAL_SUBMISSION_VALIDATION.md) for current evidence.

- `node tests/places-pilot.mjs` runs the live Overpass benchmark with three city
  centers, four radii, a shared category crosswalk, and a cap of 40 records.
- On the approved local Vite origin, compare the original centered search and
  the updated Geoapify pilot in the browser console with
  `await import('/FINAL_PROJECT/tests/places-pilot.mjs').then(async m => { for (const distribute of [false, true]) await m.runPilot('geoapify', console.log, { distribute }) })`.
  This runs 12 searches per strategy and prints counts, reach, timings, and
  estimated credits. Each updated search uses one center request for up to 20
  rows. A full page triggers four requests biased toward different parts of the
  same circle. The updated search uses up to five credits. Result limits and
  failed requests are reported separately. The circle is a search boundary and
  returned places are a sample.
- Select a smaller radius to narrow cached results. Select a larger preset or
  choose **Search activities** after typing a larger radius to fetch more places
  when the cached search does not cover that distance. Category, name and sort
  controls work on the fetched results without using Geoapify credits.
- In place details, **Find more information** appears for places with a linked
  Wikidata ID. The lookup uses the record's English short description and links
  to its official site and Wikipedia when available. No images are imported.
  A future photo feature should verify each Commons file's license and author
  before displaying it, and preserve any required attribution and license links.
  See [Commons reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia/en).
- For controlled Geoapify browser tests with a configured local browser key, use
  `NEAR_ME_TEST_URL=http://localhost:5173/FINAL_PROJECT/ node tests/explore.browser.mjs --geoapify`.
  Set `NEAR_ME_WEBDRIVER` as above for Safari, or add `--live` for real provider
  smoke checks. The controlled test intercepts provider requests in the browser.

Live location lookup uses Geoapify when authorized. For city and postal-code
lookups, the app can fall back to Open-Meteo before trying Photon. Open-Meteo uses
using [GeoNames data](https://www.geonames.org/) under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app formats
provider results for display. Demo maps use OpenStreetMap tiles when available and fall back to simplified
roads and water from
[U.S. Census Bureau TIGERweb](https://tigerweb.geo.census.gov/tigerwebmain/TIGERweb_main.html)
for the bundled Demo locations.
