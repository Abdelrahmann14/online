# `online` — Production Build Plan

> Arabic-language, single-teacher exam-prep platform. A ground-up rebuild modelled on the observed product **mrsherif-osama.com**, engineered with the proven patterns of the **Center** reference project (`C:\dev\Center`).
>
> Status: **PLAN — for review before any code is written.** Nothing here is built yet. We build in phases; you review after each phase before we move to the next.

---

## 0. بالبلدي — الخلاصة قبل ما نبدأ

إحنا هنبني منصة تعليم أونلاين لمدرس واحد (زي موقع مستر شريف) بآلاف الطلاب. الطالب بيتصفّح الصفوف والكورسات والمحاضرات، بيشتري المحاضرة أو العرض **بكود** (redeem)، بيتفرّج على الفيديو **عدد مرات محدود**، بيحل امتحان MCQ، وبيشوف نتايجه وإحصائياته. الأدمن عنده باك-أوفيس بيدير: الكورسات ← المحاضرات ← المحتوى (فيديو/امتحان) ← أسئلة الامتحان، الماتيريال، العروض، الأكواد، الأعضاء، والصلاحيات (RBAC).

**الستاك** (زي ما اتفقنا وزي Center): 
- الباك اند **Spring Boot 3.4 / Java 21**، داتا بيز **Supabase Postgres** (بنكلّمها بـ JDBC بس — مش بنستخدم supabase-js خالص)، هجرات **Flyway**، أمان **JWT**. 
- الفرونت **React 19 + Vite + TypeScript + Tailwind 4**، عربي RTL. 
- الفيديو على **YouTube unlisted**، والعدّ المحدود بيتفرض من السيرفر. 
- الدفع **أكواد بس** (مفيش بوابة دفع).

**الفلسفة**: ناخد "التكتيكات الثابتة" من Center (الأداء، الأمان، طريقة الداتا بيز والاندكسيس والريل تايم) — بس **نبسّط**: مشروعنا مدرس واحد فمش محتاج التعقيد بتاع Center (تعدد المدرسين، السينك أوفلاين، واتساب، جوجل...). كل قرار في البلان مكتوب معاه "ليه".

**أنت هتراجع بعد كل مرحلة قبل ما نكمّل.** المراحل في [قسم 18](#18-build-roadmap--الطريق-بالمراحل).

---

## 1. Product scope & the reference

### 1.1 What `online` is
A single-teacher, single-subject (Arabic language) exam-prep platform for Egyptian secondary/prep students. Two faces:

- **Student/public site:** browse grades → courses → lectures/offers; buy access with a code; watch limited-view videos; download materials; take timed MCQ exams; view results and personal stats; manage profile.
- **Admin back-office:** manage the catalog (courses → lectures → items → questions), materials, offers (bundles), voucher/code generation, members (users), enrollments, dashboards, and role-based access control for staff.

### 1.2 The two source inputs
| Input | Role | Location |
|---|---|---|
| **mrsherif-osama crawl** | The **WHAT** — features, screens, entities, fields, flows, business rules | `C:\Users\Abd ElRahman\OneDrive\Desktop\scraper\output-admin` + `output-student` |
| **Center project** | The **HOW** — Spring Boot + Supabase + React engineering patterns, config, security, DB craft, deploy | `C:\dev\Center` (`center-backend`, `center-web`, `SUPABASE_DB_AUDIT.md`, `SUPABASE_DB_REMEDIATION.md`) |
| **Slack style ref** | The **LOOK** — color/spacing/radius/shadow/type tokens | `Downloads/DESIGN (5).md` |

### 1.3 What we copy from Center vs. what differs
**Copy (the "solid advice"):** Supabase-as-database-only over JDBC; pooler-safe Hikari config; Flyway-owned schema; package-by-feature layering; RFC-7807 error contract; `@Version` optimistic locking + app-side audit columns; validated `@ConfigurationProperties`; long-JWT + short server-side permission cache; security lockdown (Data API off, RLS deny-all, least-privilege DB role); **poll-a-cursor, never LISTEN/NOTIFY behind the pooler**; measured indexing (FK-covering, partial, `pg_trgm` GIN); per-table autovacuum/fillfactor tuning; k6 smoke/read/write SLOs; Arabic-only RTL discipline; Tailwind-v4 token pipeline.

**Differs (deliberately — with reasons):**
| Center has | `online` | Why |
|---|---|---|
| Multi-tenant (`@TenantId` on `admin_id`) | **Single-tenant** — no `admin_id` anywhere | You chose one teacher + students. Drops the biggest source of complexity and a whole class of leak bugs. |
| Offline-sync engine (IndexedDB, `sync_change_log`, push/pull, idempotency ledger) | **None** | Students are online to watch video/take exams. No offline write need. Removes the single largest subsystem. |
| WhatsApp/Meta/Evolution, Google Contacts, OMR sheets, finance invoicing | **None** (payment = codes only) | Out of scope for this product. |
| Hand-rolled SWR cache (framework-agnostic core for future RN/desktop) | **TanStack Query** | No multi-client core needed; a mature library is less code and less risk. (See §8.3.) |
| Video: n/a | **YouTube unlisted + server-side view accounting** | Your choice. Abstracted behind a `VideoProvider` so Bunny/Vimeo drop in later. |

---

## 2. Architecture overview

```
┌───────────────────────────────────────────────────────────────────┐
│  Browser (Arabic, RTL)                                              │
│  React 19 + Vite + TS + Tailwind 4                                  │
│  TanStack Query · JWT in memory+localStorage · route-lazy           │
└───────────────┬───────────────────────────────┬────────────────────┘
                │ REST /api/** (same origin)     │ YouTube IFrame embed
                ▼                                 ▼  (unlisted videoId)
┌───────────────────────────────────────┐   ┌──────────────────────┐
│  Spring Boot 3.4 / Java 21 (stateless) │   │  YouTube (video CDN)  │
│  Controller→Service→Repository→Entity  │   └──────────────────────┘
│  JWT · RBAC · RFC-7807 · MapStruct     │
│  Flyway on startup · @Version          │
└───────────────┬───────────────────────┘
                │ JDBC (Session Pooler, prepareThreshold=0)
                ▼
┌───────────────────────────────────────┐
│  Supabase Postgres  (DATABASE ONLY)    │
│  Data API DISABLED · RLS deny-all      │
│  app connects as least-priv role       │
│  Supabase Storage → materials (files)  │
└───────────────────────────────────────┘
```

**Serving:** Caddy serves the built React app and reverse-proxies `/api` to Spring on **one origin** → no CORS in production. **Region:** host Spring in the **same region as Supabase** (DB round-trips dominate latency).

**بالبلدي:** الفرونت بيكلّم الباك بس عن طريق `/api`. الباك هو الوحيد اللي بيكلّم الداتا بيز. الفيديو بييجي من يوتيوب مباشرة (مش بيستهلك من الباندويث بتاعنا — ده مكسب كبير). الداتا بيز مقفولة من بره تماماً (الـ Data API متقفل + RLS).

---

## 3. Tech stack & pinned versions

**Backend** (`online-server`, `com.online`): Spring Boot **3.4.x**, Java **21**, Spring Web, Spring Data JPA / Hibernate 6, Spring Security + **JJWT 0.12.x** (HS256), **Flyway** (+ `flyway-database-postgresql`), **PostgreSQL** JDBC, **MapStruct 1.6** + **Lombok**, springdoc-openapi 2.7 (dev only), Actuator + Micrometer, Bean Validation. Build: Maven wrapper (`./mvnw`).

**Frontend** (`online-web`): React **19**, TypeScript **5.7** (strict), Vite **6**, react-router-dom **7**, Tailwind CSS **4** (CSS-first `@theme`, no `tailwind.config.js`), **@tanstack/react-query 5**, a thin `fetch`/axios client, `react-hot-toast`, `lucide-react`, Vitest. Verify with `tsc --noEmit`.

**Data/infra:** Supabase (Postgres + Storage), YouTube (unlisted), Caddy, a non-sleeping host (Hetzner CAX11 / Fly.io / Oracle A1) in Supabase's region.

**Fonts:** **Noto Kufi Arabic** for all UI text (Slack's Latin display faces do not cover Arabic); **Space Grotesk** (tabular) reserved for money/number columns. Slack's type **scale/weights/tracking** are kept.

---

## 4. Repository & module layout

Mirror Center's shapes. Monorepo for web (npm workspaces) so a design-token package can drive Tailwind.

```
C:\dev\online\
├─ docs\                       # this plan, design system, text rules, per-feature specs
├─ online-server\              # Spring Boot
│  ├─ pom.xml
│  ├─ .env  (gitignored)       # DB creds, JWT secret, youtube api key
│  ├─ src\main\java\com\online\
│  │  ├─ auth\        {controller,dto,security,service}
│  │  ├─ user\        {controller,dto,entity,mapper,repository,service}   # unified members
│  │  ├─ rbac\        {role,permission,assignment}
│  │  ├─ catalog\     grade,course,lecture,item,material  {…}
│  │  ├─ exam\        exam,question,choice,attempt         {…}
│  │  ├─ video\       {provider,view-accounting,controller,service}
│  │  ├─ offer\       {controller,dto,entity,mapper,repo,service}
│  │  ├─ voucher\     {controller,dto,entity,repo,service}   # generation + redeem
│  │  ├─ enrollment\  {…}
│  │  ├─ dashboard\   {controller,dto,service}               # admin totals + student stats
│  │  └─ common\      {config,entity,enums,exception,web,validation,util}
│  ├─ src\main\resources\  application.yml (+dev/+prod), db\migration\V*.sql
│  ├─ src\test\java\...     unit + migration + security tests
│  └─ loadtest\            smoke.js load.js write.js (k6)
└─ online-web\
   ├─ package.json          # workspaces: ["packages/*"]
   ├─ packages\design-tokens\  tokens.js + generate-theme.mjs → theme.css   # Slack palette lives here
   ├─ vite.config.ts         # @→src, proxy /api→:8001, versionStamp plugin
   └─ src\
      ├─ index.css           # @import tokens theme.css, RTL defaults, fonts
      ├─ lib\   api.ts (fetch+JWT), queryClient.ts, format.ts (ar-EG digits/EGP)
      ├─ auth\  AuthContext.tsx (JWT, /auth/me, guards)
      ├─ components\  ui.tsx (Select, Modal, FieldError, Loader, Table, Pagination…), icons.tsx
      ├─ pages\  layout shells (AdminLayout, StudentLayout, PublicLayout)
      └─ modules\  users, rbac, courses, lectures, items, exams, offers, vouchers,
                   enrollment, dashboard, student(profile,lectures,results,stats), redeem
```

---

## 5. Data model (Postgres, single-tenant)

Conventions (from Center): **uuid PKs** (`gen_random_uuid()`); `timestamptz` everywhere with `created_at/updated_at`; **status/type as `varchar + CHECK`, never native enum** (widening a set is a cheap constraint swap, not a locking `ALTER TYPE`); snake_case; indexes `<t>_<cols>_idx`, unique `_uidx`, FK `_fk`; `@Version` on edited rows; app-side audit columns `created_by/updated_by`. No `admin_id`/tenant column anywhere.

### 5.1 Entities

**Identity & RBAC**
- `app_user` — `id, first_name, second_name, email(unique), phone, parent_phone, city, school, gender CHECK(male,female), grade_id FK→grade NULL, status CHECK(active,inactive) default active, password_hash, created_at, updated_at, version`. One unified table for students **and** staff (observed: admin privilege is just a role on a member row). A student = a user with the `STUDENT` role and no staff role.
- `role` — `id, name(unique), created_at, updated_at`. Seed: `SUPER_ADMIN, ADMIN, ASSISTANT, STUDENT`.
- `permission` — `id, code(unique)`. Codes follow observed pattern `action:resource[:sub]` (e.g. `read:courses`, `create:course:lectures`, `delete:course:lecture:materials`, `activate:users`, `associate:users:roles`).
- `user_role` — `(user_id, role_id)` PK. `role_permission` — `(role_id, permission_id)` PK. `user_permission` — `(user_id, permission_id)` PK (direct per-user grants, observed).

**Catalog**
- `grade` — `id, label_ar, level CHECK(prep,secondary), year int CHECK 1..3, sort_order, active`. Compound (level+year) explains the 4 homepage options and the offer form's two selects. *(Open Q: confirm level+year model — see §19.)*
- `course` — `id, name, grade_id FK, status CHECK(active,inactive), type CHECK(online,center), creator_id FK→app_user, created_at, updated_at, version`. Aggregates (student_count, lecture_count, total_hours) are **computed on read**, not stored (Center rule: derived values drift).
- `lecture` — `id, course_id FK, name, price numeric(10,2), status CHECK(active,inactive), created_at, updated_at, version`. Counts/duration computed on read.
- `lecture_item` — `id, lecture_id FK, type CHECK(video,exam), sort_order int, created_at`. Ordering (`تغيير الترتيب`) via `sort_order`.
- `video` — `lecture_item_id PK/FK, title, description, provider CHECK(youtube) default youtube, external_ref (YouTube videoId), duration_seconds int, max_views int NULL (NULL=unlimited), created_at, updated_at, version`.
- `exam` — `lecture_item_id PK/FK, name, duration_minutes int, pass_percentage int CHECK 0..100, max_attempts int NULL (NULL=unlimited), created_at, updated_at, version`.
- `question` — `id, exam_item_id FK→lecture_item, text, sort_order, created_at, version`.
- `choice` — `id, question_id FK, text, is_correct boolean, sort_order`.
- `material` — `id, lecture_id FK, title, file_type, description NULL, storage_key (Supabase Storage), sort_order, created_at, updated_at`.

**Commerce & access**
- `offer` — `id, name, brief, grade_id FK, price numeric(10,2), discount numeric(10,2) NULL, slug(unique), status, created_at, updated_at, version`.
- `offer_lecture` — `(offer_id, lecture_id)` PK. Offer↔Lecture M2M bundle (observed as stored, not computed). *(Open Q: bundle granularity — §19.)*
- `voucher` — `id, code(unique), target_type CHECK(lecture,offer), lecture_id FK NULL, offer_id FK NULL, grade_id FK NULL, batch_id FK NULL, status CHECK(unused,used,void) default unused, redeemed_by FK→app_user NULL, redeemed_at NULL, created_by FK, created_at`. `CHECK` that exactly the target matching `target_type` is set.
- `voucher_batch` — `id, target_type, lecture_id NULL, offer_id NULL, grade_id NULL, amount int, created_by, created_at`. Records a generation run (the observed form only takes `amount` + scope).
- `enrollment` — `id, user_id FK, lecture_id FK, source CHECK(voucher,offer,manual), voucher_id FK NULL, status CHECK(active,revoked) default active, created_at, updated_at`. **UNIQUE(user_id, lecture_id).** An offer redemption creates one enrollment per bundled lecture.

**Learning progress (hot tables)**
- `video_view` — `id, user_id FK, video_item_id FK, viewed_at`. One row per authorized open; count per `(user_id, video_item_id)` enforces `max_views`. **Index `(user_id, video_item_id)`; fillfactor 90 + aggressive autovacuum** (churny).
- `video_completion` — `(user_id, video_item_id)` PK, `completed_at`. The "completed" flag behind `/user/stats → الفيديوهات المنجزة`, distinct from view count.
- `quiz_attempt` — `id, user_id FK, exam_item_id FK, attempt_no int, status CHECK(in_progress,submitted,expired), started_at, submitted_at NULL, score_pct numeric(5,2) NULL, passed boolean NULL`. **UNIQUE(user_id, exam_item_id, attempt_no).**
- `quiz_answer` — `id, attempt_id FK, question_id FK, choice_id FK NULL`. **UNIQUE(attempt_id, question_id).**

### 5.2 Indexing plan (measured, per Center)
- **FK-covering index on every FK column** (Postgres does not auto-index the child side; unindexed FK = seq-scan + row lock on parent delete/update). This is non-negotiable — Center's audit found 21 missing and it bit at scale.
- **`pg_trgm` GIN** for member search: `gin (lower(first_name||' '||second_name) gin_trgm_ops)` and a phone haystack via an `IMMUTABLE` wrapper function (Center's `phones_haystack` trick) so infix `LIKE '%…%'` is index-served.
- **Partial indexes** for hot subsets: `voucher(code) where status='unused'`; `enrollment(lecture_id) where status='active'`.
- **Composite ordering matches the query**: list endpoints sort by `created_at desc` → `(course_id, created_at desc)` etc.
- Unique: `voucher.code`, `app_user.email`, `enrollment(user_id,lecture_id)`, `offer.slug`.

### 5.3 Migrations
Flyway `V1__init.sql` … forward-only, **idempotent**, each asserting its own postconditions (Center style: a `do $$ … raise exception` guard so an `if not exists` that matched nothing can't leave the DB green-but-wrong). New tables `enable row level security` in their own migration (deny-all defense-in-depth; see §6.4). `REINDEX/CONCURRENTLY` must **not** run inside Flyway (deadlocks on its advisory lock — Center hit `57014`).

**بالبلدي:** المفاتيح كلها uuid، الحالات varchar+CHECK مش enum (عشان التعديل رخيص)، وكل foreign key ليه index (ده درس مهم من Center). جداول المشاهدات والامتحانات "سخنة" فليها ضبط autovacuum خاص. مفيش عمود tenant لأننا مدرس واحد.

---

## 6. Security model

### 6.1 AuthN
Stateless **JWT (HS256, JJWT)**, no server session, no CSRF (bearer, not cookie). `JWT_SECRET` ≥ 32 chars, validated at boot (`@ConfigurationProperties @Validated` fails startup if weak). Claims: `sub`=userId, `role`. Long TTL (sessions persist until logout), the client restores the token on launch. Password hashing **BCrypt (strength 12)**. Public endpoints only: `/api/auth/login`, `/api/auth/logout`, `/api/health*`, swagger (dev). A bad/expired token leaves the context empty and yields an Arabic RFC-7807 `401` via the entry point.

### 6.2 AuthZ (RBAC)
Role hierarchy `SUPER_ADMIN > ADMIN > ASSISTANT > STUDENT` via `RoleHierarchyImpl`. Fine-grained permissions resolved from DB and exposed as `PERM_<code>` authorities; controllers guard with `@PreAuthorize("hasAuthority('PERM_read:courses')")`. **Permissions are NOT baked into the token** — resolved per request but cached **60s per user** with eviction on grant change (revocation within 60s, no token round-trip). The client receives a flat permission-code array for UI gating only; **real enforcement is server-side**. Student vs admin routing is two separate route subtrees (client) backed by server checks.

### 6.3 Login abuse protection
`LoginRateLimiter` in the controller (only the web layer knows the caller; only a wrong password counts). Two counters: per-account+IP and per-IP (stops both single-account hammering and password-spray). Configurable window/lock.

### 6.4 Database hardening (Center's P0 lesson — bake in from day one)
Because Spring talks the **Postgres protocol via JDBC** and never PostgREST/supabase-js:
1. **Disable the Supabase Data API** (Dashboard → Settings → API) — the app never uses it.
2. `REVOKE ALL ON ALL TABLES/SEQUENCES/FUNCTIONS IN SCHEMA public FROM anon, authenticated;` + fix default privileges (a Flyway migration, guarded to no-op on non-Supabase CI).
3. **Enable RLS deny-all** (no policies) on every table as defense-in-depth. New tables opt in in their own migration.
4. App uses a **least-privilege login role** (only DML on its tables; not `postgres`, not `BYPASSRLS`), created once with a password you set.
5. Secrets only in gitignored `.env` (chmod 600 on server), **never logged**, rotated before first deploy.

**بالبلدي:** JWT للأمان، والصلاحيات دقيقة (زي `read:courses`) بتتشيك على السيرفر مش الكلاينت. الداتا بيز مقفولة بالكامل من بره (Data API off + RLS + يوزر صلاحيته محدودة) — ده أهم درس أمان من Center.

---

## 7. Backend design details

- **Layering:** package-by-feature vertical slices; `controller → service(interface+impl) → repository → entity`; Java `record` DTOs cross the wire, entities never leak; MapStruct for mechanical mapping, hand assembly for derived aggregates.
- **Config (`application.yml`) — copy Center's pooler block verbatim:** Hikari `maximum-pool-size=8`, `minimum-idle=2` (NOT a fixed pool — Supabase client cap), `max-lifetime=900000`, `keepalive-time=300000`, `idle-timeout=300000`, `connection-timeout=8000` (fast 503, not 30s freeze), **`data-source-properties.prepareThreshold=0`** (pooler has no server-side prepared statements). JPA `open-in-view=false`, `ddl-auto=none` (Flyway owns), `batch_size=50`, `order_inserts/updates=true`, **no `hibernate.jdbc.time_zone`** (corrupts zone-less columns off-UTC). Jackson `SNAKE_CASE`. Pageable capped at a sane max (e.g. 200), zero-indexed. Actuator exposes `health,info,metrics` only; health details when-authorized; **split liveness (`/health`, no DB) vs readiness (`/health/ready`, touches DB)** so a slow DB doesn't cause restart loops. Prod profile: swagger off, no stacktrace/message in errors.
- **Errors:** one `@RestControllerAdvice` → RFC-7807 `ProblemDetail`, `detail` in Arabic. `ApplicationException` base + `ResourceNotFound(404)`, `BusinessRule(409/422)`, `DuplicateResource(409)`, `TooManyAttempts(429)`. Map `DataIntegrityViolation`→409 with the Postgres constraint name → a specific Arabic message; DB-unreachable→503 (one log line); `OptimisticLockingFailure`→409. Catch-all 500 returns a short reference id (logged with the stack).
- **Entities:** assigned-UUID + `Persistable.isNew()` so `save()` inserts cleanly; `@Version long`; `@CreatedBy/@LastModifiedBy/@LastModifiedDate` via `AuditorAware` (falls back to `system`); `PersistableEnum` + `@Converter(autoApply)` for the CHECK-backed enums (one type serves DB + JSON + validation).
- **Persistence:** `@Transactional(readOnly=true)` on queries; interface projections to avoid hydrating entities; `@EntityGraph`/fetch-join for N+1; bulk `@Modifying` over load-mutate-save; offset pagination capped (keyset only if a list ever needs it).
- **Reliability:** every outbound HTTP call (YouTube Data API for metadata, if used) via a `RestClient` **with connect+read timeouts**; scheduler pool sized for the (few) jobs; bounded async executor + `CallerRunsPolicy`; a `RequestSizeLimitFilter` caps JSON body before handlers.
- **No outbox/sync engine by default** — nothing external needs exactly-once here. (Pattern kept in back pocket if email/SMS is added later.)

---

## 8. Frontend design details

### 8.1 Design system — reconciling Slack tokens with Arabic RTL
Adopt the Slack `DESIGN (5).md` **color, spacing, radius, shadow, elevation, and type-scale** tokens as the foundation, wired through Center's token pipeline: `packages/design-tokens/tokens.js` (one JS object) → `generate-theme.mjs` → Tailwind v4 `@theme` in `theme.css` → `@import` once in `index.css`. Never hardcode a brand hex; use semantic utilities (`bg-aubergine`, `text-carbon`, `bg-deep-plum`, `border-lavender-mist`, `rounded-cards`, `shadow-xl`).

**Two adaptations (important):**
1. **Font swap.** Slack's Avant-Garde / Salesforce-Sans do not render Arabic. Use **Noto Kufi Arabic** for all UI text and **Space Grotesk** (tabular) for money/number columns — but keep Slack's **size / weight / line-height / tracking** scale. This preserves the Slack *feel* while being legible in Arabic.
2. **RTL.** `<html dir="rtl" lang="ar">`; inputs default RTL; use logical properties (`ps-`/`pe-`, `ms-`/`me-`) so Slack's LTR examples flip correctly.

Full mapping goes in `docs/DESIGN_SYSTEM.md` in Phase 0.

### 8.2 Shared UI kit (`src/components/ui.tsx`) — hand-rolled, no headless dep
`Select`/`MultiSelect` (never native `<select>`, portal-positioned), `Modal`/`ConfirmDialog` (portaled, backdrop-click does nothing so typed input isn't lost, async confirm shows a spinner), `Field` (floating label), `FieldError`/`FormNotice`/`requiredArabic` (the validation vocabulary), `Loader`, `Table` + `Pagination` (page-size `5/10/15` to match the observed convention), `Toast` (react-hot-toast wrapper, RTL). Icons via `lucide-react` re-exported through one color CSS var.

### 8.3 Data layer — TanStack Query
A thin `fetch` client (`src/lib/api.ts`): base URL = same-origin `/api` (or `VITE_API_URL`), attaches `Authorization: Bearer`, normalizes errors to an `ApiError` carrying the RFC-7807 `detail` (Arabic), triggers logout on a genuine 401. TanStack Query for caching/revalidation/optimistic updates (`staleTime` per resource; `invalidateQueries` after mutations). Spring `Page<T>` shape typed once. *Divergence from Center noted:* Center hand-rolled its cache because it also needed an offline engine + a framework-agnostic core; we need neither, so a mature library is the lower-risk choice.

### 8.4 Auth & routing
JWT in memory + `localStorage`, restored synchronously at module load (closes the first-request race). `AuthProvider` calls `/auth/me`; only a real 401/403 clears the session. `Protected` guard + per-route permission gate; two route subtrees (admin vs student/public). Re-fetch `/auth/me` on tab focus so a permission change propagates.

### 8.5 Structure & resilience
Route-level `React.lazy` + one `<Suspense>` (avoids a monolith bundle); an `ErrorBoundary` that detects stale-chunk failures after a redeploy and self-heals with a guarded reload; `versionStamp` Vite plugin writes `version.json` for a "new version available" toast; page-state map restores filters/scroll on back-navigation.

### 8.6 Screen inventory (every observed route → a component)
**Public/student:** home (grade picker), `/:grade/courses`, `/:grade/offers`, `/:grade/courses/:id` (lectures), `/:grade/courses/:id/lectures/:id` (content: video + exams + materials, locked/preview if not enrolled), `/redeem` + `/redeem/:lectureId`, `/user/profile` (info + password tabs), `/user/lectures`, `/user/quizzesResults`, `/user/stats`, exam-taking screen, 404.
**Admin:** `/admin/dashboard`, `/admin/members` (+ member detail modal, `/admin/members/:id/lectures`), `/admin/courses` (+ add/edit), `/admin/courses/:id/lectures` (+ add/edit), `/admin/courses/:id/lectures/:id` (content builder: add video/exam item, add material, reorder), `/admin/courses/:id/lectures/:id/items/:id` (exam questions), `.../questions/view`, `.../lectureStudents`, `.../vouchers`, `/admin/offers` (+ `/create`, bundle editor), `/admin/offers/:id/vouchers`, `/admin/vouchers` (global generation), `/admin/roles` (+ `/create`), `/admin/permissions` (assign to account wizard).

---

## 9. Video limited-views mechanism (core feature)

**Flow (server-enforced, provider-abstracted):**
1. Student opens a lecture they're enrolled in → sees the video item.
2. Client `POST /api/lectures/{l}/items/{i}/video/play-grant`.
3. Server: verify enrollment; `count(video_view where user,video)`; if `max_views` not null and `count >= max_views` → **403** `لقد استنفدت عدد مرات المشاهدة المتاحة`. Else insert a `video_view` row **in one tx** (opening counts, matching the observed copy "فتح الفيديوهات ومشاهدتها عدد مرات محدود"), return `{ provider:"youtube", videoId, viewsUsed, maxViews }`. A short idempotency window (e.g. 90s) prevents a reload from double-counting.
4. Client loads the **YouTube IFrame** with that `videoId` (unlisted). On near-complete (IFrame API `onStateChange`) → `POST …/complete` → `video_completion`.

**`VideoProvider` interface** (`youtube` now): `resolvePlayback(video) → { embedRef, ... }`. Bunny/Vimeo with real signed URLs implement the same interface later with **no call-site change**.

**Honest limitation (documented):** an unlisted YouTube link is shareable — this gates *access to the embed* and *counts authenticated opens*, it is not hard DRM. The clean upgrade path is Bunny Stream signed URLs; the abstraction makes it a drop-in.

**بالبلدي:** كل مرة الطالب يفتح الفيديو، السيرفر بيتشيّك على العدد وبيسجّل مشاهدة. لو خلص العدد بيرفض. يوتيوب unlisted مش حماية قوية (اللينك ينفع يتشير) بس إحنا بنعدّ الفتحات ونتحكم في الوصول — ولو حبيت بعدين نطلع على Bunny بالـ signed URLs من غير ما نغيّر الكود.

---

## 10. Voucher / redeem mechanism

- **Generation:** admin submits `amount` (+ scope: global-by-grade, per-lecture, or per-offer). Server creates a `voucher_batch` + N `voucher` rows with cryptographically-random unique `code`s (retry on the unique constraint). Target is polymorphic: `target_type` ∈ {lecture, offer}.
- **Redeem (`POST /api/redeem {code}`):** in one tx, `SELECT … FOR UPDATE` the voucher by code; reject if not `unused` (`الكود غير صالح أو مستخدم من قبل`); mark `used` + set `redeemed_by/redeemed_at`; create enrollment(s): a lecture voucher → one `enrollment`; an offer voucher → one enrollment per `offer_lecture`. **Idempotent & double-spend-safe** via the `unused`→`used` transition under the row lock + `UNIQUE(user_id,lecture_id)` on enrollment (re-enroll is a no-op).
- Redeem entry points: `/redeem` (generic) and `/redeem/:lectureId` (pre-scoped). Same code field accepts lecture **or** offer codes (observed).

---

## 11. Exam engine

- **Builder (admin):** questions + choices (MCQ, `is_correct` per choice), ordering, exam config (`duration_minutes`, `pass_percentage`, `max_attempts`).
- **Attempt (student):** `POST …/exam/attempts` → checks `count(attempts) < max_attempts` (null = unlimited) else 403; creates `quiz_attempt(in_progress, attempt_no)`; server tracks `started_at` + duration; answers saved to `quiz_answer`. **Submit** → server scores (`correct/total*100`), sets `passed = score_pct >= pass_percentage`, `status=submitted`. A timed-out attempt → `expired`. Scoring is **server-side only** (never trust the client).
- **Results/stats:** `/user/quizzesResults` (per-attempt), `/user/stats` (completed videos, completed exams, average score) — computed on read.

---

## 12. Realtime / consistency

Default: **request/response over REST**; the client revalidates via TanStack Query on focus/interval where "live-ish" helps (e.g. admin dashboard counts with a modest `refetchInterval`). **No LISTEN/NOTIFY** — Center proved it fails behind the Supabase pooler (`Unknown Response Type S`). If a genuine push need appears later, the pattern is: poll an indexed monotonic `bigserial` cursor every ~2s (an ordinary statement the pooler serves), not a notify channel. We do **not** build the sync/change-feed subsystem now.

---

## 13. Performance & scale plan

- **Reads dominate** (browse, watch, results). Video bandwidth is **offloaded to YouTube** — a major cost/scale win.
- Indexes per §5.2; `work_mem` raised to 8–16 MB on Supabase config if any sort/DISTINCT spills (Center saw 217 GB temp from a 2 MB `work_mem`); per-table `fillfactor`/autovacuum on `video_view`, `quiz_attempt`, `voucher` (hot/churny).
- Gzip JSON; pagination capped; compute-on-read aggregates kept cheap with covered indexes.
- **Vertical scaling** is the lever (bigger Supabase compute) — CPU is the first ceiling, not storage; API + DB in the same region.
- **k6 SLOs** (Center's): `smoke.js` (gate: all checks pass), `load.js` read-mix (`p95 < 800ms`, `http_req_failed < 1%`, per-endpoint trends), `write.js` contention on redeem/exam-submit (`rejected < 1`). **Never load-test production** — point at a throwaway Supabase project seeded with fake students.

---

## 14. Testing strategy

- **Unit:** voucher redemption (double-spend, offer fan-out), exam scoring + attempt limits, video view accounting + max_views, permission resolution.
- **Migration tests:** each `V*` applies and does what it claims (Center pattern).
- **Security tests:** every admin route rejects a student token; public routes open; RLS deny-all holds for anon.
- **Load:** k6 as §13. **Frontend:** `tsc --noEmit` is the gate; Vitest for pure logic (formatters, exam client state).

---

## 15. Deployment & infra

- **Supabase:** your own project/credentials (you connect the connector's account or paste creds into `.env`; I never enter them). Session Pooler host, `DB_USER=postgres.<project-ref>`, raw password.
- **App host:** a non-sleeping box in Supabase's region — Hetzner CAX11 (~€4/mo, best value), Fly.io (~$5/mo), or Oracle A1 (free, never sleeps). Docker + **Caddy** (TLS + serves web `dist/` + proxies `/api`, one origin → no CORS).
- **Env:** `DB_*`, `JWT_SECRET` (32+), `SPRING_PROFILES_ACTIVE=prod`, `YOUTUBE_API_KEY` (if metadata used), `API_DOMAIN`. `.env` gitignored, chmod 600.
- **Backups:** Supabase automated backups; Flyway makes schema reproducible from the repo.
- **CI (later):** build + `tsc` + tests on push; deploy step.

---

## 16. Observability & content rules

- **Observability:** actuator `health/ready/metrics` (http latency, Hikari pool, JVM, CPU); structured logs; 500s carry a reference id.
- **i18n / text (from Center `TEXT_RULES.md`):** Arabic-only UI; **no em/en dash anywhere** (use `،` `.` `:` `-`); no Latin loanwords for brands; **Latin digits** (`toLocaleString("en-US")`), dates `ar-EG-u-nu-latn` (Arabic month names, Latin numerals); money `٥٠٫٠٠ ج.م.` formatting. A ripgrep check in CI enforces the dash rule.

---

## 17. What we deliberately DROP from Center (scope guard)

Multi-tenancy (`@TenantId`), the offline-sync engine (IndexedDB + `sync_change_log` + push/pull + idempotency ledger), WhatsApp/Meta/Evolution, Google Contacts, OMR sheet scanning, generic sheets/EAV, finance invoicing. Each removed because it doesn't serve a single-teacher, code-based, online-video product. This keeps `online` lean and fast to build **without losing** the engineering quality (the patterns in §2–§16 are exactly Center's).

---

## 18. Build roadmap — الطريق بالمراحل

Each phase is independently reviewable and ends with a **review gate** (you check it before we continue). Each lists deliverables + a checklist.

### Phase 0 — Foundation & skeleton
Scaffold `online-server` (Spring Boot, `pom.xml`, `application.yml` with the pooler config, prod profile) + `online-web` (Vite, workspaces, design-tokens package with the **Slack palette** wired, Noto Kufi RTL, `ui.tsx` starter). Supabase project connected; `.env`; Flyway `V1__init.sql` (all tables §5) applied on startup; `/api/health` + `/health/ready`; login page shell + JWT round-trip; one seeded `SUPER_ADMIN`. `docs/DESIGN_SYSTEM.md` + `docs/TEXT_RULES.md`.
- **Gate:** app boots, migration applies, login works, design tokens render, health green.

### Phase 1 — Identity, members & RBAC
`app_user` CRUD (admin members list with search/pagination + detail modal), roles/permissions + assignment wizard (`/admin/roles`, `/admin/permissions`), student profile (`/user/profile` info + password), auth guards + `@PreAuthorize` wired, login rate-limit.
- **Gate:** create a role, assign it, a student token is blocked from admin routes, profile edits save.

### Phase 2 — Catalog
Grades (seed), Courses (CRUD + type/status/grade), Lectures (CRUD + price/status), Lecture-items (video/exam add + reorder), Materials (upload to Supabase Storage). Admin content-builder screens + student browse (grade → courses → lectures) with locked/preview state.
- **Gate:** build a course→lecture→items tree from the UI; student sees it locked.

### Phase 3 — Video & limited views
`VideoProvider` (YouTube), play-grant + view accounting + completion, student lecture-content player, `max_views` config on the video edit form, honest 403 when exhausted.
- **Gate:** watch a video, see the count go down, get blocked at the limit; `/user/stats` shows completed videos.

### Phase 4 — Exams
Question/choice builder (`.../items/:id`, `.../questions/view`), exam config, student exam-taking (timer, attempt limits), server scoring vs pass %, `/user/quizzesResults` + stats.
- **Gate:** build an exam, take it, exhaust attempts, results + average reflect correctly.

### Phase 5 — Offers, vouchers & redeem
Offer CRUD + bundle editor (`offer_lecture`), voucher generation (3 scopes), `/redeem` + `/redeem/:lectureId`, enrollment creation (lecture + offer fan-out), lecture-students view, member's-lectures view.
- **Gate:** generate codes, redeem a lecture code and an offer code, verify enrollments + double-spend rejection.

### Phase 6 — Dashboards & reporting
Admin dashboard totals (students, lectures, lectures sold) + charts; student stats polish; any admin reports.
- **Gate:** dashboard numbers match seeded data.

### Phase 7 — Hardening, performance & deploy
Security lockdown (Data API off, RLS deny-all migrations, least-priv DB role), full index/tuning pass, k6 smoke/read/write on a throwaway project, Caddy + host in Supabase's region, prod profile, keep-awake, backups, final Arabic-text ripgrep check.
- **Gate:** SLOs met (p95<800ms, 0 rejected writes), security checklist green, live deploy healthy.

---

## 19. Open questions to confirm before Phase 0

1. **Grade model** — confirm `level(prep/secondary) + year(1–3)`. The homepage shows 4 options incl. 3rd-Prep; the offer form has two selects (level + year). OK to model as a compound `grade`? *(Also: a demo course was mislabeled prep vs secondary — treat seed labels with care.)*
2. **Offer bundle granularity** — does an offer bundle whole **lectures**, whole **courses**, or specific **items**? Observed offers were empty; I've modeled offer↔lecture. Confirm.
3. **Voucher lifecycle** — any **expiry** on codes? Any reusable/multi-use codes, or strictly one-time? (Modeled one-time `unused→used`.)
4. **Video `max_views`** — default value (e.g. 3)? Per-video admin-set (modeled) — confirm the exact rule and whether re-watch within a session should count once.
5. **`ASSISTANT` role** — needed now (staff who help the teacher), or just `SUPER_ADMIN`/`ADMIN`/`STUDENT`? (Observed roles: Super Admin, Admin, User Manager.)
6. **Center-type courses** — the `سنتر` (in-person) course type: keep as a simple flag, or does it need attendance? (Observed one center course with 0 lectures.)
7. **The `/:a/:grade/courses` "محاضرات الشهر" segment** — is the first segment a real **month/term** filter or decorative nav? (All samples were empty.) Default: treat as optional/cosmetic unless you confirm months matter.
8. **Materials storage** — Supabase Storage (recommended) vs. elsewhere?

---

## 20. Immediate next step

On your **go**, and after you answer §19, I start **Phase 0** and stop at its gate for your review. I will not proceed past a gate without you.
