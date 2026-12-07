-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 10: CUSTOM UNIVERSITY DOMAINS & VERIFICATION
-- ====================================================================

-- 1. Extend tenant_hostnames with verification and lifecycle fields
ALTER TABLE public.tenant_hostnames
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'PENDING' 
    CHECK (verification_status IN ('PENDING', 'VERIFYING', 'VERIFIED', 'FAILED')),
    ADD COLUMN IF NOT EXISTS verification_token TEXT NULL,
    ADD COLUMN IF NOT EXISTS verification_method TEXT NOT NULL DEFAULT 'TXT' 
    CHECK (verification_method IN ('TXT', 'CNAME')),
    ADD COLUMN IF NOT EXISTS verification_challenge_host TEXT NULL,
    ADD COLUMN IF NOT EXISTS tls_status TEXT NOT NULL DEFAULT 'PENDING' 
    CHECK (tls_status IN ('PENDING', 'READY', 'FAILED'));

-- 2. Backfill existing DEFAULT hostnames as VERIFIED and TLS_READY
UPDATE public.tenant_hostnames
SET verification_status = 'VERIFIED',
    tls_status = 'READY'
WHERE type = 'DEFAULT';

-- 3. Replace single-primary-default index with single-primary-overall index
-- Enforces at most ONE primary hostname per tenant across all hostnames (DEFAULT + CUSTOM)
DROP INDEX IF EXISTS public.idx_tenant_hostnames_single_primary_default;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_hostnames_single_primary_overall
ON public.tenant_hostnames (tenant_id)
WHERE is_primary = true;

-- 4. Hostname type immutability trigger
-- DEFAULT hostname cannot be changed to CUSTOM and vice versa
CREATE OR REPLACE FUNCTION trg_tenant_hostnames_type_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.type <> NEW.type THEN
    RAISE EXCEPTION 'HOSTNAME_TYPE_IMMUTABLE: Cannot alter hostname type between DEFAULT and CUSTOM';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tenant_hostnames_type_check ON public.tenant_hostnames;
CREATE TRIGGER trg_tenant_hostnames_type_check
BEFORE UPDATE ON public.tenant_hostnames
FOR EACH ROW EXECUTE FUNCTION trg_tenant_hostnames_type_immutable();

