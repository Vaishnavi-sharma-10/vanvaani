# VanVaani — Wildlife Emergency Response Network

**Connecting Communities. Protecting Lives.**

VanVaani is a bilingual (English & Hindi, with Mewari dialect placeholder pending community linguistic review) wildlife emergency reporting and Forest Ranger coordination platform built for rural communities around **Gogunda, Jhadol, Sayra, Bagrunda, Phalasiya, and Kotra (Udaipur, Rajasthan)**.

---

## Core Architecture

- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + React Router + Lucide Icons
- **Server:** Express (`server.ts`) serving Vite in development, static production build in `dist/`, health diagnostics, protected Ranger provisioning, and server-side **Google Gemini AI** endpoints (`@google/genai`)
- **Database, Auth & Storage:** Supabase (PostgreSQL, Row Level Security, transactional PL/pgSQL RPCs, Realtime subscriptions, Private Storage bucket `incident-evidence`)
- **Hackathon Demo Mode:** Built-in isolated client-side Demo Mode so Citizen & Ranger workflows can be demonstrated cleanly without overwriting real database records.

---

## Key Capabilities

1. **AI-Powered Voice & Multilingual Intake (`/report`)**
   - Supports live browser `SpeechRecognition` (`hi-IN` / `en-IN`), typed message fallback, and optional `speechSynthesis` spoken responses.
   - Server-side Gemini AI (`POST /api/ai/voice-intake`) conducts follow-up questioning and extracts structured fields (`incidentType`, `aiCategoryLabel`, `speciesSuspected`, `village`, `locationDetail`, `priorityLevel`, `riskIndicators`).
   - Real device GPS capture (`navigator.geolocation`) with explicit `GPS Unavailable` handling—never substitutes approximate village coordinates as device GPS.

2. **AI Multimodal Evidence Analysis & Compensation Draft (`/reports`)**
   - Uploads JPG/PNG/WEBP field photos up to 5 MB to Supabase Private Storage (`incident-evidence`).
   - Gemini Vision (`POST /api/ai/analyze-evidence`) produces a tentative visual description, evidence category, uncertainty explanation, and preliminary Ranger report clearly labeled as **AI Suggestion Only — Not Verified Fact**.
   - Generates printable/downloadable Ex-Gratia Compensation Application Draft worksheets.

3. **Ranger Command Centre & Corridor Map (`/ranger`, `/ranger/incidents/:id`)**
   - Live Supabase Realtime subscriptions (`incidents`, `incident_updates`, `community_alerts`) with manual refresh fallback.
   - Interactive Udaipur corridor map with real lat/lng projection, Verified GPS markers, user geolocation pin, and sensitive coordinate masking toggle.
   - Official status transitions (`Pending Verification`, `Patrol Dispatched`, `On-Site Assessment`, `Resolved`, `Rejected` with mandatory rejection reason), officer assignment, evidence verification, and Gemini Ranger Briefing generation (`POST /api/ai/ranger-briefing`).

4. **Community Safety Alert System (In-App)**
   - Bilingual English & Hindi safety advisories reviewed, edited, and explicitly approved/rejected by Forest Rangers.
   - Approved advisories publish immediately to the **Citizen Home Active Community Safety Advisories Feed** (`community_alerts` table in Live Mode, isolated state in Demo Mode). External SMS/WhatsApp/push broadcasts remain disabled.

5. **Analytics & Incident History (`/history`)**
   - Computes resolution rate, average response time, village-wise counts, category breakdown, species-wise counts, priority distribution, monthly trends, and CSV export directly from Live or Demo records.

---

## Environment Variables

Copy `.env.example` to `.env` and configure:

```env
GEMINI_API_KEY="your-google-gemini-api-key"
VITE_SUPABASE_URL="https://your-project-ref.supabase.co"
VITE_SUPABASE_ANON_KEY="your-supabase-anon-key"
SUPABASE_SERVICE_ROLE_KEY="your-supabase-service-role-key"
RANGER_PROVISION_SECRET="your-random-ranger-provisioning-secret"
```

- **Security:** `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `RANGER_PROVISION_SECRET` are read **only on the Express server** (`server.ts` / `server/geminiService.ts`) and are never exposed in browser bundles.

---

## Supabase SQL Migrations (Execute in Order)

Run the SQL files in `supabase/migrations/` inside your Supabase **SQL Editor** in exact order:

1. `001_initial_schema.sql` — Core tables (`profiles`, `incidents`, `evidence`, `incident_updates`, `incident_assignments`), `incident_number_seq`, `set_updated_at()`, `handle_new_user()` profile trigger, and `prevent_role_self_escalation()` trigger
2. `002_rls_policies.sql` — Enables RLS across all core tables, `public.is_ranger()`, and initial citizen/ranger access policies
3. `003_storage_setup.sql` — Private `incident-evidence` storage bucket (5 MB max, JPG/PNG/WEBP) and initial storage access policies
4. `004_security_rls_and_storage_fixes.sql` — Hardens helper `search_path` settings, fixes the recursive `profiles` UPDATE RLS policy via column-level grants, tightens ranger assignment checks, and restricts deletion of verified evidence objects
5. `005_transactional_rpcs.sql` — Transactional PL/pgSQL RPCs (`create_incident_with_timeline`, `ranger_update_incident`, `ranger_assign_incident`, `ranger_verify_evidence`) for atomic multi-table writes
6. `006_alerts_ai_and_status_enhancements.sql` — Extends `incidents` (`Rejected` status + `rejection_reason`, `gps_source`, `ai_classification`, `voice_transcript`, `ai_summary`), adds `community_alerts` table + RLS, transactional `create_incident_v2` / `ranger_update_incident_v2` / `ranger_publish_community_alert` RPCs, and `supabase_realtime` publication

---

## Provisioning a Forest Ranger Account

Citizen signups default to role `'citizen'` via database trigger, and no public role-upgrade button is exposed in the client. To provision a `'ranger'` account safely, call the protected server endpoint with the `x-ranger-provision-secret` header (requires `SUPABASE_SERVICE_ROLE_KEY` and `RANGER_PROVISION_SECRET` configured strictly on the server):

- **Required fields:** `email`, `password` (minimum 8 characters), `full_name`
- **Optional fields:** `phone`

```bash
curl -X POST http://localhost:3000/api/admin/provision-ranger \
  -H "Content-Type: application/json" \
  -H "x-ranger-provision-secret: YOUR_RANGER_PROVISION_SECRET" \
  -d '{
    "email": "ranger@example.com",
    "password": "StrongTempPassword123!",
    "full_name": "Range Officer Name",
    "phone": "+91 294 240 0001"
  }'
```

---

## Running Locally & Deploying

```bash
# Install dependencies
npm install

# Type-check and build production bundle
npx tsc --noEmit
npm run build

# Start development server (Express + Vite on port 3000)
npm run dev

# Start production server (serves dist/ + /api/* on port 3000)
npm start
```
