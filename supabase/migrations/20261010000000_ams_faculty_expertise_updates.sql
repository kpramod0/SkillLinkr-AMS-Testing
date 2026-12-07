
ALTER TABLE faculty_expertise_profiles
ADD COLUMN IF NOT EXISTS admin_notes TEXT;

ALTER TABLE faculty_profile_edit_windows
DROP CONSTRAINT IF EXISTS faculty_profile_edit_windows_scope_check;

ALTER TABLE faculty_profile_edit_windows
ADD CONSTRAINT faculty_profile_edit_windows_scope_check CHECK (scope IN ('single_faculty', 'all_faculty', 'selected_faculty'));

CREATE TABLE IF NOT EXISTS faculty_profile_edit_window_members (
    window_id UUID NOT NULL REFERENCES faculty_profile_edit_windows(id) ON DELETE CASCADE,
    faculty_id UUID NOT NULL REFERENCES external_users(id) ON DELETE CASCADE,
    PRIMARY KEY (window_id, faculty_id)
);

ALTER TABLE faculty_profile_edit_window_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage window members for their institution"
    ON faculty_profile_edit_window_members FOR ALL
    USING (
        window_id IN (
            SELECT id FROM faculty_profile_edit_windows
            WHERE institution_id IN (
                SELECT institution_id FROM academic_admin_assignments
                WHERE auth_user_id = auth.uid()
            )
        )
    )
    WITH CHECK (
        window_id IN (
            SELECT id FROM faculty_profile_edit_windows
            WHERE institution_id IN (
                SELECT institution_id FROM academic_admin_assignments
                WHERE auth_user_id = auth.uid()
            )
        )
    );

CREATE POLICY "Super admins can view window members"
    ON faculty_profile_edit_window_members FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM academic_super_admin_profiles
            WHERE auth_user_id = auth.uid()
        )
    );

