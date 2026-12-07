-- Older AMS installations created institution_domains before these columns
-- were introduced. CREATE TABLE IF NOT EXISTS does not add them to existing tables.
ALTER TABLE public.institution_domains
  ADD COLUMN IF NOT EXISTS is_primary boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Preserve any existing primary choice. A lone domain has an unambiguous
-- primary designation; leave multiple-domain institutions for explicit review.
UPDATE public.institution_domains AS domain
SET is_primary = true
WHERE domain.active = true
  AND domain.is_primary = false
  AND (SELECT count(*) FROM public.institution_domains AS sibling
       WHERE sibling.institution_id = domain.institution_id) = 1
  AND NOT EXISTS (SELECT 1 FROM public.institution_domains AS primary_domain
                  WHERE primary_domain.institution_id = domain.institution_id
                    AND primary_domain.is_primary = true);
