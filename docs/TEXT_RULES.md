# Text Rules — `online`

Arabic-only UI. These rules keep copy consistent and are enforced in CI.

## Hard rules

1. **No em dash or en dash anywhere** (`—` `–`). Use `،` `.` `:` or a hyphen `-`.
   A ripgrep check in CI fails the build on any `—`/`–` in `src/`.
2. **Latin digits everywhere** in numbers, money and dates. Format via
   `src/lib/format.ts`:
   - `formatNumber(n)` → `toLocaleString("en-US")` (e.g. `12,345`).
   - `formatMoney(n)` → `... ج.م.` with Latin numerals.
   - `formatDate` / `formatDateTime` → `ar-EG-u-nu-latn` (Arabic month names,
     Latin numerals).
3. **No Latin loanwords for brand/product terms** in visible copy.
4. **Money** shown with the `ج.م.` suffix; number columns use the numeric font.

## Validation vocabulary (Arabic)

- Required field: `هذا الحقل مطلوب`
- Invalid email: `بريد إلكتروني غير صالح`
- Login failed: `بيانات الدخول غير صحيحة`
- Too many attempts: `محاولات كثيرة. حاول بعد قليل`
- Session expired: `انتهت الجلسة. سجّل الدخول من جديد`
- Optimistic-lock conflict: `تم تعديل هذا العنصر من مكان آخر. حدّث الصفحة وحاول من جديد`

Backend error `detail` (RFC-7807) is always Arabic (see `GlobalExceptionHandler`).

## CI check (add in Phase 7)

```bash
# Fails if any en/em dash appears in the web source.
rg -n "[—–]" online-web/src && exit 1 || true
```
