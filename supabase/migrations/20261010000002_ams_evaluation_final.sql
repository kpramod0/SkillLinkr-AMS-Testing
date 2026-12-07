-- Drop the single-scheme-per-cycle constraint to allow versioning
ALTER TABLE academic_evaluation_schemes DROP CONSTRAINT IF EXISTS academic_evaluation_schemes_cycle_id_key;

-- Add version tracking
ALTER TABLE academic_evaluation_schemes ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

-- Add audience to evaluations (replaces old Admin publication workflow)
ALTER TABLE academic_project_evaluations ADD COLUMN IF NOT EXISTS audience TEXT DEFAULT 'private' CHECK (audience IN ('private', 'students', 'ams', 'both'));

-- Add audience to trigger immutability so it can't be changed after submission
CREATE OR REPLACE FUNCTION trg_enforce_eval_immutability()
RETURNS TRIGGER AS $$
DECLARE
    v_status TEXT;
    v_eval_id UUID;
    v_student_eval_id UUID;
BEGIN
    IF TG_TABLE_NAME = 'academic_project_evaluations' THEN
        IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.status = 'submitted' THEN
            RAISE EXCEPTION 'EVALUATION_IMMUTABLE';
        END IF;
    ELSIF TG_TABLE_NAME = 'academic_student_evaluations' THEN
        v_eval_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.project_evaluation_id ELSE OLD.project_evaluation_id END;
        SELECT status INTO v_status FROM academic_project_evaluations WHERE id = v_eval_id;
        IF v_status = 'submitted' THEN
            RAISE EXCEPTION 'EVALUATION_IMMUTABLE';
        END IF;
    ELSIF TG_TABLE_NAME = 'academic_student_evaluation_scores' THEN
        v_student_eval_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.student_evaluation_id ELSE OLD.student_evaluation_id END;
        SELECT pe.status INTO v_status
        FROM academic_student_evaluations se
        JOIN academic_project_evaluations pe ON pe.id = se.project_evaluation_id
        WHERE se.id = v_student_eval_id;
        IF v_status = 'submitted' THEN
            RAISE EXCEPTION 'EVALUATION_IMMUTABLE';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Make sure scheme becomes immutable if any draft is created
CREATE OR REPLACE FUNCTION trg_lock_scheme_on_use()
RETURNS TRIGGER AS $$
DECLARE
    v_in_use BOOLEAN;
BEGIN
    SELECT EXISTS(
        SELECT 1 FROM academic_project_evaluations WHERE scheme_id = OLD.id
    ) INTO v_in_use;
    
    IF v_in_use THEN
        RAISE EXCEPTION 'SCHEME_LOCKED_IN_USE';
    END IF;
    
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER lock_scheme_update
BEFORE UPDATE ON academic_evaluation_schemes
FOR EACH ROW EXECUTE FUNCTION trg_lock_scheme_on_use();

CREATE OR REPLACE TRIGGER lock_scheme_delete
BEFORE DELETE ON academic_evaluation_schemes
FOR EACH ROW EXECUTE FUNCTION trg_lock_scheme_on_use();

CREATE OR REPLACE FUNCTION trg_lock_criteria_on_use()
RETURNS TRIGGER AS $$
DECLARE
    v_scheme_id UUID;
BEGIN
    v_scheme_id := OLD.scheme_id;
    IF (SELECT EXISTS(SELECT 1 FROM academic_project_evaluations WHERE scheme_id = v_scheme_id)) THEN
        RAISE EXCEPTION 'SCHEME_LOCKED_IN_USE';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER lock_criteria_update
BEFORE UPDATE OR DELETE ON academic_evaluation_criteria
FOR EACH ROW EXECUTE FUNCTION trg_lock_criteria_on_use();
