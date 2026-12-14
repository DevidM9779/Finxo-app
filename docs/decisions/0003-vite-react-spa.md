# 0003. Vite + React single-page app

- Status: Accepted
- Date: 2026-12-13

## Context
Finxo is a heavily interactive, client-side simulator: a draggable Sankey, live-updating charts, simulations in Web Workers, data in IndexedDB. It runs in the browser on phones and desktops. The app sits behind an onboarding flow with private data, so it has no SEO needs, and there is no server (ADR 0002).

## Decision
Build a standard React single-page app on Vite, with React Router in SPA mode. The build output is static files that any static host can serve. There is no service worker, web app manifest or offline caching layer. If we want a public marketing site, it will be a separate project.

## Alternatives considered
- **Next.js (or Remix):** their strengths are server rendering, server components, routing and data fetching on a server. We have no server and no SEO pages, so we would carry the framework's complexity and SSR constraints (e.g. browser-only APIs like IndexedDB and workers) while using little of its value. Static export works, but then Next is just a heavier Vite.
- **SvelteKit / SolidStart:** excellent performance, but a smaller ecosystem for what we need (shadcn/ui and Radix, Testing Library patterns, Recharts). React is also the most common choice, which helps AI assistants and future contributors.
- **React Native / Expo, or native apps:** best native feel, but app-store friction, two build targets, and harder use of web libraries like d3-sankey. A web app reaches phones and desktops from one codebase.
- **Adding a PWA layer (service worker, manifest, install prompt):** offline loading and home-screen install, but a caching layer to test and debug (update flows, stale assets, iOS quirks). The skeleton doesn't need it, so we keep the app a plain SPA.
- **Create React App:** deprecated. Vite is its standard successor.

## Consequences
- Fast dev server and builds. Simple static hosting on any CDN.
- The app needs a network connection to load its files. User data still lives only in IndexedDB on the device (ADR 0002), and no request carries it.
- No server rendering means the first load shows a shell until JS runs. That's acceptable behind onboarding.
- Revisit if offline use or home-screen install becomes a requirement (that would need a new ADR), or if we need native device APIs, app-store distribution, or server features (sync, bank linking) that would favor a full-stack framework.
