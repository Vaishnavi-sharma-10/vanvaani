-- VanVaani Phase 1 Security & RLS Correction Migration
-- Run AFTER 001_initial_schema.sql, 002_rls_policies.sql, and 003_storage_setup.sql.
-- Safe and idempotent to re-run.

-- =========================================================================
-- 1. Harden helper functions with explicit search_path and least privilege
-- =========================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Block role mutations from any authenticated user JWT session (including RPCs),
  -- while permitting trusted server-side admin updates where auth.uid() is NULL.
  IF (auth.uid() IS NOT NULL OR current_setting('request.jwt.claim.role', true) = 'authenticated')
     AND NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Role changes must be performed by a privileged server administrator.';
  END IF;
  RETURN NEW;
END;
$$;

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

REVOKE ALL ON FUNCTION public.is_ranger() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_ranger() TO authenticated;

-- =========================================================================
-- 2. Fix recursive UPDATE RLS policy on public.profiles
-- =========================================================================
-- Previously, WITH CHECK queried public.profiles from its own policy, creating
-- recursive RLS evaluation risk. Replace with non-recursive ownership check +
-- column-level UPDATE privileges + BEFORE UPDATE trigger enforcement.
DROP POLICY IF EXISTS "Users can update own non-role profile fields" ON public.profiles;

REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone, preferred_language) ON public.profiles TO authenticated;

CREATE POLICY "Users can update own non-role profile fields"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- =========================================================================
-- 3. Tighten incident_assignments INSERT policy (target must be a ranger)
-- =========================================================================
DROP POLICY IF EXISTS "Only rangers assign incidents" ON public.incident_assignments;
CREATE POLICY "Only rangers assign incidents"
  ON public.incident_assignments FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ranger()
    AND assigned_by = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = assigned_to
        AND p.role = 'ranger'
    )
  );

-- =========================================================================
-- 4. Restrict deletion of verified evidence in private storage bucket
-- =========================================================================
DROP POLICY IF EXISTS "Uploaders or rangers can delete unverified evidence objects" ON storage.objects;
DROP POLICY IF EXISTS "Uploaders can delete own pending or orphaned evidence objects" ON storage.objects;
DROP POLICY IF EXISTS "Rangers can delete non-verified evidence objects" ON storage.objects;

-- Citizens may only remove their own uploads if still Pending Verification (or
-- orphaned before an evidence row was committed). Verified and Rejected records
-- are locked against citizen deletion.
CREATE POLICY "Uploaders can delete own pending or orphaned evidence objects"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'incident-evidence'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT EXISTS (
      SELECT 1
      FROM public.evidence e
      WHERE e.file_path = name
        AND e.verification_status IN ('Verified', 'Rejected')
    )
  );

-- Authorized Rangers may manage/delete unverified or rejected evidence files,
-- while Verified evidence objects remain protected from accidental deletion.
CREATE POLICY "Rangers can delete non-verified evidence objects"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'incident-evidence'
    AND public.is_ranger()
    AND NOT EXISTS (
      SELECT 1
      FROM public.evidence e
      WHERE e.file_path = name
        AND e.verification_status = 'Verified'
    )
  );
