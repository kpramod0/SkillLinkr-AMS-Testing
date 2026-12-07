-- Multi-Tenant Architecture Phase 9: Tenant Branding & University Visual Identity
-- Canonical Table: public.tenant_branding

CREATE TABLE IF NOT EXISTS public.tenant_branding (
    tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
    display_name TEXT NULL,
    short_name TEXT NULL,
    logo_url TEXT NULL,
    logo_storage_key TEXT NULL,
    favicon_url TEXT NULL,
    favicon_storage_key TEXT NULL,
    primary_color TEXT NULL,
    secondary_color TEXT NULL,
    accent_color TEXT NULL,
    workspace_title TEXT NULL,
    support_email TEXT NULL,
    website_url TEXT NULL,
    is_configured BOOLEAN NOT NULL DEFAULT false,
    branding_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID NULL
);

-- Index for institution-based lookups
CREATE INDEX IF NOT EXISTS idx_tenant_branding_institution_id ON public.tenant_branding(institution_id);

-- Enforce tenant/institution consistency trigger
CREATE OR REPLACE FUNCTION public.validate_tenant_branding_institution()
RETURNS TRIGGER AS $$
DECLARE
    v_inst_id UUID;
BEGIN
    SELECT institution_id INTO v_inst_id FROM public.tenants WHERE id = NEW.tenant_id;
    IF v_inst_id IS NULL THEN
        RAISE EXCEPTION 'BRANDING_TENANT_NOT_FOUND: Tenant % does not exist', NEW.tenant_id;
    END IF;
    IF v_inst_id != NEW.institution_id THEN
        RAISE EXCEPTION 'BRANDING_TENANT_MISMATCH: Institution % does not match tenant institution %', NEW.institution_id, v_inst_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_tenant_branding_institution ON public.tenant_branding;
CREATE TRIGGER trg_validate_tenant_branding_institution
BEFORE INSERT OR UPDATE ON public.tenant_branding
FOR EACH ROW EXECUTE FUNCTION public.validate_tenant_branding_institution();

-- RLS Policies
ALTER TABLE public.tenant_branding ENABLE ROW LEVEL SECURITY;

-- Allow public read access to branding for workspace rendering
DROP POLICY IF EXISTS tenant_branding_read_policy ON public.tenant_branding;
CREATE POLICY tenant_branding_read_policy ON public.tenant_branding
    FOR SELECT
    USING (true);

-- Allow service role full access
DROP POLICY IF EXISTS tenant_branding_service_role ON public.tenant_branding;
CREATE POLICY tenant_branding_service_role ON public.tenant_branding
    FOR ALL
    USING (auth.role() = 'service_role');

-- Ensure storage bucket for tenant-branding exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'tenant-branding',
            'tenant-branding',
            true,
            2097152,
            ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon']
        )
        ON CONFLICT (id) DO UPDATE SET
            public = true,
            file_size_limit = 2097152,
            allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon'];
    END IF;
END $$;
