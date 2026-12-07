-- Migration to add faculty academic access lifecycle fields

ALTER TABLE external_users
ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS disabled_by UUID,
ADD COLUMN IF NOT EXISTS disable_reason TEXT;
