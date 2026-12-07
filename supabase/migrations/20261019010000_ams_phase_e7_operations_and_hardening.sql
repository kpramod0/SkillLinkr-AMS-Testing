-- ====================================================================
-- SKILLLINKR AMS — PHASE E7: UNIVERSITY OPERATIONS, ROLE GOVERNANCE
-- & INSTITUTIONAL HARDENING
-- ====================================================================

-- 1. Institutional Delegated Roles
CREATE TABLE IF NOT EXISTS institution_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'SUPER_ADMIN',
    'ACADEMIC_ADMIN',
    'HOD',
    'PROGRAM_COORDINATOR',
    'PROJECT_COORDINATOR',
    'EXAMINATION_AUTHORITY'
  )),
  department TEXT,
  program_id UUID REFERENCES academic_programs(id) ON DELETE RESTRICT,
  cycle_id UUID REFERENCES academic_cycles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  assigned_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_role_validity_window CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from)
);

CREATE INDEX IF NOT EXISTS idx_inst_role_assignments_inst_user ON institution_role_assignments(institution_id, user_id);
CREATE INDEX IF NOT EXISTS idx_inst_role_assignments_status ON institution_role_assignments(status);
CREATE INDEX IF NOT EXISTS idx_inst_role_assignments_role ON institution_role_assignments(role);
CREATE INDEX IF NOT EXISTS idx_inst_role_assignments_dept ON institution_role_assignments(department);
CREATE INDEX IF NOT EXISTS idx_inst_role_assignments_prog ON institution_role_assignments(program_id);
CREATE INDEX IF NOT EXISTS idx_inst_role_assignments_cycle ON institution_role_assignments(cycle_id);

-- 2. Institution Governance Settings
CREATE TABLE IF NOT EXISTS institution_governance_settings (
  institution_id UUID PRIMARY KEY REFERENCES institutions(id) ON DELETE RESTRICT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  publisher_must_differ_from_finalizer BOOLEAN NOT NULL DEFAULT false,
  prevent_evaluator_self_finalization BOOLEAN NOT NULL DEFAULT false,
  publication_enabled BOOLEAN NOT NULL DEFAULT true,
  academic_labels JSONB NOT NULL DEFAULT '{}'::jsonb,
  retention_policy_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 3. Communication Outbox (Reliable transactional notifications)
CREATE TABLE IF NOT EXISTS communication_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT,
  related_entity_type TEXT,
  related_entity_id UUID,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED')),
  attempt_count INT NOT NULL DEFAULT 0,
  last_error TEXT,
  idempotency_key TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_comm_outbox_inst_status ON communication_outbox(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_comm_outbox_event ON communication_outbox(event_type);

-- 4. Integration Clients & Audits
CREATE TABLE IF NOT EXISTS integration_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  client_name TEXT NOT NULL,
  client_id TEXT UNIQUE NOT NULL,
  client_secret_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED')),
  scopes TEXT[] NOT NULL DEFAULT '{}',
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_integration_clients_inst ON integration_clients(institution_id);
CREATE INDEX IF NOT EXISTS idx_integration_clients_client_id ON integration_clients(client_id);

CREATE TABLE IF NOT EXISTS integration_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id TEXT NOT NULL,
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  scope TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  status_code INT NOT NULL,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_integration_audit_inst_created ON integration_audit_logs(institution_id, created_at DESC);

-- 5. Data Retention Classifications
CREATE TABLE IF NOT EXISTS data_retention_classifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  classification_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  retention_period_years INT NOT NULL DEFAULT 5,
  is_immutable BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Seed Standard Classifications
INSERT INTO data_retention_classifications (classification_code, name, description, retention_period_years, is_immutable)
VALUES
  ('AUTH_IDENTITY', 'Authentication Identity Records', 'System administrative credentials, OTP audits and login sessions', 3, false),
  ('PROFILE_DIRECTORY', 'Profile Directory Data', 'Faculty, student, and evaluator master directory profiles', 7, false),
  ('ACADEMIC_PROJECT', 'Academic Project Lifecycle', 'Project charters, rosters, milestones, and supervision logs', 10, true),
  ('EVALUATION_RECORD', 'Evaluation Records & Rubrics', 'Evaluator score submissions, panels, and schedule history', 10, true),
  ('OFFICIAL_RESULT', 'Official Academic Results', 'Finalized institutional marks, published results and transcripts', 50, true),
  ('OBE_EVIDENCE', 'OBE Framework & Attainment', 'Outcome taxonomies, mappings, attainment versions and gap actions', 10, true),
  ('AUDIT_LOG', 'Governance Audit Trail', 'Immutable institutional activity logs and authority snapshots', 15, true),
  ('TEMPORARY_OPERATIONAL_DATA', 'Temporary Operational Data', 'Transient export batches and staging import previews', 1, false)
ON CONFLICT (classification_code) DO NOTHING;

-- 6. Bulk Operation Records
CREATE TABLE IF NOT EXISTS bulk_operation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  operation_type TEXT NOT NULL,
  actor_id UUID NOT NULL,
  total_rows INT NOT NULL,
  success_count INT NOT NULL,
  failure_count INT NOT NULL,
  file_metadata JSONB DEFAULT '{}'::jsonb,
  summary JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_bulk_operation_inst ON bulk_operation_records(institution_id, created_at DESC);

-- 7. Audit Logging Enhancements & Immutability Trigger
ALTER TABLE academic_audit_events
ADD COLUMN IF NOT EXISTS institution_id UUID REFERENCES institutions(id);

CREATE INDEX IF NOT EXISTS idx_academic_audit_events_inst_time ON academic_audit_events(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_academic_audit_events_action ON academic_audit_events(action);

CREATE OR REPLACE FUNCTION trg_block_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_RECORD_IMMUTABLE: Audit trail records are append-only and cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_events_immutability ON academic_audit_events;
CREATE TRIGGER trg_audit_events_immutability
BEFORE UPDATE OR DELETE ON academic_audit_events
FOR EACH ROW EXECUTE FUNCTION trg_block_audit_mutation();

DROP TRIGGER IF EXISTS trg_integration_audit_immutability ON integration_audit_logs;
CREATE TRIGGER trg_integration_audit_immutability
BEFORE UPDATE OR DELETE ON integration_audit_logs
FOR EACH ROW EXECUTE FUNCTION trg_block_audit_mutation();
