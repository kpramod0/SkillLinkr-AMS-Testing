-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 4: CLOUDFLARE EDGE, DNS & UNIVERSITY ROUTING
-- Migration: 20261031000004_cloudflare_edge_and_custom_routing.sql
-- ====================================================================

-- 1. Extend tenant_hostnames status check constraint with the 7 canonical custom domain statuses
DO $$
BEGIN
    ALTER TABLE public.tenant_hostnames DROP CONSTRAINT IF EXISTS tenant_hostnames_status_check;
    ALTER TABLE public.tenant_hostnames ADD CONSTRAINT tenant_hostnames_status_check CHECK (
        status IN (
            'PENDING_CONFIGURATION',
            'PENDING_VERIFICATION',
            'PENDING_TLS',
            'ACTIVE',
            'FAILED',
            'SUSPENDED',
            'REMOVING',
            -- Retain compatibility with legacy states during migration
            'PENDING',
            'DISABLED'
        )
    );
EXCEPTION
    WHEN OTHERS THEN
        NULL;
END $$;

-- 2. Add Cloudflare for SaaS and SSL tracking columns
ALTER TABLE public.tenant_hostnames
    ADD COLUMN IF NOT EXISTS cloudflare_hostname_id TEXT NULL,
    ADD COLUMN IF NOT EXISTS ssl_status TEXT NOT NULL DEFAULT 'INITIALIZING'
        CHECK (ssl_status IN ('INITIALIZING', 'PENDING_VALIDATION', 'ACTIVE', 'EXPIRED', 'FAILED')),
    ADD COLUMN IF NOT EXISTS ownership_verification_record JSONB NULL,
    ADD COLUMN IF NOT EXISTS ssl_verification_record JSONB NULL,
    ADD COLUMN IF NOT EXISTS last_status_check TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ NULL;

-- 3. Prevent platform reserved hostnames from being registered as tenant hostnames
CREATE OR REPLACE FUNCTION check_reserved_tenant_hostname()
RETURNS TRIGGER AS $$
DECLARE
    normalized TEXT;
BEGIN
    normalized := LOWER(TRIM(NEW.hostname));
    
    -- Absolute platform reserved hostnames
    IF normalized IN (
        'skilllinkr.com',
        'www.skilllinkr.com',
        'ams.skilllinkr.com',
        'api.skilllinkr.com',
        'auth.skilllinkr.com',
        'admin.skilllinkr.com',
        'app.skilllinkr.com',
        'platform.skilllinkr.com',
        'mail.skilllinkr.com',
        'cdn.skilllinkr.com',
        'status.skilllinkr.com',
        'docs.skilllinkr.com'
    ) THEN
        RAISE EXCEPTION 'RESERVED_PLATFORM_HOSTNAME: Hostname % is a protected platform infrastructure domain', normalized;
    END IF;

    -- Reject root domain takeovers
    IF normalized = 'skilllinkr.com' OR normalized LIKE '%.skilllinkr.com' THEN
        -- Allow default subdomains only (<slug>.skilllinkr.com) where slug is alphanumeric
        IF NEW.type = 'DEFAULT' AND normalized ~ '^[a-z0-9-]+(\.ams)?\.skilllinkr\.com$' THEN
            -- Allowed default subdomain
            NULL;
        ELSIF NEW.type = 'CUSTOM' THEN
            RAISE EXCEPTION 'INVALID_CUSTOM_HOSTNAME: Custom domains cannot use skilllinkr.com domain space';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_reserved_tenant_hostname ON public.tenant_hostnames;
CREATE TRIGGER trg_check_reserved_tenant_hostname
BEFORE INSERT OR UPDATE ON public.tenant_hostnames
FOR EACH ROW EXECUTE FUNCTION check_reserved_tenant_hostname();

-- 4. Cross-tenant domain claim prevention index
-- Hostnames must be strictly unique across the entire platform
CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_hostnames_canonical_host 
ON public.tenant_hostnames (LOWER(TRIM(hostname)));

