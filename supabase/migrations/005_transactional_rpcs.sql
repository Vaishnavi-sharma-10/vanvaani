-- VanVaani Phase 1 Transactional PostgreSQL RPC Functions
-- Run AFTER 004_security_rls_and_storage_fixes.sql.
-- Ensures multi-table writes (incidents + incident_updates, assignments + timeline,
-- evidence verification + timeline) succeed or roll back atomically.

-- =========================================================================
-- 1. Transactional Incident Creation + Initial Timeline Entry
-- =========================================================================
CREATE OR REPLACE FUNCTION public.create_incident_with_timeline(
  p_incident_type text,
  p_description text,
  p_severity_suggested text,
  p_village text,
  p_location_detail text,
  p_species_suspected text DEFAULT NULL,
  p_district text DEFAULT 'Udaipur',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_incident_id uuid;
  v_incident_number text;
  v_clean_desc text;
  v_clean_location text;
  v_clean_district text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to report an incident.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_uid) THEN
    RAISE EXCEPTION 'Reporter profile not found for authenticated user.';
  END IF;

  v_clean_desc := nullif(trim(coalesce(p_description, '')), '');
  v_clean_location := nullif(trim(coalesce(p_location_detail, '')), '');
  v_clean_district := coalesce(nullif(trim(coalesce(p_district, '')), ''), 'Udaipur');

  IF v_clean_desc IS NULL THEN
    RAISE EXCEPTION 'Incident description is required.';
  END IF;

  IF v_clean_location IS NULL THEN
    RAISE EXCEPTION 'Location detail is required.';
  END IF;

  INSERT INTO public.incidents (
    reported_by,
    incident_type,
    species_suspected,
    description,
    severity_suggested,
    severity_confirmed,
    status,
    village,
    district,
    location_detail,
    latitude,
    longitude,
    occurred_at
  )
  VALUES (
    v_uid,
    p_incident_type,
    nullif(trim(coalesce(p_species_suspected, '')), ''),
    v_clean_desc,
    coalesce(nullif(trim(coalesce(p_severity_suggested, '')), ''), 'High'),
    NULL,
    'Pending Verification',
    trim(p_village),
    v_clean_district,
    v_clean_location,
    p_latitude,
    p_longitude,
    coalesce(p_occurred_at, now())
  )
  RETURNING id, incident_number
  INTO v_incident_id, v_incident_number;

  INSERT INTO public.incident_updates (
    incident_id,
    updated_by,
    previous_status,
    new_status,
    notes
  )
  VALUES (
    v_incident_id,
    v_uid,
    NULL,
    'Pending Verification',
    format('Incident reported from %s (%s).', trim(p_village), v_clean_location)
  );

  RETURN jsonb_build_object(
    'id', v_incident_id,
    'incident_number', v_incident_number
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_incident_with_timeline(text, text, text, text, text, text, text, double precision, double precision, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_incident_with_timeline(text, text, text, text, text, text, text, double precision, double precision, timestamptz) TO authenticated;

-- =========================================================================
-- 2. Transactional Ranger Status / Severity / Investigation Update
-- =========================================================================
CREATE OR REPLACE FUNCTION public.ranger_update_incident(
  p_incident_id uuid,
  p_new_status text,
  p_severity_confirmed text DEFAULT NULL,
  p_species_suspected text DEFAULT NULL,
  p_update_severity boolean DEFAULT false,
  p_update_species boolean DEFAULT false,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prev_status text;
  v_note_text text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_ranger() THEN
    RAISE EXCEPTION 'Only authorized Forest Rangers can update incident status.';
  END IF;

  SELECT status
  INTO v_prev_status
  FROM public.incidents
  WHERE id = p_incident_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incident record not found.';
  END IF;

  UPDATE public.incidents
  SET
    status = p_new_status,
    severity_confirmed = CASE WHEN p_update_severity THEN p_severity_confirmed ELSE severity_confirmed END,
    species_suspected = CASE
      WHEN p_update_species THEN nullif(trim(coalesce(p_species_suspected, '')), '')
      ELSE species_suspected
    END
  WHERE id = p_incident_id;

  v_note_text := coalesce(
    nullif(trim(coalesce(p_notes, '')), ''),
    format('Status updated from %s to %s.', v_prev_status, p_new_status)
  );

  INSERT INTO public.incident_updates (
    incident_id,
    updated_by,
    previous_status,
    new_status,
    notes
  )
  VALUES (
    p_incident_id,
    v_uid,
    v_prev_status,
    p_new_status,
    v_note_text
  );

  RETURN jsonb_build_object(
    'id', p_incident_id,
    'previous_status', v_prev_status,
    'new_status', p_new_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ranger_update_incident(uuid, text, text, text, boolean, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ranger_update_incident(uuid, text, text, text, boolean, boolean, text) TO authenticated;

-- =========================================================================
-- 3. Transactional Ranger Assignment + Timeline Log
-- =========================================================================
CREATE OR REPLACE FUNCTION public.ranger_assign_incident(
  p_incident_id uuid,
  p_assigned_to uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_current_status text;
  v_assignee_name text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_ranger() THEN
    RAISE EXCEPTION 'Only authorized Forest Rangers can assign incidents.';
  END IF;

  SELECT status
  INTO v_current_status
  FROM public.incidents
  WHERE id = p_incident_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incident record not found.';
  END IF;

  SELECT full_name
  INTO v_assignee_name
  FROM public.profiles
  WHERE id = p_assigned_to
    AND role = 'ranger';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignee must be an active authorized Ranger profile.';
  END IF;

  INSERT INTO public.incident_assignments (
    incident_id,
    assigned_to,
    assigned_by
  )
  VALUES (
    p_incident_id,
    p_assigned_to,
    v_uid
  );

  INSERT INTO public.incident_updates (
    incident_id,
    updated_by,
    previous_status,
    new_status,
    notes
  )
  VALUES (
    p_incident_id,
    v_uid,
    v_current_status,
    v_current_status,
    format('Assigned incident to %s.', v_assignee_name)
  );

  RETURN jsonb_build_object(
    'incident_id', p_incident_id,
    'assigned_to', p_assigned_to,
    'assignee_name', v_assignee_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ranger_assign_incident(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ranger_assign_incident(uuid, uuid) TO authenticated;

-- =========================================================================
-- 4. Transactional Evidence Verification + Timeline Audit Entry
-- =========================================================================
CREATE OR REPLACE FUNCTION public.ranger_verify_evidence(
  p_evidence_id uuid,
  p_verification_status text,
  p_ai_observation text DEFAULT NULL,
  p_update_observation boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_incident_id uuid;
  v_incident_status text;
  v_file_path text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_ranger() THEN
    RAISE EXCEPTION 'Only authorized Forest Rangers can verify field evidence.';
  END IF;

  SELECT e.incident_id, e.file_path, i.status
  INTO v_incident_id, v_file_path, v_incident_status
  FROM public.evidence e
  JOIN public.incidents i ON i.id = e.incident_id
  WHERE e.id = p_evidence_id
  FOR UPDATE OF e;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Evidence record not found.';
  END IF;

  UPDATE public.evidence
  SET
    verification_status = p_verification_status,
    ai_observation = CASE
      WHEN p_update_observation THEN nullif(trim(coalesce(p_ai_observation, '')), '')
      ELSE ai_observation
    END
  WHERE id = p_evidence_id;

  INSERT INTO public.incident_updates (
    incident_id,
    updated_by,
    previous_status,
    new_status,
    notes
  )
  VALUES (
    v_incident_id,
    v_uid,
    v_incident_status,
    v_incident_status,
    format('Field evidence verification set to %s.', p_verification_status)
  );

  RETURN jsonb_build_object(
    'evidence_id', p_evidence_id,
    'incident_id', v_incident_id,
    'verification_status', p_verification_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ranger_verify_evidence(uuid, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ranger_verify_evidence(uuid, text, text, boolean) TO authenticated;
