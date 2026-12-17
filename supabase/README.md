# VanVaani — Supabase Backend Setup Guide

## 1. Create a Supabase Project
1. Sign in to [Supabase](https://supabase.com/) and create a new PostgreSQL project (choose **Mumbai / South Asia (`ap-south-1`)** for lowest latency around Rajasthan).
2. Copy your project credentials from **Project Settings -> API**:
   - `Project URL` -> `VITE_SUPABASE_URL`
   - `anon public` key -> `VITE_SUPABASE_ANON_KEY`
   - `service_role` secret key -> `SUPABASE_SERVICE_ROLE_KEY` (keep strictly server-side; never prefix with `VITE_`).

## 2. Run SQL Schema, RLS, Storage, and Security Migrations
Open the **Supabase SQL Editor** and run the migration files in exact order:
1. `supabase/migrations/001_initial_schema.sql` — creates `profiles`, `incidents`, `evidence`, `incident_updates`, `incident_assignments`, triggers, and `incident_number` sequence.
2. `supabase/migrations/002_rls_policies.sql` — enables Row Level Security on all 5 tables and adds role-based access rules.
3. `supabase/migrations/003_storage_setup.sql` — provisions the private `incident-evidence` storage bucket (`5 MB` max, `JPEG/PNG/WEBP` only) and object-level policies.
4. `supabase/migrations/004_security_rls_and_storage_fixes.sql` — removes recursive profile UPDATE policy risk, restricts `is_ranger()` execution, validates ranger assignment targets, and prevents deletion of verified evidence.
5. `supabase/migrations/005_transactional_rpcs.sql` — adds atomic transactional RPCs for incident creation, status updates, ranger assignment, and evidence verification.
6. `supabase/migrations/006_alerts_ai_and_status_enhancements.sql` — adds `community_alerts`, GPS provenance (`gps_source`), AI metadata/transcript storage, `Rejected` status with reasons, extended RPCs, and Realtime publication.

## 3. Configure Authentication
1. In **Authentication -> Providers -> Email**, ensure **Email** provider is enabled.
2. For rapid hackathon testing, you may optionally disable **Confirm email** under **Authentication -> Providers -> Email** (or configure SMTP for verification emails).
3. All browser sign-ups automatically receive `role = 'citizen'` via the `handle_new_user()` trigger. Self-promotion to `ranger` is blocked at both RLS and database-trigger levels.

## 4. Safe Ranger Account Provisioning
Never expose a public role-upgrade button in the client app. Provision ranger accounts via **either**:

### Option A: Server-Side Provisioning Endpoint (`server.ts`)
Set `SUPABASE_SERVICE_ROLE_KEY` and `RANGER_PROVISION_SECRET` in server environment secrets, then send an authenticated admin request:
```bash
curl -X POST http://localhost:3000/api/admin/provision-ranger \
  -H "Content-Type: application/json" \
  -H "x-ranger-provision-secret: YOUR_RANGER_PROVISION_SECRET" \
  -d '{
    "email": "rfo.gogunda@vanvaani.demo",
    "password": "StrongTempPassword123!",
    "full_name": "RFO Devendra Singh Rathore",
    "phone": "+91 294 240 0001"
  }'
```

### Option B: Direct Promotion in Supabase SQL Editor
After a user signs up normally, promote them safely from the Supabase Dashboard SQL Editor:
```sql
UPDATE public.profiles
SET role = 'ranger'
WHERE id = (
  SELECT id FROM auth.users WHERE email = 'rfo.gogunda@vanvaani.demo'
);
```

## 5. Private Evidence Storage Verification
- Bucket name: `incident-evidence`
- Visibility: **Private** (`public = false`)
- Upload path format: `<auth_uid>/<incident_uuid>/<timestamp>_<sanitized_filename>`
- Access pattern: Frontend requests a 1-hour signed URL (`createSignedUrl`) for authorized citizens (their own incidents) and rangers (all department incidents).
