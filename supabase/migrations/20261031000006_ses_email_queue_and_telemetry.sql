-- ====================================================================
-- SKILLLINKR MULTI-UNIVERSITY TENANT ARCHITECTURE
-- PHASE 6: AWS SES TRANSACTIONAL EMAIL QUEUE & TELEMETRY
-- Migration: 20261031000006_ses_email_queue_and_telemetry.sql
-- ====================================================================

-- 1. Email Suppression List (Hard bounces & complaints)
CREATE TABLE IF NOT EXISTS public.email_suppression_list (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('HARD_BOUNCE', 'COMPLAINT', 'UNSUBSCRIBE', 'MANUAL_BLOCK')),
    source_provider TEXT NOT NULL DEFAULT 'AWS_SES' CHECK (source_provider IN ('AWS_SES', 'BREVO', 'SMTP', 'MANUAL')),
    details JSONB NULL,
    suppressed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_suppression_email ON public.email_suppression_list(LOWER(TRIM(email)));

-- 2. Email Dispatch Queue (Bounded exponential backoff retries)
CREATE TABLE IF NOT EXISTS public.email_dispatch_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    event_category TEXT NOT NULL CHECK (event_category IN (
        'AUTH_OTP',
        'ACCOUNT_INVITE',
        'SUPERVISOR_ASSIGNMENT',
        'MILESTONE_REMINDER',
        'SUBMISSION_CONFIRMATION',
        'EVALUATOR_INVITE',
        'EVALUATION_REMINDER',
        'EVALUATION_COMPLETED',
        'RESULT_PUBLISHED',
        'ADMIN_ALERT'
    )),
    recipient_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    body_html TEXT NOT NULL,
    body_text TEXT NULL,
    provider TEXT NOT NULL DEFAULT 'AWS_SES',
    status TEXT NOT NULL DEFAULT 'PENDING' 
        CHECK (status IN ('PENDING', 'DISPATCHED', 'FAILED', 'SUPPRESSED', 'RETRYING')),
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMPTZ NULL,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    failure_code TEXT NULL,
    last_error TEXT NULL,
    provider_message_id TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_dispatch_queue_retry 
ON public.email_dispatch_queue(status, next_attempt_at) 
WHERE status IN ('PENDING', 'RETRYING');

CREATE INDEX IF NOT EXISTS idx_email_dispatch_queue_tenant ON public.email_dispatch_queue(tenant_id);

-- 3. Email Event Log (Telemetry & cost attribution)
CREATE TABLE IF NOT EXISTS public.email_event_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    event_category TEXT NOT NULL,
    provider TEXT NOT NULL,
    message_id TEXT NULL,
    recipient_count INTEGER NOT NULL DEFAULT 1,
    attachment_bytes BIGINT NOT NULL DEFAULT 0,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_event_log_tenant_month ON public.email_event_log(tenant_id, sent_at);

ALTER TABLE public.email_suppression_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_dispatch_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_event_log ENABLE ROW LEVEL SECURITY;

