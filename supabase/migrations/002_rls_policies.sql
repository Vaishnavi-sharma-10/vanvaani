-- VanVaani Phase 1: Row Level Security (RLS) Policies
-- Requires 001_initial_schema.sql to be executed first.

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_assignments ENABLE ROW LEVEL SECURITY;

-- Security-definer helper to check ranger role without recursive RLS queries
CREATE OR REPLACE FUNCTION public.is_ranger()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'ranger'
  );
$$;

-- =========================
-- 1. PROFILES POLICIES
-- =========================
DROP POLICY IF EXISTS "Users can view own profile or rangers view all" ON public.profiles;
CREATE POLICY "Users can view own profile or rangers view all"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_ranger());

DROP POLICY IF EXISTS "Users can insert own citizen profile" ON public.profiles;
CREATE POLICY "Users can insert own citizen profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid() AND role = 'citizen');

DROP POLICY IF EXISTS "Users can update own non-role profile fields" ON public.profiles;
CREATE POLICY "Users can update own non-role profile fields"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()));

-- =========================
-- 2. INCIDENTS POLICIES
-- =========================
DROP POLICY IF EXISTS "Citizens view own incidents and rangers view all" ON public.incidents;
CREATE POLICY "Citizens view own incidents and rangers view all"
  ON public.incidents FOR SELECT
  TO authenticated
  USING (reported_by = auth.uid() OR public.is_ranger());

DROP POLICY IF EXISTS "Authenticated users create own incidents" ON public.incidents;
CREATE POLICY "Authenticated users create own incidents"
  ON public.incidents FOR INSERT
  TO authenticated
  WITH CHECK (
    reported_by = auth.uid()
    AND status = 'Pending Verification'
    AND severity_confirmed IS NULL
  );

DROP POLICY IF EXISTS "Only rangers update incident status and confirmed fields" ON public.incidents;
CREATE POLICY "Only rangers update incident status and confirmed fields"
  ON public.incidents FOR UPDATE
  TO authenticated
  USING (public.is_ranger())
  WITH CHECK (public.is_ranger());

-- =========================
-- 3. EVIDENCE POLICIES
-- =========================
DROP POLICY IF EXISTS "Citizens view evidence on own incidents and rangers view all" ON public.evidence;
CREATE POLICY "Citizens view evidence on own incidents and rangers view all"
  ON public.evidence FOR SELECT
  TO authenticated
  USING (
    public.is_ranger()
    OR EXISTS (
      SELECT 1 FROM public.incidents i
      WHERE i.id = evidence.incident_id
        AND i.reported_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users upload evidence for own incidents or rangers upload" ON public.evidence;
CREATE POLICY "Users upload evidence for own incidents or rangers upload"
  ON public.evidence FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND verification_status = 'Pending Verification'
    AND (
      public.is_ranger()
      OR EXISTS (
        SELECT 1 FROM public.incidents i
        WHERE i.id = evidence.incident_id
          AND i.reported_by = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Only rangers verify or annotate evidence" ON public.evidence;
CREATE POLICY "Only rangers verify or annotate evidence"
  ON public.evidence FOR UPDATE
  TO authenticated
  USING (public.is_ranger())
  WITH CHECK (public.is_ranger());

-- =========================
-- 4. INCIDENT UPDATES POLICIES
-- =========================
DROP POLICY IF EXISTS "Citizens view updates for own incidents and rangers view all" ON public.incident_updates;
CREATE POLICY "Citizens view updates for own incidents and rangers view all"
  ON public.incident_updates FOR SELECT
  TO authenticated
  USING (
    public.is_ranger()
    OR EXISTS (
      SELECT 1 FROM public.incidents i
      WHERE i.id = incident_updates.incident_id
        AND i.reported_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Rangers insert status updates or citizens log initial creation" ON public.incident_updates;
CREATE POLICY "Rangers insert status updates or citizens log initial creation"
  ON public.incident_updates FOR INSERT
  TO authenticated
  WITH CHECK (
    updated_by = auth.uid()
    AND (
      public.is_ranger()
      OR (
        previous_status IS NULL
        AND new_status = 'Pending Verification'
        AND EXISTS (
          SELECT 1 FROM public.incidents i
          WHERE i.id = incident_updates.incident_id
            AND i.reported_by = auth.uid()
        )
      )
    )
  );

-- =========================
-- 5. INCIDENT ASSIGNMENTS POLICIES
-- =========================
DROP POLICY IF EXISTS "Rangers view all assignments and citizens view own incident assignments" ON public.incident_assignments;
CREATE POLICY "Rangers view all assignments and citizens view own incident assignments"
  ON public.incident_assignments FOR SELECT
  TO authenticated
  USING (
    public.is_ranger()
    OR EXISTS (
      SELECT 1 FROM public.incidents i
      WHERE i.id = incident_assignments.incident_id
        AND i.reported_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Only rangers assign incidents" ON public.incident_assignments;
CREATE POLICY "Only rangers assign incidents"
  ON public.incident_assignments FOR INSERT
  TO authenticated
  WITH CHECK (public.is_ranger() AND assigned_by = auth.uid());

DROP POLICY IF EXISTS "Only rangers delete assignments" ON public.incident_assignments;
CREATE POLICY "Only rangers delete assignments"
  ON public.incident_assignments FOR DELETE
  TO authenticated
  USING (public.is_ranger());
