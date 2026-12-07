-- ==============================================================================
-- AMS FACULTY AUDIENCE GAP CLOSURE
-- Adds missing faculty visibility and restricted audience mapping.
-- ==============================================================================

-- 1. Extend faculty_eligibility
ALTER TABLE faculty_eligibility 
ADD COLUMN visibility_mode TEXT CHECK (visibility_mode IN ('all_matching', 'restricted'));
-- Defaults to NULL (not configured / not discoverable)

-- 2. Create restricted audience mapping table
CREATE TABLE faculty_eligibility_audience (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  faculty_eligibility_id UUID REFERENCES faculty_eligibility(id) ON DELETE CASCADE,
  student_id UUID REFERENCES external_users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(faculty_eligibility_id, student_id)
);

-- 3. Enable RLS on new table
ALTER TABLE faculty_eligibility_audience ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies
-- Academic Admin can manage audience for faculty eligibility in their own institution
-- Note: 'academic_admin_assignments' matches institution_id
CREATE POLICY "Admin can manage own institution faculty audience"
ON faculty_eligibility_audience
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM faculty_eligibility fe
    JOIN academic_cycles ac ON fe.cycle_id = ac.id
    JOIN academic_admin_assignments aaa ON ac.institution_id = aaa.institution_id
    WHERE fe.id = faculty_eligibility_audience.faculty_eligibility_id
      AND aaa.auth_user_id = auth.uid()
      AND aaa.status = 'active'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM faculty_eligibility fe
    JOIN academic_cycles ac ON fe.cycle_id = ac.id
    JOIN academic_admin_assignments aaa ON ac.institution_id = aaa.institution_id
    WHERE fe.id = faculty_eligibility_audience.faculty_eligibility_id
      AND aaa.auth_user_id = auth.uid()
      AND aaa.status = 'active'
  )
);
