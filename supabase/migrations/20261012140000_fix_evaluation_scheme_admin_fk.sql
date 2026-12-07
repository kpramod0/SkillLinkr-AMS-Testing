-- Fix invalid external_users FK on academic_evaluation_schemes created_by_admin_id
-- Admins are in auth.users and academic_admin_assignments, not external_users
ALTER TABLE academic_evaluation_schemes 
DROP CONSTRAINT IF EXISTS academic_evaluation_schemes_created_by_admin_id_fkey;

ALTER TABLE academic_evaluation_schemes 
ALTER COLUMN created_by_admin_id DROP NOT NULL;
