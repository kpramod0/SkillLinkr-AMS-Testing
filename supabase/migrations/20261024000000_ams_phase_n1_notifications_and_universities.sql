-- Phase N1: Unified Notifications, Campaigns, and Institution Domains in AMS

-- 1. Ensure institution_domains has necessary columns and constraints
CREATE TABLE IF NOT EXISTS public.institution_domains (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    active BOOLEAN DEFAULT true,
    is_primary BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_institution_domains_active_domain 
ON public.institution_domains (LOWER(TRIM(domain))) 
WHERE active = true;

-- 2. Ensure institutions table has metadata and sync status columns
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'short_name') THEN
        ALTER TABLE public.institutions ADD COLUMN short_name TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'city') THEN
        ALTER TABLE public.institutions ADD COLUMN city TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'state') THEN
        ALTER TABLE public.institutions ADD COLUMN state TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'country') THEN
        ALTER TABLE public.institutions ADD COLUMN country TEXT DEFAULT 'India';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'website') THEN
        ALTER TABLE public.institutions ADD COLUMN website TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'main_sync_status') THEN
        ALTER TABLE public.institutions ADD COLUMN main_sync_status TEXT DEFAULT 'SYNCED';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'last_sync_at') THEN
        ALTER TABLE public.institutions ADD COLUMN last_sync_at TIMESTAMPTZ;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'last_sync_error') THEN
        ALTER TABLE public.institutions ADD COLUMN last_sync_error TEXT;
    END IF;
END $$;

-- 3. Create notification_campaigns table
CREATE TABLE IF NOT EXISTS public.notification_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID REFERENCES public.institutions(id) ON DELETE CASCADE,
    branch_id UUID,
    cycle_id UUID,
    created_by TEXT NOT NULL,
    author_role TEXT NOT NULL,
    campaign_type TEXT NOT NULL DEFAULT 'ACADEMIC_ANNOUNCEMENT',
    priority TEXT NOT NULL DEFAULT 'NORMAL',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    channels TEXT[] NOT NULL DEFAULT ARRAY['MAIN_NOTIFICATION', 'EMAIL'],
    audience_filter JSONB NOT NULL DEFAULT '{}'::jsonb,
    resolved_recipient_count INT NOT NULL DEFAULT 0,
    recipient_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
    deep_link_type TEXT,
    deep_link_ref TEXT,
    status TEXT NOT NULL DEFAULT 'COMPLETED',
    created_at TIMESTAMPTZ DEFAULT now(),
    sent_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_campaigns_inst_created 
ON public.notification_campaigns (institution_id, created_at DESC);

-- 4. Enhance communication_outbox table for Phase N1
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'communication_outbox' AND column_name = 'channel') THEN
        ALTER TABLE public.communication_outbox ADD COLUMN channel TEXT DEFAULT 'ALL';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'communication_outbox' AND column_name = 'priority') THEN
        ALTER TABLE public.communication_outbox ADD COLUMN priority TEXT DEFAULT 'NORMAL';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'communication_outbox' AND column_name = 'deep_link_type') THEN
        ALTER TABLE public.communication_outbox ADD COLUMN deep_link_type TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'communication_outbox' AND column_name = 'deep_link_ref') THEN
        ALTER TABLE public.communication_outbox ADD COLUMN deep_link_ref TEXT;
    END IF;
END $$;