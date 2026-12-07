-- ==============================================================================
-- AMS ELIGIBILITY GAP CLOSURE
-- Adds missing domain capability to both student and faculty eligibility tables.
-- Uses array representation since no canonical relational domain table exists.
-- Safe defaults ensure existing rows do not accidentally gain broad permissions.
-- ==============================================================================

-- Add domain support to student eligibility
ALTER TABLE academic_student_eligibility 
ADD COLUMN allowed_domains TEXT[] DEFAULT '{}',
ADD COLUMN is_all_domains BOOLEAN NOT NULL DEFAULT false;

-- Add domain support to faculty eligibility
ALTER TABLE faculty_eligibility 
ADD COLUMN allowed_domains TEXT[] DEFAULT '{}',
ADD COLUMN is_all_domains BOOLEAN NOT NULL DEFAULT false;
