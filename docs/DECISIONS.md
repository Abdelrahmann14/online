# Open Questions — working defaults (plan §19)

Phase 0 was built on these **defaults** so scaffolding could proceed. None are
locked; each is a cheap change if you decide otherwise. Confirm or override.

| # | Question | Default taken | Where it lives | Cost to change |
|---|---|---|---|---|
| 1 | Grade model | Compound `level(prep/secondary) + year(1..3)`; seeded all 6, all `active`. Admin deactivates any that shouldn't show. | `V1` `grade`, `V2` seed | Low — toggle `active` or edit seed |
| 2 | Offer bundle granularity | Offer bundles whole **lectures** (`offer_lecture` M2M) | `V1` `offer_lecture` | Medium — new join table if course/item-level |
| 3 | Voucher lifecycle | One-time, `unused → used`; **no expiry** | `V1` `voucher` | Medium — add `expires_at` column + check |
| 4 | Video `max_views` | Per-video, admin-set; `NULL` = unlimited. No default number seeded. Re-open within a short window counts once (idempotency, Phase 3). | `V1` `video.max_views` | Low |
| 5 | `ASSISTANT` role | Included now; seeded with read-heavy + voucher/enrollment grants | `V2` seed | Low |
| 6 | `center`-type courses | Simple `type` flag on `course` (`online`/`center`); no attendance | `V1` `course.type` | Low |
| 7 | Month/term nav segment | Treated as cosmetic; **not** modeled as a filter | n/a | Low |
| 8 | Materials storage | Supabase Storage; `material.storage_key` holds the object key | `V1` `material` | Low |

## Other Phase 0 decisions

- **Build location:** built under the current working folder
  (`Desktop\online\online-server`, `…\online-web`), not `C:\dev\online` from the
  plan's example tree. Say if you want it moved.
- **Super admin seed:** no password is committed. `SeedRunner` creates/ensures the
  SUPER_ADMIN from `SEED_ADMIN_*` env at startup (idempotent, never overwrites an
  existing password).
- **RLS / DB hardening (plan §6.4):** schema is in `V1`; the REVOKE + RLS deny-all
  + least-privilege role migration is deferred to **Phase 7** per the roadmap.
- **Toolchain:** JDK 21 (JetBrains Runtime), Node 20, Maven via `./mvnw` wrapper.
