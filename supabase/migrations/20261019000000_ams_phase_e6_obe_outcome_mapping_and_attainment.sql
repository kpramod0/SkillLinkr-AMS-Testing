-- ====================================================================
-- SKILLLINKR AMS — PHASE E6: OBE OUTCOME MAPPING & ATTAINMENT ANALYTICS
-- ====================================================================

-- 1. Academic Programs Canonical Entity
CREATE TABLE IF NOT EXISTS academic_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  department TEXT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(institution_id, code)
);

CREATE INDEX IF NOT EXISTS idx_academic_programs_inst ON academic_programs(institution_id);

-- 2. OBE Frameworks & Versions
CREATE TABLE IF NOT EXISTS obe_frameworks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  program_id UUID NOT NULL REFERENCES academic_programs(id) ON DELETE RESTRICT,
  regulation_identifier TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(institution_id, program_id, regulation_identifier)
);

CREATE TABLE IF NOT EXISTS obe_framework_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_id UUID NOT NULL REFERENCES obe_frameworks(id) ON DELETE RESTRICT,
  version_number INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'LOCKED', 'ARCHIVED')),
  effective_from TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(framework_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_obe_framework_versions_fw ON obe_framework_versions(framework_id);

-- 3. Correlation Scales
CREATE TABLE IF NOT EXISTS obe_correlation_scales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE CASCADE,
  value INT NOT NULL,
  label TEXT NOT NULL,
  numeric_weight NUMERIC NOT NULL,
  UNIQUE(framework_version_id, value)
);

-- 4. Outcomes: CO, PO, PSO
CREATE TABLE IF NOT EXISTS course_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE CASCADE,
  module_id UUID REFERENCES academic_modules(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  display_order INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(framework_version_id, code)
);

CREATE TABLE IF NOT EXISTS program_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  display_order INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(framework_version_id, code)
);

CREATE TABLE IF NOT EXISTS program_specific_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  display_order INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(framework_version_id, code)
);

-- 5. Mappings
CREATE TABLE IF NOT EXISTS obe_criterion_co_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE CASCADE,
  policy_version_id UUID REFERENCES evaluation_policy_versions(id) ON DELETE RESTRICT,
  component_id UUID REFERENCES evaluation_policy_components(id) ON DELETE RESTRICT,
  rubric_version_id UUID,
  criterion_id UUID NOT NULL,
  course_outcome_id UUID NOT NULL REFERENCES course_outcomes(id) ON DELETE RESTRICT,
  mapping_weight NUMERIC NOT NULL CHECK (mapping_weight > 0 AND mapping_weight <= 1.0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(framework_version_id, criterion_id, course_outcome_id)
);

CREATE INDEX IF NOT EXISTS idx_obe_crit_co_map_fw ON obe_criterion_co_mappings(framework_version_id);

CREATE TABLE IF NOT EXISTS obe_co_po_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE CASCADE,
  course_outcome_id UUID NOT NULL REFERENCES course_outcomes(id) ON DELETE RESTRICT,
  program_outcome_id UUID NOT NULL REFERENCES program_outcomes(id) ON DELETE RESTRICT,
  mapping_strength INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(framework_version_id, course_outcome_id, program_outcome_id)
);

CREATE TABLE IF NOT EXISTS obe_co_pso_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE CASCADE,
  course_outcome_id UUID NOT NULL REFERENCES course_outcomes(id) ON DELETE RESTRICT,
  program_specific_outcome_id UUID NOT NULL REFERENCES program_specific_outcomes(id) ON DELETE RESTRICT,
  mapping_strength INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(framework_version_id, course_outcome_id, program_specific_outcome_id)
);

-- 6. Attainment Methodology & Configuration
CREATE TABLE IF NOT EXISTS obe_attainment_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  program_id UUID NOT NULL REFERENCES academic_programs(id) ON DELETE RESTRICT,
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE RESTRICT,
  version_number INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'LOCKED', 'ARCHIVED')),
  source_gate TEXT NOT NULL DEFAULT 'FINALIZED' CHECK (source_gate IN ('FINALIZED', 'PUBLISHED')),
  direct_method TEXT NOT NULL DEFAULT 'AVERAGE_SCORE_PERCENTAGE' CHECK (direct_method IN ('AVERAGE_SCORE_PERCENTAGE', 'STUDENT_TARGET_RATE')),
  student_target_percentage NUMERIC DEFAULT 60.0,
  non_numeric_student_handling TEXT NOT NULL DEFAULT 'EXCLUDE_FROM_DENOMINATOR' CHECK (non_numeric_student_handling IN ('EXCLUDE_FROM_DENOMINATOR', 'COUNT_AS_NOT_ATTAINED')),
  po_aggregation_method TEXT NOT NULL DEFAULT 'WEIGHTED_AVERAGE_BY_MAPPING_STRENGTH' CHECK (po_aggregation_method IN ('WEIGHTED_AVERAGE_BY_MAPPING_STRENGTH')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(framework_version_id, version_number)
);

CREATE TABLE IF NOT EXISTS obe_attainment_level_bands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attainment_config_id UUID NOT NULL REFERENCES obe_attainment_configs(id) ON DELETE CASCADE,
  level_code TEXT NOT NULL,
  label TEXT NOT NULL,
  minimum_value NUMERIC NOT NULL,
  display_order INT NOT NULL DEFAULT 1,
  UNIQUE(attainment_config_id, level_code)
);

CREATE TABLE IF NOT EXISTS obe_outcome_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attainment_config_id UUID NOT NULL REFERENCES obe_attainment_configs(id) ON DELETE CASCADE,
  outcome_type TEXT NOT NULL CHECK (outcome_type IN ('COURSE_OUTCOME', 'PROGRAM_OUTCOME', 'PROGRAM_SPECIFIC_OUTCOME')),
  outcome_id UUID NOT NULL,
  target_metric NUMERIC NOT NULL,
  UNIQUE(attainment_config_id, outcome_type, outcome_id)
);

-- 7. Attainment Runs & Result Snapshots
CREATE TABLE IF NOT EXISTS obe_attainment_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  program_id UUID NOT NULL REFERENCES academic_programs(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  framework_version_id UUID NOT NULL REFERENCES obe_framework_versions(id) ON DELETE RESTRICT,
  attainment_config_id UUID NOT NULL REFERENCES obe_attainment_configs(id) ON DELETE RESTRICT,
  run_version INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'CALCULATED' CHECK (status IN ('CALCULATED', 'LOCKED', 'SUPERSEDED')),
  source_gate TEXT NOT NULL CHECK (source_gate IN ('FINALIZED', 'PUBLISHED')),
  source_fingerprint TEXT NOT NULL,
  calculated_by UUID,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(institution_id, program_id, cycle_id, framework_version_id, attainment_config_id, run_version)
);

CREATE INDEX IF NOT EXISTS idx_obe_runs_lookup ON obe_attainment_runs(institution_id, program_id, cycle_id, run_version);

CREATE TABLE IF NOT EXISTS obe_student_co_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attainment_run_id UUID NOT NULL REFERENCES obe_attainment_runs(id) ON DELETE CASCADE,
  roster_member_id UUID NOT NULL,
  course_outcome_id UUID NOT NULL REFERENCES course_outcomes(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('CALCULATED', 'ABSENT', 'WITHHELD', 'INCOMPLETE', 'EXCLUDED')),
  numeric_score_percentage NUMERIC,
  attained BOOLEAN,
  UNIQUE(attainment_run_id, roster_member_id, course_outcome_id)
);

CREATE TABLE IF NOT EXISTS obe_co_attainment_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attainment_run_id UUID NOT NULL REFERENCES obe_attainment_runs(id) ON DELETE CASCADE,
  course_outcome_id UUID NOT NULL REFERENCES course_outcomes(id) ON DELETE RESTRICT,
  eligible_student_count INT NOT NULL,
  included_student_count INT NOT NULL,
  excluded_student_count INT NOT NULL,
  direct_metric NUMERIC NOT NULL,
  attainment_level TEXT NOT NULL,
  target_metric NUMERIC,
  target_met BOOLEAN,
  gap NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(attainment_run_id, course_outcome_id)
);

CREATE TABLE IF NOT EXISTS obe_po_attainment_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attainment_run_id UUID NOT NULL REFERENCES obe_attainment_runs(id) ON DELETE CASCADE,
  program_outcome_id UUID NOT NULL REFERENCES program_outcomes(id) ON DELETE RESTRICT,
  attainment_metric NUMERIC NOT NULL,
  attainment_level TEXT NOT NULL,
  target_metric NUMERIC,
  target_met BOOLEAN,
  gap NUMERIC,
  contributing_cos JSONB,
  UNIQUE(attainment_run_id, program_outcome_id)
);

CREATE TABLE IF NOT EXISTS obe_pso_attainment_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attainment_run_id UUID NOT NULL REFERENCES obe_attainment_runs(id) ON DELETE CASCADE,
  program_specific_outcome_id UUID NOT NULL REFERENCES program_specific_outcomes(id) ON DELETE RESTRICT,
  attainment_metric NUMERIC NOT NULL,
  attainment_level TEXT NOT NULL,
  target_metric NUMERIC,
  target_met BOOLEAN,
  gap NUMERIC,
  contributing_cos JSONB,
  UNIQUE(attainment_run_id, program_specific_outcome_id)
);

-- 8. Continuous Improvement Actions
CREATE TABLE IF NOT EXISTS obe_improvement_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  program_id UUID NOT NULL REFERENCES academic_programs(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  attainment_run_id UUID NOT NULL REFERENCES obe_attainment_runs(id) ON DELETE RESTRICT,
  outcome_type TEXT NOT NULL CHECK (outcome_type IN ('COURSE_OUTCOME', 'PROGRAM_OUTCOME', 'PROGRAM_SPECIFIC_OUTCOME')),
  outcome_id UUID NOT NULL,
  gap_summary TEXT NOT NULL,
  action_description TEXT NOT NULL,
  owner_text TEXT,
  target_date TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  completion_notes TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 9. Immutability Triggers
CREATE OR REPLACE FUNCTION fn_obe_framework_immutability()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT;
BEGIN
  IF TG_TABLE_NAME = 'obe_correlation_scales' OR TG_TABLE_NAME = 'course_outcomes' 
     OR TG_TABLE_NAME = 'program_outcomes' OR TG_TABLE_NAME = 'program_specific_outcomes'
     OR TG_TABLE_NAME = 'obe_criterion_co_mappings' OR TG_TABLE_NAME = 'obe_co_po_mappings'
     OR TG_TABLE_NAME = 'obe_co_pso_mappings' THEN
    SELECT status INTO v_status FROM obe_framework_versions WHERE id = COALESCE(OLD.framework_version_id, NEW.framework_version_id);
    IF v_status IN ('LOCKED', 'ARCHIVED') THEN
      RAISE EXCEPTION 'OBE_FRAMEWORK_LOCKED: Cannot modify outcomes or mappings of a locked/archived framework version';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_obe_scales_immutability ON obe_correlation_scales;
CREATE TRIGGER trg_obe_scales_immutability
BEFORE INSERT OR UPDATE OR DELETE ON obe_correlation_scales
FOR EACH ROW EXECUTE FUNCTION fn_obe_framework_immutability();

DROP TRIGGER IF EXISTS trg_obe_co_immutability ON course_outcomes;
CREATE TRIGGER trg_obe_co_immutability
BEFORE INSERT OR UPDATE OR DELETE ON course_outcomes
FOR EACH ROW EXECUTE FUNCTION fn_obe_framework_immutability();

DROP TRIGGER IF EXISTS trg_obe_po_immutability ON program_outcomes;
CREATE TRIGGER trg_obe_po_immutability
BEFORE INSERT OR UPDATE OR DELETE ON program_outcomes
FOR EACH ROW EXECUTE FUNCTION fn_obe_framework_immutability();

DROP TRIGGER IF EXISTS trg_obe_pso_immutability ON program_specific_outcomes;
CREATE TRIGGER trg_obe_pso_immutability
BEFORE INSERT OR UPDATE OR DELETE ON program_specific_outcomes
FOR EACH ROW EXECUTE FUNCTION fn_obe_framework_immutability();

DROP TRIGGER IF EXISTS trg_obe_crit_co_immutability ON obe_criterion_co_mappings;
CREATE TRIGGER trg_obe_crit_co_immutability
BEFORE INSERT OR UPDATE OR DELETE ON obe_criterion_co_mappings
FOR EACH ROW EXECUTE FUNCTION fn_obe_framework_immutability();

DROP TRIGGER IF EXISTS trg_obe_co_po_immutability ON obe_co_po_mappings;
CREATE TRIGGER trg_obe_co_po_immutability
BEFORE INSERT OR UPDATE OR DELETE ON obe_co_po_mappings
FOR EACH ROW EXECUTE FUNCTION fn_obe_framework_immutability();

DROP TRIGGER IF EXISTS trg_obe_co_pso_immutability ON obe_co_pso_mappings;
CREATE TRIGGER trg_obe_co_pso_immutability
BEFORE INSERT OR UPDATE OR DELETE ON obe_co_pso_mappings
FOR EACH ROW EXECUTE FUNCTION fn_obe_framework_immutability();

CREATE OR REPLACE FUNCTION fn_obe_run_immutability()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT;
BEGIN
  SELECT status INTO v_status FROM obe_attainment_runs WHERE id = COALESCE(OLD.attainment_run_id, NEW.attainment_run_id);
  IF v_status = 'LOCKED' THEN
    RAISE EXCEPTION 'ATTAINMENT_RUN_LOCKED: Cannot modify locked attainment run results';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_obe_stu_co_immutability ON obe_student_co_results;
CREATE TRIGGER trg_obe_stu_co_immutability
BEFORE INSERT OR UPDATE OR DELETE ON obe_student_co_results
FOR EACH ROW EXECUTE FUNCTION fn_obe_run_immutability();

DROP TRIGGER IF EXISTS trg_obe_co_att_immutability ON obe_co_attainment_results;
CREATE TRIGGER trg_obe_co_att_immutability
BEFORE INSERT OR UPDATE OR DELETE ON obe_co_attainment_results
FOR EACH ROW EXECUTE FUNCTION fn_obe_run_immutability();

DROP TRIGGER IF EXISTS trg_obe_po_att_immutability ON obe_po_attainment_results;
CREATE TRIGGER trg_obe_po_att_immutability
BEFORE INSERT OR UPDATE OR DELETE ON obe_po_attainment_results
FOR EACH ROW EXECUTE FUNCTION fn_obe_run_immutability();

DROP TRIGGER IF EXISTS trg_obe_pso_att_immutability ON obe_pso_attainment_results;
CREATE TRIGGER trg_obe_pso_att_immutability
BEFORE INSERT OR UPDATE OR DELETE ON obe_pso_attainment_results
FOR EACH ROW EXECUTE FUNCTION fn_obe_run_immutability();
