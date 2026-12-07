-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 3: MAIN SKILLLINKR FEATURE ENTITLEMENTS (GLOBAL SUPER_ADMIN EXCLUSIVE)
-- Migration: 20261031000002_main_feature_entitlements.sql
-- ====================================================================

-- 1. Create main_feature_entitlements table
CREATE TABLE IF NOT EXISTS public.main_feature_entitlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    feature_key TEXT NOT NULL CHECK (feature_key IN (
        'DISCOVER',
        'DIRECT_CHAT',
        'ANONYMOUS_CHAT',
        'OPPORTUNITIES',
        'HOSTEL_SWAP',
        'ROOM_SWAP',
        'SECTION_SWAP',
        'NON_ACADEMIC_TEAMS',
        'INTER_COLLEGE_DISCOVERY'
    )),
    enabled BOOLEAN NOT NULL DEFAULT true,
    enabled_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    enabled_until TIMESTAMPTZ,
    configured_by_global_admin UUID,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_institution_main_feature UNIQUE (institution_id, feature_key)
);

CREATE INDEX IF NOT EXISTS idx_main_feature_entitlements_lookup 
ON public.main_feature_entitlements (institution_id, feature_key);

-- 2. Seed Default Features Function for New Institutions
CREATE OR REPLACE FUNCTION seed_default_main_feature_entitlements(target_institution_id UUID, actor_admin_id UUID DEFAULT NULL)
RETURNS VOID AS $$
BEGIN
    INSERT INTO public.main_feature_entitlements (institution_id, feature_key, enabled, configured_by_global_admin)
    VALUES
        (target_institution_id, 'DISCOVER', true, actor_admin_id),
        (target_institution_id, 'DIRECT_CHAT', true, actor_admin_id),
        (target_institution_id, 'ANONYMOUS_CHAT', true, actor_admin_id),
        (target_institution_id, 'OPPORTUNITIES', true, actor_admin_id),
        (target_institution_id, 'NON_ACADEMIC_TEAMS', true, actor_admin_id),
        (target_institution_id, 'HOSTEL_SWAP', false, actor_admin_id),
        (target_institution_id, 'ROOM_SWAP', false, actor_admin_id),
        (target_institution_id, 'SECTION_SWAP', false, actor_admin_id),
        (target_institution_id, 'INTER_COLLEGE_DISCOVERY', true, actor_admin_id)
    ON CONFLICT (institution_id, feature_key) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Automatic Backfill for Existing Institutions
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN SELECT id FROM public.institutions LOOP
        PERFORM seed_default_main_feature_entitlements(r.id);
    END LOOP;
END $$;

