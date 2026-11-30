# Filasette web

Remix 2 app (server-side rendering, React 18, TypeScript, Tailwind CSS). It renders the catalogue, the player,
the community pages, the admin and the Premium pages, and talks to the Rust API from its loaders and actions.
Overview, setup and credits are in the [main README](../README.md).

## Commands

```bash
npm install
npm run dev         # needs the API; copy .env.example to .env first
npm run typecheck
npm run build && npm start
```

`API_URL` is the API address seen by the web server; `PUBLIC_API_URL` and `MEDIA_URL` are the addresses seen by
the browser when they differ (see `.env.example`). Design notes are in [DESIGN.md](DESIGN.md).
