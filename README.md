# Near Me

Near Me is a local-first trip-planning web app for discovering nearby activities, saving places, and organizing trip days.

## Explore and Saved build

Explore keeps location and weather in the sidebar, with a blue-tinted seven-day forecast row and temperature icons. Activity search lives in the fixed Filter and Sort panel; matching results appear below the map with numbered pins linking each result to its marker. Explore also supports radius, rating, price, date and opening-hours filtering, saved searches, and the bottom-right layout switch. Saved supports activity collections, named lists, and list management. Demo mode uses bundled data only and makes no network requests.

Live Google Maps and Places features require a Google Maps JavaScript API key restricted to the app's approved origins and APIs. Copy `.env.example` to `.env.local` and add the restricted key locally; never commit the key. Open-Meteo forecasts are requested only for live searches. No authorized activity-price provider is configured, so live results do not show fabricated supplier offers. Demo offers are clearly labeled sample data.

User searches, saved activities, and lists are stored in the browser's `localStorage`; they are not synchronized between devices. Demo workspace changes are temporary and separate from user data.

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
