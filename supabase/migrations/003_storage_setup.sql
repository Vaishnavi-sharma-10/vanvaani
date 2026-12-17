-- VanVaani Phase 1: Private Storage Bucket & Storage Policies
-- Creates private bucket 'incident-evidence' with 5 MB limit and image MIME validation.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'incident-evidence',
  'incident-evidence',
  false,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- Folder convention: <uploader_uid>/<incident_uuid>/<filename>
DROP POLICY IF EXISTS "Authenticated users upload evidence to own user folder" ON storage.objects;
CREATE POLICY "Authenticated users upload evidence to own user folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'incident-evidence'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND (
      public.is_ranger()
      OR EXISTS (
        SELECT 1 FROM public.incidents i
        WHERE i.id::text = (storage.foldername(name))[2]
          AND i.reported_by = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Uploaders and rangers can read private evidence objects" ON storage.objects;
CREATE POLICY "Uploaders and rangers can read private evidence objects"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'incident-evidence'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_ranger()
      OR EXISTS (
        SELECT 1 FROM public.incidents i
        WHERE i.id::text = (storage.foldername(name))[2]
          AND i.reported_by = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Uploaders or rangers can delete unverified evidence objects" ON storage.objects;
CREATE POLICY "Uploaders or rangers can delete unverified evidence objects"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'incident-evidence'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_ranger()
    )
  );
