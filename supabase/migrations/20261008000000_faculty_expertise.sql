CREATE TABLE IF NOT EXISTS faculty_expertise_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_user_id UUID NOT NULL REFERENCES external_users(id) ON DELETE CASCADE UNIQUE,
    institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    main_auth_user_id UUID NOT NULL,
    email TEXT NOT NULL,
    
    first_name TEXT,
    last_name TEXT,
    
    department TEXT,
    designation TEXT,
    
    interested_domains TEXT[],
    areas_of_expertise TEXT[],
    research_interests TEXT[],
    skills TEXT[],
    bio TEXT,
    open_to TEXT[],
    
    qualification TEXT,
    experience TEXT,
    subjects_taught TEXT[],
    
    google_scholar TEXT,
    orcid TEXT,
    researchgate TEXT,
    university_profile TEXT,
    linkedin TEXT,
    personal_website TEXT,
    
    last_profile_updated_at TIMESTAMPTZ,
    last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE faculty_expertise_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view expertise of their institution"
    ON faculty_expertise_profiles FOR SELECT
    USING (
        institution_id IN (
            SELECT institution_id FROM academic_admin_assignments
            WHERE auth_user_id = auth.uid()
        )
    );

CREATE POLICY "Super admins can view all expertise"
    ON faculty_expertise_profiles FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM academic_super_admin_profiles
            WHERE auth_user_id = auth.uid()
        )
    );

CREATE TABLE IF NOT EXISTS faculty_profile_edit_windows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    scope TEXT NOT NULL CHECK (scope IN ('single_faculty', 'all_faculty')),
    faculty_id UUID NULL REFERENCES external_users(id) ON DELETE CASCADE,
    starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    created_by_admin_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ NULL,
    revoked_by_admin_id UUID NULL
);

ALTER TABLE faculty_profile_edit_windows ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage edit windows for their institution"
    ON faculty_profile_edit_windows FOR ALL
    USING (
        institution_id IN (
            SELECT institution_id FROM academic_admin_assignments
            WHERE auth_user_id = auth.uid()
        )
    )
    WITH CHECK (
        institution_id IN (
            SELECT institution_id FROM academic_admin_assignments
            WHERE auth_user_id = auth.uid()
        )
    );

CREATE POLICY "Super admins can view edit windows"
    ON faculty_profile_edit_windows FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM academic_super_admin_profiles
            WHERE auth_user_id = auth.uid()
        )
    );
