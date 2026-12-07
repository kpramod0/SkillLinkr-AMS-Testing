-- Match the branding form and server validators: logos up to 5 MB; favicons
-- up to 2 MB. SVG is accepted only after server-side safety validation.
UPDATE storage.buckets
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY[
      'image/svg+xml', 'image/png', 'image/jpeg', 'image/webp',
      'image/x-icon', 'image/vnd.microsoft.icon'
    ]
WHERE id = 'tenant-branding';
