-- VanVaani Phase 1: Initial PostgreSQL Schema
-- Run in Supabase SQL Editor or via `supabase db push`

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles (linked 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT 'Community Member',
  phone text,
  role text NOT NULL DEFAULT 'citizen' CHECK (role IN ('citizen', 'ranger')),
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'hi', 'mwr')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Wildlife Incidents
CREATE SEQUENCE IF NOT EXISTS public.incident_number_seq START 1001;

CREATE TABLE IF NOT EXISTS public.incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_number text UNIQUE NOT NULL DEFAULT (
    'VV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.incident_number_seq')::text, 4, '0')
  ),
  reported_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  incident_type text NOT NULL CHECK (
    incident_type IN (
      'Leopard Sighting',
      'Livestock Attack',
      'Human Injury',
      'Pugmark / Tracks',
      'Animal Trapped / Injured'
    )
  ),
  species_suspected text,
  description text NOT NULL,
  severity_suggested text NOT NULL DEFAULT 'High' CHECK (severity_suggested IN ('Urgent', 'High', 'Standard')),
  severity_confirmed text CHECK (severity_confirmed IN ('Urgent', 'High', 'Standard')),
  status text NOT NULL DEFAULT 'Pending Verification' CHECK (
    status IN (
      'Pending Verification',
      'Patrol Dispatched',
      'On-Site Assessment',
      'Resolved'
    )
  ),
  village text NOT NULL,
  district text NOT NULL DEFAULT 'Udaipur',
  location_detail text,
  latitude double precision,
  longitude double precision,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Evidence Uploads (linked to private Storage bucket)
CREATE TABLE IF NOT EXISTS public.evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_type text NOT NULL,
  ai_observation text,
  verification_status text NOT NULL DEFAULT 'Pending Verification' CHECK (
    verification_status IN ('Pending Verification', 'Verified', 'Rejected')
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Incident Status Updates & Investigation Notes
CREATE TABLE IF NOT EXISTS public.incident_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  updated_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_status text,
  new_status text NOT NULL,
  notes text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Ranger Assignments
CREATE TABLE IF NOT EXISTS public.incident_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  assigned_to uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now()
);

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_incidents_reported_by ON public.incidents(reported_by);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON public.incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_village ON public.incidents(village);
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON public.incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_evidence_incident_id ON public.evidence(incident_id);
CREATE INDEX IF NOT EXISTS idx_updates_incident_id ON public.incident_updates(incident_id);
CREATE INDEX IF NOT EXISTS idx_assignments_incident_id ON public.incident_assignments(incident_id);

-- Auto-update incidents.updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_incidents_updated_at ON public.incidents;
CREATE TRIGGER trg_incidents_updated_at
  BEFORE UPDATE ON public.incidents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Auto-provision profile on user signup (ALWAYS defaults role to 'citizen')
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, role, preferred_language)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1), 'Community Member'),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'phone'), ''),
    'citizen',
    CASE
      WHEN (NEW.raw_user_meta_data ->> 'preferred_language') IN ('en', 'hi', 'mwr')
        THEN NEW.raw_user_meta_data ->> 'preferred_language'
      ELSE 'en'
    END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Prevent authenticated browser clients from escalating their own role
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Role changes must be performed by a privileged server administrator.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_self_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_self_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_role_self_escalation();
