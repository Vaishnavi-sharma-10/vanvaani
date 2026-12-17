-- VanVaani Final Hackathon Migration: Community Alerts, AI Metadata, GPS Provenance, Rejection Workflow & Realtime
-- Run AFTER 005_transactional_rpcs.sql.
-- Safe and idempotent to re-run.

-- =========================================================================
-- 1. Extend public.incidents for Rejected status, GPS provenance, AI metadata & transcript
-- =========================================================================
ALTER TABLE public.incidents
  DROP CONSTRAINT IF EXISTS incidents_status_check;

ALTER TABLE public.incidents
  ADD CONSTRAINT incidents_status_check CHECK (
    status IN (
      'Pending Verification',
      'Patrol Dispatched',
      'On-Site Assessment',
      'Resolved',
      'Rejected'
    )
  );

ALTER TABLE public.incidents
  ADD COLUMN IF NOT EXISTS gps_source text NOT NULL DEFAULT 'unavailable',
  ADD COLUMN IF NOT EXISTS ai_classification jsonb,
  ADD COLUMN IF NOT EXISTS voice_transcript jsonb,
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS ai_summary text;

ALTER TABLE public.incidents
  DROP CONSTRAINT IF EXISTS incidents_gps_source_check;

ALTER TABLE public.incidents
  ADD CONSTRAINT incidents_gps_source_check CHECK (
    gps_source IN ('device_gps', 'manual_coordinates', 'village_reference', 'unavailable')
  );

-- =========================================================================
-- 2. Community Safety Alerts Table (Ranger-approved In-App Notifications)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.community_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid REFERENCES public.incidents(id) ON DELETE CASCADE,
  target_villages text[] NOT NULL DEFAULT ARRAY[]::text[],
  radius_km numeric NOT NULL DEFAULT 3,
  severity text NOT NULL DEFAULT 'High' CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
  message_en text NOT NULL,
  message_hi text NOT NULL,
  status text NOT NULL DEFAULT 'Suggested' CHECK (status IN ('Suggested', 'Approved', 'Rejected')),
  delivery_channel text NOT NULL DEFAULT 'In-App Advisory Feed',
  delivery_status text NOT NULL DEFAULT 'Pending Ranger Approval' CHECK (
    delivery_status IN ('Pending Ranger Approval', 'Delivered (In-App)', 'Withheld (Rejected)')
  ),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_notes text,
  reviewed_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_alerts_incident_id ON public.community_alerts(incident_id);
CREATE INDEX IF NOT EXISTS idx_community_alerts_status ON public.community_alerts(status);
CREATE INDEX IF NOT EXISTS idx_community_alerts_created_at ON public.community_alerts(created_at DESC);

DROP TRIGGER IF EXISTS trg_community_alerts_updated_at ON public.community_alerts;
CREATE TRIGGER trg_community_alerts_updated_at
  BEFORE UPDATE ON public.community_alerts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.community_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public view approved community alerts" ON public.community_alerts;
CREATE POLICY "Public view approved community alerts"
  ON public.community_alerts FOR SELECT
  TO anon
  USING (status = 'Approved');

DROP POLICY IF EXISTS "Authenticated users view approved alerts and rangers view all" ON public.community_alerts;
CREATE POLICY "Authenticated users view approved alerts and rangers view all"
  ON public.community_alerts FOR SELECT
  TO authenticated
  USING (status = 'Approved' OR public.is_ranger());

DROP POLICY IF EXISTS "Only rangers create community alerts" ON public.community_alerts;
CREATE POLICY "Only rangers create community alerts"
  ON public.community_alerts FOR INSERT
  TO authenticated
  WITH CHECK (public.is_ranger());

DROP POLICY IF EXISTS "Only rangers update community alerts" ON public.community_alerts;
CREATE POLICY "Only rangers update community alerts"
  ON public.community_alerts FOR UPDATE
  TO authenticated
  USING (public.is_ranger())
  WITH CHECK (public.is_ranger());

DROP POLICY IF EXISTS "Only rangers delete community alerts" ON public.community_alerts;
CREATE POLICY "Only rangers delete community alerts"
  ON public.community_alerts FOR DELETE
  TO authenticated
  USING (public.is_ranger());

-- =========================================================================
-- 3. Extended Transactional RPCs (AI metadata, GPS source, Rejections, Alerts)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.create_incident_v2(
  p_incident_type text,
  p_description text,
  p_severity_suggested text,
  p_village text,
  p_location_detail text,
  p_species_suspected text DEFAULT NULL,
  p_district text DEFAULT 'Udaipur',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT now(),
  p_gps_source text DEFAULT 'unavailable',
  p_ai_classification jsonb DEFAULT NULL,
  p_voice_transcript jsonb DEFAULT NULL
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
  v_clean_gps_source text;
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
  v_clean_gps_source := CASE
    WHEN p_gps_source IN ('device_gps', 'manual_coordinates', 'village_reference', 'unavailable')
      THEN p_gps_source
    ELSE 'unavailable'
  END;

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
    occurred_at,
    gps_source,
    ai_classification,
    voice_transcript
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
    coalesce(p_occurred_at, now()),
    v_clean_gps_source,
    p_ai_classification,
    p_voice_transcript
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
    format('Incident reported from %s (%s). GPS source: %s.', trim(p_village), v_clean_location, v_clean_gps_source)
  );

  RETURN jsonb_build_object(
    'id', v_incident_id,
    'incident_number', v_incident_number
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_incident_v2(text, text, text, text, text, text, text, double precision, double precision, timestamptz, text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_incident_v2(text, text, text, text, text, text, text, double precision, double precision, timestamptz, text, jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.ranger_update_incident_v2(
  p_incident_id uuid,
  p_new_status text,
  p_severity_confirmed text DEFAULT NULL,
  p_species_suspected text DEFAULT NULL,
  p_update_severity boolean DEFAULT false,
  p_update_species boolean DEFAULT false,
  p_notes text DEFAULT '',
  p_rejection_reason text DEFAULT NULL,
  p_ai_summary text DEFAULT NULL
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
  v_clean_rejection text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_ranger() THEN
    RAISE EXCEPTION 'Only authorized Forest Rangers can update incident status.';
  END IF;

  v_clean_rejection := nullif(trim(coalesce(p_rejection_reason, '')), '');
  IF p_new_status = 'Rejected' AND v_clean_rejection IS NULL THEN
    RAISE EXCEPTION 'A rejection reason is required when marking an incident as Rejected.';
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
    END,
    rejection_reason = CASE
      WHEN p_new_status = 'Rejected' THEN v_clean_rejection
      ELSE rejection_reason
    END,
    ai_summary = CASE
      WHEN p_ai_summary IS NOT NULL THEN nullif(trim(p_ai_summary), '')
      ELSE ai_summary
    END
  WHERE id = p_incident_id;

  v_note_text := coalesce(
    nullif(trim(coalesce(p_notes, '')), ''),
    CASE
      WHEN p_new_status = 'Rejected' THEN format('Incident marked Rejected. Reason: %s', v_clean_rejection)
      ELSE format('Status updated from %s to %s.', v_prev_status, p_new_status)
    END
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

REVOKE ALL ON FUNCTION public.ranger_update_incident_v2(uuid, text, text, text, boolean, boolean, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ranger_update_incident_v2(uuid, text, text, text, boolean, boolean, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.ranger_publish_community_alert(
  p_incident_id uuid,
  p_target_villages text[],
  p_radius_km numeric,
  p_severity text,
  p_message_en text,
  p_message_hi text,
  p_decision text,
  p_review_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_alert_id uuid;
  v_incident_status text;
  v_delivery_status text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_ranger() THEN
    RAISE EXCEPTION 'Only authorized Forest Rangers can approve or manage community safety alerts.';
  END IF;

  IF p_decision NOT IN ('Suggested', 'Approved', 'Rejected') THEN
    RAISE EXCEPTION 'Invalid alert decision status.';
  END IF;

  SELECT status INTO v_incident_status
  FROM public.incidents
  WHERE id = p_incident_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incident record not found.';
  END IF;

  v_delivery_status := CASE
    WHEN p_decision = 'Approved' THEN 'Delivered (In-App)'
    WHEN p_decision = 'Rejected' THEN 'Withheld (Rejected)'
    ELSE 'Pending Ranger Approval'
  END;

  SELECT id INTO v_alert_id
  FROM public.community_alerts
  WHERE incident_id = p_incident_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_alert_id IS NULL THEN
    INSERT INTO public.community_alerts (
      incident_id,
      target_villages,
      radius_km,
      severity,
      message_en,
      message_hi,
      status,
      delivery_channel,
      delivery_status,
      created_by,
      reviewed_by,
      review_notes,
      reviewed_at,
      delivered_at
    )
    VALUES (
      p_incident_id,
      coalesce(p_target_villages, ARRAY[]::text[]),
      coalesce(p_radius_km, 3),
      coalesce(nullif(trim(p_severity), ''), 'High'),
      trim(p_message_en),
      trim(p_message_hi),
      p_decision,
      'In-App Advisory Feed',
      v_delivery_status,
      v_uid,
      CASE WHEN p_decision IN ('Approved', 'Rejected') THEN v_uid ELSE NULL END,
      nullif(trim(coalesce(p_review_notes, '')), ''),
      CASE WHEN p_decision IN ('Approved', 'Rejected') THEN now() ELSE NULL END,
      CASE WHEN p_decision = 'Approved' THEN now() ELSE NULL END
    )
    RETURNING id INTO v_alert_id;
  ELSE
    UPDATE public.community_alerts
    SET
      target_villages = coalesce(p_target_villages, target_villages),
      radius_km = coalesce(p_radius_km, radius_km),
      severity = coalesce(nullif(trim(p_severity), ''), severity),
      message_en = trim(p_message_en),
      message_hi = trim(p_message_hi),
      status = p_decision,
      delivery_status = v_delivery_status,
      reviewed_by = CASE WHEN p_decision IN ('Approved', 'Rejected') THEN v_uid ELSE reviewed_by END,
      review_notes = nullif(trim(coalesce(p_review_notes, '')), ''),
      reviewed_at = CASE WHEN p_decision IN ('Approved', 'Rejected') THEN now() ELSE reviewed_at END,
      delivered_at = CASE WHEN p_decision = 'Approved' THEN now() ELSE NULL END
    WHERE id = v_alert_id;
  END IF;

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
    v_incident_status,
    v_incident_status,
    format('Community safety advisory marked %s (%s).', p_decision, v_delivery_status)
  );

  RETURN jsonb_build_object(
    'alert_id', v_alert_id,
    'status', p_decision,
    'delivery_status', v_delivery_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ranger_publish_community_alert(uuid, text[], numeric, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ranger_publish_community_alert(uuid, text[], numeric, text, text, text, text, text) TO authenticated;

-- =========================================================================
-- 4. Enable Supabase Realtime safely for Ranger Command & Citizen Alerts
-- =========================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.incidents;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.incident_updates;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.community_alerts;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
