-- Migration: Faculty Verification Authority (AMS)
-- Date: 2026-10-06

CREATE TABLE IF NOT EXISTS faculty_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    faculty_id UUID NOT NULL REFERENCES external_users(id),
    institution_id UUID NOT NULL REFERENCES institutions(id),
    department TEXT,
    designation TEXT,
    expertise JSONB,
    institution_profile_url TEXT,
    faculty_identifier TEXT,
    status TEXT NOT NULL CHECK (status IN ('pending', 'verified', 'rejected', 'changes_requested', 'revoked')),
    submitted_at TIMESTAMPTZ DEFAULT now(),
    reviewed_at TIMESTAMPTZ,
    reviewed_by_admin_auth_user_id UUID,
    review_reason TEXT,
    revoked_at TIMESTAMPTZ,
    revoked_by_admin_auth_user_id UUID,
    revocation_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (faculty_id)
);

-- RLS
ALTER TABLE faculty_verifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view and manage verifications for their institution"
ON faculty_verifications
FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM academic_admin_assignments
        WHERE academic_admin_assignments.email = (auth.jwt() ->> 'email')
        AND academic_admin_assignments.institution_id = faculty_verifications.institution_id
        AND academic_admin_assignments.status = 'active'
    )
);

CREATE POLICY "Service Role full access"
ON faculty_verifications
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

-- RPC for Admin Actions
CREATE OR REPLACE FUNCTION verify_faculty(
    p_faculty_id UUID,
    p_status TEXT,
    p_reason TEXT DEFAULT NULL,
    p_admin_email TEXT DEFAULT NULL
) RETURNS void AS $$
DECLARE
    v_admin_id UUID;
    v_institution_id UUID;
BEGIN
    -- This RPC is intended to be called from a secure service context.
    
    -- Verify the faculty exists in verifications
    IF NOT EXISTS (SELECT 1 FROM faculty_verifications WHERE faculty_id = p_faculty_id) THEN
        RAISE EXCEPTION 'Verification record not found';
    END IF;

    IF p_status = 'verified' THEN
        UPDATE faculty_verifications 
        SET status = 'verified', 
            reviewed_at = now(), 
            review_reason = p_reason
        WHERE faculty_id = p_faculty_id;
    ELSIF p_status IN ('rejected', 'changes_requested') THEN
        IF p_reason IS NULL THEN
            RAISE EXCEPTION 'Reason is required for rejection or changes requested';
        END IF;
        UPDATE faculty_verifications 
        SET status = p_status, 
            reviewed_at = now(), 
            review_reason = p_reason
        WHERE faculty_id = p_faculty_id;
    ELSIF p_status = 'revoked' THEN
        IF p_reason IS NULL THEN
            RAISE EXCEPTION 'Reason is required for revocation';
        END IF;
        UPDATE faculty_verifications 
        SET status = 'revoked', 
            revoked_at = now(), 
            revocation_reason = p_reason
        WHERE faculty_id = p_faculty_id;
    ELSE
        RAISE EXCEPTION 'Invalid status';
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION verify_faculty(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION verify_faculty(UUID, TEXT, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION verify_faculty(UUID, TEXT, TEXT, TEXT) TO service_role;
