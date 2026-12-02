# Near Me

Near Me is a local-first trip-planning web app for discovering nearby activities, saving places, and organizing trip days.

## Foundation build

This build establishes the React + Vite + TypeScript application shell, the Explore / Saved / Plan / Trip navigation, typed domain and provider contracts, and versioned browser storage. External APIs, maps, calendar integrations, and trip-planning workflows are intentionally not connected yet.

The app does not require credentials or make external service requests in this foundation stage. User data is stored in the browser's `localStorage`; it is not synchronized between devices.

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
