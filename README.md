# Near Me

Near Me is a local-first trip-planning web app for discovering nearby activities, saving places, and organizing trip days.

## Explore and Saved build

Explore groups location, weather, activity search, and results in one card. Its Filter and Sort panel stays fixed while open, and the bottom-right layout switch shows the alternate device. Explore also supports radius and activity filters, custom categories, date and opening-hours filtering, map markers, ratings, weather, and saved searches. Saved supports activity collections, named lists, and list management. Demo mode uses bundled data only and makes no network requests.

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
