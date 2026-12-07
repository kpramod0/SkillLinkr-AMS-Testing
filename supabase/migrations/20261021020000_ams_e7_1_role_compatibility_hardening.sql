-- ====================================================================
-- PHASE E7.1 HARDENING: ROLE COMPATIBILITY & HISTORICAL PRESERVATION
-- ====================================================================

-- 1. Ensure all legitimate E7 roles + E7.1 branch admin roles are valid
ALTER TABLE institution_role_assignments
  DROP CONSTRAINT IF EXISTS institution_role_assignments_role_check;

ALTER TABLE institution_role_assignments
  ADD CONSTRAINT institution_role_assignments_role_check
  CHECK (role IN (
    'SUPER_ADMIN',
    'SUPER_ACADEMIC_ADMIN',
    'ACADEMIC_ADMIN',
    'BRANCH_ADMIN',
    'HOD',
    'PROGRAM_COORDINATOR',
    'PROJECT_COORDINATOR',
    'EXAMINATION_AUTHORITY',
    'ACADEMIC_AUDITOR',
    'READ_ONLY_OBSERVER'
  ));
