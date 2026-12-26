# online

Arabic (RTL) single-teacher exam-prep platform. Spring Boot + Supabase Postgres
(JDBC only) backend, React 19 + Vite + Tailwind 4 frontend. See
[PROJECT_PLAN.md](PROJECT_PLAN.md) for the full plan and `docs/` for the design
system, text rules, and open-question decisions.

## Layout

```
online-server/   Spring Boot 3.4 / Java 21 (auth, RBAC, Flyway schema, health)
online-whatsapp/ Node service holding the linked WhatsApp number (codes, messages)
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

## WhatsApp

```bash
cd online-whatsapp
npm install
npm start                 # http://127.0.0.1:8011, for online-server only
```

It needs `WHATSAPP_KEY` (16+ random characters) in `online-server/.env`; the API
reads the same line. Link the number from the dashboard: «الواتساب», then scan the
code from the phone's linked devices. The session is kept in
`~/.online-whatsapp`, outside the project: whoever has it can use the number.
Staff switch the number check and the review of new accounts on and off from
«طلبات التسجيل». To try everything with no number, run `test/fake-server.js`.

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
