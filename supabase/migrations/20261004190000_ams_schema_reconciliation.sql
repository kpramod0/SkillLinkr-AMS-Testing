-- Migration: Reconcile AMS Schema with Product Model
-- 1. Add missing columns to academic_cycles
ALTER TABLE academic_cycles ADD COLUMN IF NOT EXISTS academic_module_id UUID REFERENCES academic_modules(id);
ALTER TABLE academic_cycles ADD COLUMN IF NOT EXISTS academic_period_id UUID REFERENCES academic_periods(id);
ALTER TABLE academic_cycles ADD COLUMN IF NOT EXISTS participation_mode TEXT;
ALTER TABLE academic_cycles ADD COLUMN IF NOT EXISTS allowed_domains TEXT[];
ALTER TABLE academic_cycles ADD COLUMN IF NOT EXISTS min_team_size INTEGER;
ALTER TABLE academic_cycles ADD COLUMN IF NOT EXISTS max_team_size INTEGER;
ALTER TABLE academic_cycles ADD COLUMN IF NOT EXISTS formation_deadline TIMESTAMPTZ;
ALTER TABLE academic_cycles ADD COLUMN IF NOT EXISTS request_deadline TIMESTAMPTZ;

-- Backfill module and period IDs to existing cycles
UPDATE academic_cycles c
SET 
  academic_module_id = m.id
FROM academic_modules m
WHERE m.cycle_id = c.id;

UPDATE academic_cycles c
SET 
  academic_period_id = p.id
FROM academic_periods p
JOIN academic_modules m ON p.module_id = m.id
WHERE m.cycle_id = c.id;

-- Now drop cycle_id from modules and module_id from periods?
-- "Do not immediately drop existing relationship columns/tables... wait until fully verified."
-- So we keep cycle_id and module_id for now, just in case.

-- 2. Add missing columns to academic_student_eligibility
ALTER TABLE academic_student_eligibility ADD COLUMN IF NOT EXISTS allowed_domains TEXT[];
ALTER TABLE academic_student_eligibility ADD COLUMN IF NOT EXISTS is_all_domains BOOLEAN DEFAULT false;
ALTER TABLE academic_student_eligibility ADD COLUMN IF NOT EXISTS restricted_faculty_ids UUID[];

-- 3. Faculty Capacity and Audience
-- The user asked to reconcile Faculty Capacity tables/model. 
-- faculty_eligibility currently only has max_capacity.
-- We can add capacity_mode, max_groups, min_students_per_group, max_students_per_group, max_total_students.
ALTER TABLE faculty_eligibility ADD COLUMN IF NOT EXISTS capacity_mode TEXT;
ALTER TABLE faculty_eligibility ADD COLUMN IF NOT EXISTS max_groups INTEGER;
ALTER TABLE faculty_eligibility ADD COLUMN IF NOT EXISTS min_students_per_group INTEGER;
ALTER TABLE faculty_eligibility ADD COLUMN IF NOT EXISTS max_students_per_group INTEGER;
ALTER TABLE faculty_eligibility ADD COLUMN IF NOT EXISTS max_total_students INTEGER;
ALTER TABLE faculty_eligibility ADD COLUMN IF NOT EXISTS is_all_domains BOOLEAN DEFAULT false;
ALTER TABLE faculty_eligibility ADD COLUMN IF NOT EXISTS allowed_domains TEXT[];
ALTER TABLE faculty_eligibility ADD COLUMN IF NOT EXISTS visibility_mode TEXT DEFAULT 'public';

-- 4. Create faculty_eligibility_audience table
CREATE TABLE IF NOT EXISTS faculty_eligibility_audience (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    faculty_eligibility_id UUID REFERENCES faculty_eligibility(id) ON DELETE CASCADE,
    student_id UUID REFERENCES external_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(faculty_eligibility_id, student_id)
);
