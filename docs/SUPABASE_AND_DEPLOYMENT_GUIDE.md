# Supabase Setup, Free-Plan Policy & Deployment Guide

## 1. Supabase Free Plan Inactivity Policy (Verified)
- **Official Policy:** Supabase automatically pauses projects on the **Free Plan** if there is low or no user database activity over **7 consecutive days**.
- **No Data Loss:** If paused, your data and configuration are preserved and can be restored manually inside the Supabase Dashboard within 1 year by clicking **Resume project**.
- **Why Internal `pg_cron` Alone Is Not Enough:** Once a Free Plan database pauses, internal Postgres jobs stop running until manually resumed.
- **Implemented Legitimate Workaround:**
  1. The app includes a lightweight read-only `/api/health` endpoint executing `SELECT` against `organization_settings`.
  2. `.github/workflows/supabase-keepalive.yml` runs twice per week (Monday & Thursday) and sends a single lightweight `GET` read to Supabase REST API (`organization_settings?select=id&limit=1`) using your repository secrets.
  3. **Honest Limitation:** Supabase states that Free Plan continuous availability is not SLA-guaranteed. If you need a 100% non-pausing database SLA later, upgrading to Supabase Pro is the official way.

## 2. Step-by-Step Supabase Project Setup (Free Tier)
1. Sign in at https://supabase.com and click **New Project** (choose Free plan).
2. Open **SQL Editor** in Supabase and run:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_security.sql`
   - `supabase/seed.sql` (optional synthetic demo data — replace with real staff only after verifying).
3. In **Authentication → Users**, click **Add user** to create your single Admin login (email + strong password).
4. Copy that user's **User UID** and run this SQL once in Supabase SQL Editor:
   ```sql
   INSERT INTO public.admin_profiles (user_id, email, display_name, role)
   VALUES ('<PASTE_USER_UID_HERE>', '<ADMIN_EMAIL>', 'Primary Admin', 'admin');
   ```
5. In **Project Settings → API**, copy:
   - **Project URL** -> `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   *(Never use or expose the `service_role` key in frontend code.)*

## 3. Free Hosting Deployment (Vercel Free)
1. Push your private GitHub repository `zulqer9/duty-roster-management` (already connected).
2. Sign in to https://vercel.com with GitHub and import `zulqer9/duty-roster-management`.
3. Add Environment Variables in Vercel:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Click **Deploy**.
5. Optional Keepalive: In your private GitHub repo → **Settings → Secrets and variables → Actions**, add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` so the twice-weekly keepalive workflow activates.

## 4. Backup & Recovery
- Admins can download a complete JSON backup from **Admin Portal → Settings, Audit & Backup → Download Full System Backup (.json)**.
- Store backups privately (never in a public folder or Git repository).
