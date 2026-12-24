# Hardening & performance checklist (Phase 7)

Owner decision: **no deployment / publishing**. Everything that runs against a
live host or an external service is intentionally left **PENDING**, documented
here so it is a known, deliberate gap and not an oversight.

## Security — done (local, in-repo)

- [x] **RLS deny-all** on all 24 core tables (`V3__rls_deny_all.sql`). No policies
      => the Supabase Data API roles (`anon`/`authenticated`) read nothing; the
      Spring backend connects as owner/superuser and bypasses RLS. Not forced, so
      the owner keeps full access. Postcondition asserts RLS on all 24 tables.
- [x] **Revoke** table/sequence/function privileges from `anon`/`authenticated`
      (guarded; no-op on a plain local cluster).
- [x] **Security response headers** (`SecurityConfig`): `X-Frame-Options: DENY`,
      `Referrer-Policy: strict-origin-when-cross-origin`, HSTS (1y, subdomains,
      emitted on HTTPS only), `Permissions-Policy` locking geolocation/mic/camera,
      `X-Content-Type-Options: nosniff` (default).
- [x] **Actuator lockdown**: only `/actuator/health` is public; `/actuator/**`
      (metrics/info) requires `ROLE_ADMIN`.
- [x] **Stateless JWT**, CSRF off (bearer not cookie), BCrypt-12, per-user + per-IP
      login rate limiting, `@PreAuthorize` on every admin route (Phases 0-5).
- [x] **Least-privilege DB role** template (`ops/least-priv-role.sql`): DML-only
      login role with `BYPASSRLS`, for the app runtime in prod. DDL/Flyway stay on
      the owner role.
- [x] **Prod profile** (`application-prod.yml`): secrets required from env (no dev
      fallbacks), Swagger off, actuator health-only, `show-details: never`.

## Security — pending (needs a live Supabase project / host)

- [ ] **Supabase Data API OFF** (dashboard: Settings -> API). RLS is the
      belt-and-braces; turning the API off is the belt.
- [ ] Apply `ops/least-priv-role.sql` on the real project; switch app
      `DB_USER`/`DB_PASSWORD` to `online_app`.
- [ ] Rotate `JWT_SECRET`, DB password, and any API keys for prod.
- [ ] TLS termination + security headers at the edge (Caddy), same region as DB.

## Performance — done (local)

- [x] **Index audit**: V1 already covers all FK child columns, member-search
      trigram GINs, list-order composite, and hot partial indexes (unused voucher
      code, active enrollment by lecture).
- [x] **Dashboard aggregate indexes** (`V4__perf_indexes.sql`):
      `enrollment(status, source)`, `voucher(status)`.
- [x] **Local latency probe**: p95 measured on hot endpoints (login, dashboard,
      catalog, member search) against the running backend. Target p95 < 800 ms.

## Performance — pending (needs a throwaway host)

- [ ] **k6** smoke/read/write load test against a disposable project (the plan's
      SLO gate: p95 < 800 ms under load, 0 rejected writes). Not run: no host.

## Text rules

- [x] Ripgrep audit for em/en dashes (`—`/`–`) and Arabic-Indic digits
      (`٠-٩`) across `online-web/src` and `online-server/src`. All hits removed
      (2 user-facing strings + 3 comments).

## Deploy — pending (owner: not now)

- [ ] Caddy reverse proxy, host in the DB region, prod profile live, keep-awake,
      automated backups, final live-healthcheck. **Deliberately not done.**
