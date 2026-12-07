-- ====================================================================
-- PHASE E7.1: UNIVERSITY BRANCH ISOLATION & DELEGATED ADMINISTRATION
-- ====================================================================

-- 1. Extend institution_role_assignments with SUPER_ACADEMIC_ADMIN and BRANCH_ADMIN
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
    'EXAMINATION_AUTHORITY'
  ));

-- 2. Add allowed_modules and user_visibility_mode to institution_role_assignments
ALTER TABLE institution_role_assignments
  ADD COLUMN IF NOT EXISTS allowed_modules text[],
  ADD COLUMN IF NOT EXISTS user_visibility_mode text DEFAULT 'OWN_BRANCH';

ALTER TABLE institution_role_assignments
  DROP CONSTRAINT IF EXISTS chk_user_visibility_mode;

ALTER TABLE institution_role_assignments
  ADD CONSTRAINT chk_user_visibility_mode
  CHECK (user_visibility_mode IN ('OWN_BRANCH', 'ALL_UNIVERSITY'));

-- 3. Add durable branch/program scope to academic_cycles
ALTER TABLE academic_cycles
  ADD COLUMN IF NOT EXISTS program_id uuid REFERENCES academic_programs(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_academic_cycles_program_id
  ON academic_cycles(program_id);

CREATE INDEX IF NOT EXISTS idx_academic_cycles_inst_prog
  ON academic_cycles(institution_id, program_id);

-- 4. Ensure KIIT Super Academic Admin role assignment exists
INSERT INTO institution_role_assignments (
  id,
  institution_id,
  user_id,
  role,
  status,
  user_visibility_mode,
  allowed_modules,
  created_at,
  updated_at
)
VALUES (
  'e7100000-0000-0000-0000-000000000001',
  '11111111-1111-1111-1111-111111111111',
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'SUPER_ACADEMIC_ADMIN',
  'ACTIVE',
  'ALL_UNIVERSITY',
  ARRAY[
    'ACADEMIC_USERS',
    'VERIFICATION_ELIGIBILITY',
    'FACULTY_CAPACITY',
    'ACADEMIC_CYCLES',
    'PROJECTS',
    'SUPERVISORS',
    'EVALUATIONS',
    'RESULTS',
    'OBE',
    'REPORTS'
  ],
  NOW(),
  NOW()
)
ON CONFLICT (id) DO UPDATE SET
  role = 'SUPER_ACADEMIC_ADMIN',
  status = 'ACTIVE',
  user_visibility_mode = 'ALL_UNIVERSITY',
  updated_at = NOW();

-- 5. Backfill existing KIIT cycles to default CSE program if currently null
UPDATE academic_cycles
SET program_id = '1b1069ea-249f-46d4-a288-12e15ae5ae1c'
WHERE program_id IS NULL AND institution_id = '11111111-1111-1111-1111-111111111111';

-- 6. Ensure canonical IT and ECE branch programs exist for KIIT
INSERT INTO academic_programs (id, institution_id, department, code, name)
VALUES 
  ('2b2069ea-249f-46d4-a288-12e15ae5ae2d', '11111111-1111-1111-1111-111111111111', 'Information Technology', 'BTECH-IT', 'Bachelor of Technology in Information Technology'),
  ('3c3069ea-249f-46d4-a288-12e15ae5ae3e', '11111111-1111-1111-1111-111111111111', 'Electronics & Telecommunication Engineering', 'BTECH-ECE', 'Bachelor of Technology in Electronics and Telecommunication Engineering')
ON CONFLICT (id) DO NOTHING;

-- 7. Unique constraint on (institution_id, user_id, role)
CREATE UNIQUE INDEX IF NOT EXISTS idx_inst_role_assignments_unique_user_role 
ON institution_role_assignments (institution_id, user_id, role);
