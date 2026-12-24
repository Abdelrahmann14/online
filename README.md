# online

Arabic (RTL) single-teacher exam-prep platform. Spring Boot + Supabase Postgres
(JDBC only) backend, React 19 + Vite + Tailwind 4 frontend. See
[PROJECT_PLAN.md](PROJECT_PLAN.md) for the full plan and `docs/` for the design
system, text rules, and open-question decisions.

## Layout

```
online-server/   Spring Boot 3.4 / Java 21 (auth, RBAC, Flyway schema, health)
online-web/      React 19 + Vite + TS + Tailwind 4 (workspaces; design-tokens pkg)
docs/            DESIGN_SYSTEM.md, TEXT_RULES.md, DECISIONS.md
```

## Prerequisites

- JDK 21 (any distribution). Maven not required — use the `./mvnw` wrapper.
- Node 20+.
- A Supabase project (Postgres). You supply the credentials in `.env`.

## Backend

```bash
cd online-server
cp .env.example .env      # then fill DB_*, JWT_SECRET (>=32), SEED_ADMIN_*
./mvnw spring-boot:run    # Flyway applies V1/V2 on startup; SeedRunner ensures the super admin
```

Health: `GET /api/health` (liveness, no DB) · `GET /api/health/ready` (readiness, DB).
Login: `POST /api/auth/login {email,password}` → `{ token, user }`.

## Frontend

```bash
cd online-web
npm install
npm run dev               # http://localhost:5174 ; /api proxied to :8001
```

Build: `npm run build` (runs `tsc --noEmit` then `vite build`).
Regenerate theme after editing tokens: `npm run tokens`.

Every push to `main` that touches `online-web/` publishes the web app to GitHub
Pages (`.github/workflows/pages.yml`). The API does not run there, so sign-in
and live courses are off until it is hosted and the `API_URL` variable is set.
On the computer that runs the API, open the site once with `?local=1` to use it
(`CORS_ALLOWED_ORIGINS` in `.env` must list the Pages origin and `http://localhost:5174`); `?local=0` undoes it.
To use it from any phone or laptop instead, run `share.cmd` while the API is running:
it opens a Cloudflare tunnel and points the published site at it until stopped.
