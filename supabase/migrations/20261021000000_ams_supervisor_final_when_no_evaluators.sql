-- Migration: Allow NOT_ASSIGNED in evaluation_result_student_components
-- Description: When Admin has not appointed evaluators, supervisor evaluation is considered final,
-- and unassigned evaluator components have component_status = 'NOT_ASSIGNED'.

ALTER TABLE evaluation_result_student_components 
  DROP CONSTRAINT IF EXISTS evaluation_result_student_components_component_status_check;

ALTER TABLE evaluation_result_student_components 
  ADD CONSTRAINT evaluation_result_student_components_component_status_check 
  CHECK (component_status IN ('PRESENT', 'ABSENT', 'WITHHELD', 'SUBMITTED', 'MISSING', 'NOT_ASSIGNED'));
