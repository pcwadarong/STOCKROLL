# STOCKROLL

Frame your photos, keep your film recipes, and share your signature look

A personal photo-framing PWA for the step after Lightroom. It adds a shooting-info frame (camera, lens, film, Fujifilm simulation) to an edited photo and exports it at the right ratio for each platform. Photos are processed on-device only and are never stored on a server.

## Getting started

```bash
pnpm install
pnpm dev
```

Framing works with that alone, and gear and recipes are kept in the browser. Accounts need the backend as well. Put these in `.dev.vars` and run `pnpm dev:api` in a second terminal:

```bash
BETTER_AUTH_SECRET=      # openssl rand -base64 32
GOOGLE_CLIENT_ID=        # OAuth client with http://localhost:5173/api/auth/callback/google
GOOGLE_CLIENT_SECRET=
```

| Command                                        | Purpose                                                               |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| `pnpm dev`                                     | Dev server                                                            |
| `pnpm dev:api`                                 | Backend (Worker, D1, R2) with local data                              |
| `pnpm run deploy`                              | Apply database migrations, then deploy to Cloudflare                  |
| `pnpm build`                                   | Type check + production build (`dist/`, including the service worker) |
| `pnpm lint` / `pnpm check-types` / `pnpm test` | Lint / type check / Vitest                                            |
| `pnpm commit`                                  | Create a commit message with an allowed type                          |

## Docs

- [AGENTS.md](AGENTS.md) — single source of truth for architecture, styling and domain rules
- [docs/architecture.md](docs/architecture.md) — technical design and the reasoning behind it
- [docs/verification.md](docs/verification.md) — how to check what unit tests cannot reach (signed-in screens, migrations, devices)
