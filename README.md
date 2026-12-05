# Near Me

Near Me is a local-first trip-planning web app for discovering nearby activities, saving places, and organizing trip days.

## Explore and Saved build

Explore keeps location, a titled weather forecast, and saved searches together in the sidebar. The map scrolls with the page; activity search lives in the fixed Filter and Sort panel, and matching results appear below the map with numbered pins linking each result to its marker. Explore also supports radius, rating, price, date and opening-hours filtering in outlined groups, plus the bottom-right layout switch. Saved supports activity collections, named lists, and list management. Demo mode uses bundled data only and makes no network requests.

Live Google Maps and Places features require a Google Maps JavaScript API key restricted to the app's approved origins and APIs. Copy `.env.example` to `.env.local` and add the restricted key locally; never commit the key. Open-Meteo forecasts are requested only for live searches. No authorized activity-price provider is configured, so live results do not show fabricated supplier offers. Demo offers are clearly labeled sample data.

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
