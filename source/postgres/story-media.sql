-- Existing image paths, quota accounting, grants and RLS remain unchanged.
SET LOCAL lock_timeout='3s';
ALTER TABLE shopeasy.uploaded_assets
  DROP CONSTRAINT uploaded_assets_content_type_check,
  ADD CONSTRAINT uploaded_assets_content_type_check CHECK (
    content_type IN ('image/jpeg','image/png','image/webp')
    OR (content_type='video/mp4' AND path ~ '^/uploads/[a-f0-9]{32}[.]mp4$'
        AND octet_length(data) BETWEEN 128 AND 2097152)
  );
