# Architecture & Business Decision Register

This register records technical architecture choices and tracks unresolved business rules from `MASTER_BUSINESS_REQUIREMENTS.md` Section 25 without silently inventing locked rules.

## 1. Technical Architecture Decisions

### D-001: Application Stack
- **Decision:** Next.js (App Router) + TypeScript + Tailwind CSS + reusable UI components (shadcn-style accessible primitives) + Supabase PostgreSQL + Supabase Auth + Supabase RLS.
- **Reason:** Matches `MASTER_BUSINESS_REQUIREMENTS.md` Section 18.2 directly, satisfies Supabase requirement, enforces server-side authorization + database RLS, and deploys seamlessly to free Next.js hosting (Vercel Free) or Node hosting.
- **Rejected Alternative:** Cloudflare Workers + D1 (rejected because Supabase PostgreSQL + RLS is explicitly required).

### D-002: Database Dual-Target Verification Strategy
- **Decision:** Canonical relational schema, RLS policies, and functions reside in `supabase/migrations/*.sql`. Production runtime uses `@supabase/ssr` & `@supabase/supabase-js` against Supabase PostgreSQL. For deterministic local integration/E2E verification without Docker or live Supabase credentials, a strict repository adapter backed by `@electric-sql/pglite` (in-process PostgreSQL) can run the exact PostgreSQL schema in `test`/local preview mode only when Supabase env vars are absent and explicitly enabled for testing. Production mode strictly requires `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

### D-003: Supabase Free Plan Inactivity Policy
- **Finding (Verified against official Supabase behavior):** Supabase Free tier pauses projects after 7 days of low/no user database activity. Internal `pg_cron` cannot wake or keep a paused project alive if the database stops running.
- **Decision:** Implement an authenticated/lightweight `/api/health` endpoint executing a trivial read query against Supabase plus a scheduled GitHub Actions cron workflow (`.github/workflows/supabase-keepalive.yml`, running twice weekly) using repository secrets. Document clearly that Free Plan continuous uptime is not SLA-guaranteed by Supabase and that upgrading to Supabase Pro removes auto-pausing.

## 2. Unresolved Business Rules (MBR Section 25 — Configurable, Never Hardcoded)

All 6 unresolved rules below are implemented as explicit configurable Organization Settings with transparent documentation and UI labels indicating they are configurable assumptions rather than locked rules:

1. **Dynamic Night Staffing (`S`) Selection Algorithm (`night_staffing_strategy`):** Configurable candidate staffing bounds (e.g., evaluate candidate `S` values around baseline such as 3, 4, or admin-configured min/max) and select the `S` minimizing variance / fractional remainder `(D * S) mod E` while honoring eligibility. Never hardcode fixed `3`.
2. **Night Duty Block Length (`night_block_length`):** Configurable integer (default `1` consecutive night, configurable up to admin limit) with validation.
3. **General Duty Balance Formula (`general_duty_strategy`):** Configurable fairness strategy balancing total duties and Morning/Evening shift parity using historical counts.
4. **Monthly Excess D/o Adjustment (`excess_do_policy`):** Configurable (`carry_forward`, `reset_monthly`, or `manual_admin_review` default).
5. **Personal Reserved D/o Accounting (`reserved_do_policy`):** Strictly isolated ledger; admin records manual credits/debits with reason & audit trail. No automatic earn/consume formula invented.
6. **Double Duty Permission & Compensation (`double_duty_policy`):** Default `require_admin_confirmation` with mandatory conflict warning; never allowed to violate `N/o -> D/o` or mandatory rest rules.
