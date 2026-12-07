# Near Me

Near Me is a local-first trip-planning web app for discovering nearby activities, saving places, and organizing trip days.

## Explore and Saved build

Explore uses OpenStreetMap data for location lookup and nearby place search, with no API key or sign-in required. The map scrolls with the page; activity search lives in Filter and Sort, and results appear below the map. Open-Meteo provides forecasts. Public geocoding, place-search, routing, and map-tile services require an internet connection and may throttle requests or be temporarily unavailable. The map displays OpenStreetMap attribution.

Google Maps and Places are no longer used. Google Calendar remains an optional separate integration. No authorized activity-price provider is configured, so live results do not show fabricated supplier offers. The application always starts in live search mode.

User searches, saved activities, and lists are stored in the browser's `localStorage`; they are not synchronized between devices. Demo workspace changes are temporary and separate from user data.

App data uses versioned local storage with validated migrations. Use **Backup and restore** near the top of the app to download a JSON backup, preview and confirm an import, or reset saved app data. Backups exclude credential-named fields; Google Calendar access tokens are not stored in app data. If saved data cannot be loaded or migrated, the recovery panel opens automatically and preserves the original data until reset or successful restore.

## Development

Requirements: Node.js and npm.

```sh
npm install
npm run dev
```

## Validation

```sh
npm run typecheck
npm run lint
npm run build
```

See [spec.md](./spec.md) for product requirements and the staged implementation plan.

## Plan and pricing

Choose **Try Demo**, then **Plan** to compare the sample plans. Open an activity in
the saved-activities panel and choose **Schedule**, or drag it onto a calendar date
on a computer. Use **Details** for opening hours, forecast, quotes, and removal.
The calendar supports seven-day, week, and month views. Plan settings and schedules
persist in browser storage. Demo plans use separate storage from live plans.
Demo changes to Explore and Saved still last only for the current session.

Run the planning and remediation tests with `node --test tests/*.test.mjs`.

Live supplier quotes and display exchange rates can be connected through an approved
server-side pricing adapter. Set `VITE_PRICING_API_URL` in `.env.local` to its public
base URL. The browser sends requests to these endpoints:

- `GET /rates?base=USD` returns a source name, timestamp, supported currency codes
  in `currencies`, and units per USD indexed by code in `rates`.
- `GET /offers` accepts `placeId`, `date`, and JSON objects in `travelers` and
  `ages`. Age-sensitive ticket groups can send an age array in years for each
  ticket type. The endpoint returns authorized offers in the app's `ProviderOffer`
  format.
  The adapter should only mark applicability confirmed for the requested date and party.

Keep supplier and exchange-rate credentials on the server. Demo uses bundled sample
quotes and exchange rates. Without a live adapter, live plans support USD budgets,
manual cost estimates, and unknown-cost reporting.

### Explore browser regression checks

Build and serve the production bundle with `npm run build` and
`npm run preview -- --host 127.0.0.1 --port 4191`.

- Chromium: start an isolated browser profile with remote debugging on port
  `9227`, then run `node tests/explore.browser.mjs`.
- Safari: enable **Allow Remote Automation**, start `safaridriver -p 9544`,
  then run `NEAR_ME_WEBDRIVER=http://127.0.0.1:9544 node tests/explore.browser.mjs`.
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
active provider. **Use Overpass fallback** reruns the current location search
with Overpass. With no key configured, Explore starts on Overpass. Demo uses
bundled data independently of both providers.

For local use, add `VITE_GEOAPIFY_API_KEY` to the ignored `.env.local` and restart
Vite. Use a separate Free-plan key restricted to your exact local origin, such
as `http://localhost:5173`. Add `?places=overpass` to the URL to start on Overpass
for testing.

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

See [Submission scope audit](SUBMISSION_SCOPE_AUDIT.md) for proposed scope
revisions and open acceptance checks.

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
