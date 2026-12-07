
-- ====================================================================
-- PHASE E3: UNIVERSITY-READY OFFICIAL RESULT COMPOSITION ENGINE
-- MIGRATION: 20261018010000_ams_phase_e3_result_composition.sql
-- ====================================================================

CREATE TABLE IF NOT EXISTS evaluation_result_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id UUID NOT NULL REFERENCES institutions(id),
    cycle_id UUID NOT NULL REFERENCES academic_cycles(id),
    project_id UUID NOT NULL REFERENCES academic_project_allocations(id),
    policy_version_id UUID NOT NULL REFERENCES evaluation_policy_versions(id),
    roster_version_id UUID NOT NULL REFERENCES academic_project_rosters(id),
    version_number INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'PROVISIONAL' CHECK (status IN ('PROVISIONAL', 'READY_FOR_REVIEW', 'BLOCKED', 'INCOMPLETE')),
    maximum_marks NUMERIC(10, 4) NOT NULL,
    raw_total NUMERIC(10, 4),
    normalized_percentage NUMERIC(10, 4),
    source_fingerprint TEXT NOT NULL,
    calculated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    calculated_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uq_result_version_project_version UNIQUE (project_id, version_number),
    CONSTRAINT uq_result_version_project_fingerprint UNIQUE (project_id, source_fingerprint)
);

CREATE TABLE IF NOT EXISTS evaluation_result_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    result_version_id UUID NOT NULL REFERENCES evaluation_result_versions(id) ON DELETE RESTRICT,
    component_id UUID NOT NULL REFERENCES evaluation_policy_components(id),
    component_type TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('SUPERVISOR', 'EVALUATOR_SUBMISSION')),
    source_record_id UUID NOT NULL,
    maximum_contribution NUMERIC(10, 4) NOT NULL,
    source_roster_version_id UUID NOT NULL REFERENCES academic_project_rosters(id),
    raw_score NUMERIC(10, 4),
    rubric_maximum NUMERIC(10, 4),
    normalized_contribution NUMERIC(10, 4),
    source_status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uq_result_component_version UNIQUE (result_version_id, component_id)
);

CREATE TABLE IF NOT EXISTS evaluation_result_students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    result_version_id UUID NOT NULL REFERENCES evaluation_result_versions(id) ON DELETE RESTRICT,
    roster_member_id UUID NOT NULL REFERENCES academic_project_roster_members(id),
    student_id UUID NOT NULL REFERENCES external_users(id),
    result_status TEXT NOT NULL CHECK (result_status IN ('CALCULATED', 'ABSENT', 'WITHHELD', 'INCOMPLETE', 'BLOCKED')),
    raw_total NUMERIC(10, 4),
    maximum_marks NUMERIC(10, 4) NOT NULL,
    normalized_percentage NUMERIC(10, 4),
    rounded_total NUMERIC(10, 4),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uq_result_student_member UNIQUE (result_version_id, roster_member_id)
);

CREATE TABLE IF NOT EXISTS evaluation_result_student_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    result_student_id UUID NOT NULL REFERENCES evaluation_result_students(id) ON DELETE RESTRICT,
    component_id UUID NOT NULL REFERENCES evaluation_policy_components(id),
    component_type TEXT NOT NULL,
    component_status TEXT NOT NULL CHECK (component_status IN ('PRESENT', 'ABSENT', 'WITHHELD', 'SUBMITTED', 'MISSING')),
    normalized_contribution NUMERIC(10, 4),
    maximum_contribution NUMERIC(10, 4) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uq_result_student_component UNIQUE (result_student_id, component_id)
);

-- Indices for rapid querying
CREATE INDEX IF NOT EXISTS idx_eval_result_versions_project ON evaluation_result_versions(project_id);
CREATE INDEX IF NOT EXISTS idx_eval_result_versions_institution ON evaluation_result_versions(institution_id);
CREATE INDEX IF NOT EXISTS idx_eval_result_components_result ON evaluation_result_components(result_version_id);
CREATE INDEX IF NOT EXISTS idx_eval_result_students_result ON evaluation_result_students(result_version_id);
CREATE INDEX IF NOT EXISTS idx_eval_result_student_components_student ON evaluation_result_student_components(result_student_id);

-- Immutability enforcement trigger function
CREATE OR REPLACE FUNCTION trg_prevent_result_mutation()
RETURNS TRIGGER AS '
BEGIN
    RAISE EXCEPTION ''ACADEMIC_INTEGRITY_VIOLATION: Result records are strictly immutable and cannot be updated or deleted'';
END;
' LANGUAGE plpgsql;

-- Immutability triggers
DROP TRIGGER IF EXISTS trg_immutability_result_versions ON evaluation_result_versions;
CREATE TRIGGER trg_immutability_result_versions
    BEFORE UPDATE OR DELETE ON evaluation_result_versions
    FOR EACH ROW EXECUTE FUNCTION trg_prevent_result_mutation();

DROP TRIGGER IF EXISTS trg_immutability_result_components ON evaluation_result_components;
CREATE TRIGGER trg_immutability_result_components
    BEFORE UPDATE OR DELETE ON evaluation_result_components
    FOR EACH ROW EXECUTE FUNCTION trg_prevent_result_mutation();

DROP TRIGGER IF EXISTS trg_immutability_result_students ON evaluation_result_students;
CREATE TRIGGER trg_immutability_result_students
    BEFORE UPDATE OR DELETE ON evaluation_result_students
    FOR EACH ROW EXECUTE FUNCTION trg_prevent_result_mutation();

DROP TRIGGER IF EXISTS trg_immutability_result_student_components ON evaluation_result_student_components;
CREATE TRIGGER trg_immutability_result_student_components
    BEFORE UPDATE OR DELETE ON evaluation_result_student_components
    FOR EACH ROW EXECUTE FUNCTION trg_prevent_result_mutation();

-- RLS setup
ALTER TABLE evaluation_result_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_result_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_result_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_result_student_components ENABLE ROW LEVEL SECURITY;

-- Grant permissions to authenticated and service_role
GRANT SELECT ON evaluation_result_versions TO authenticated;
GRANT SELECT ON evaluation_result_components TO authenticated;
GRANT SELECT ON evaluation_result_students TO authenticated;
GRANT SELECT ON evaluation_result_student_components TO authenticated;

GRANT ALL ON evaluation_result_versions TO service_role;
GRANT ALL ON evaluation_result_components TO service_role;
GRANT ALL ON evaluation_result_students TO service_role;
GRANT ALL ON evaluation_result_student_components TO service_role;
