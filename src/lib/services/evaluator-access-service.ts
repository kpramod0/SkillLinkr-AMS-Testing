/**
 * Multi-Tenant Architecture Phase 7: Temporary External Evaluator Access Lifecycle & Security Engine
 */

import { supabaseAdmin } from '@/lib/supabase-admin';
import { R2StorageService, StorageActorContext } from '../infrastructure/storage/r2-storage-service';

export type EvaluatorLifecycleState = 
  | 'INVITED'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'REVOKED';

export interface EvaluatorAssignmentContext {
  assignmentId: string;
  evaluatorId: string;
  institutionId: string;
  cycleId: string;
  projectId: string;
  viewFrom: string;
  evaluationStartAt: string;
  evaluationEndAt: string;
  lifecycleStatus: EvaluatorLifecycleState;
  evaluationStatus: string;
  autoRevokeOnCompletion: boolean;
}

export class EvaluatorAccessService {
  /**
   * Evaluates current access validity for a given assignment based on wall-clock time and state
   */
  static evaluateAccessValidity(assignment: {
    viewFrom: string;
    evaluationEndAt: string;
    lifecycleStatus: EvaluatorLifecycleState;
    evaluationStatus: string;
    autoRevokeOnCompletion?: boolean;
  }): { allowed: boolean; effectiveStatus: EvaluatorLifecycleState; reason?: string } {
    const now = new Date().toISOString();

    // 1. Explicit revocation
    if (assignment.lifecycleStatus === 'REVOKED') {
      return { allowed: false, effectiveStatus: 'REVOKED', reason: 'EVALUATOR_ACCESS_REVOKED: Assignment administratively revoked.' };
    }

    // 2. Completed and revoked
    if (assignment.lifecycleStatus === 'COMPLETED' || (assignment.evaluationStatus === 'FINALIZED' && assignment.autoRevokeOnCompletion)) {
      return { allowed: false, effectiveStatus: 'COMPLETED', reason: 'EVALUATION_COMPLETED: Access automatically closed following finalization.' };
    }

    // 3. Before window opens
    if (now < assignment.viewFrom) {
      return { allowed: false, effectiveStatus: 'SCHEDULED', reason: 'WINDOW_NOT_OPEN: Evaluation viewing window has not started yet.' };
    }

    // 4. After window closes
    if (now > assignment.evaluationEndAt) {
      return { allowed: false, effectiveStatus: 'EXPIRED', reason: 'WINDOW_EXPIRED: The allotted evaluation timeframe has elapsed.' };
    }

    // 5. Active window
    const effectiveStatus: EvaluatorLifecycleState = 
      assignment.evaluationStatus === 'DRAFT' ? 'IN_PROGRESS' : 'ACTIVE';

    return { allowed: true, effectiveStatus };
  }

  /**
   * Asserts project scope: Evaluator can only access explicitly assigned projects
   */
  static async assertEvaluatorProjectScope(
    evaluatorId: string,
    projectId: string
  ): Promise<EvaluatorAssignmentContext> {
    const { data: assignment, error } = await supabaseAdmin
      .from('evaluator_assignments')
      .select('*')
      .eq('evaluator_id', evaluatorId)
      .eq('project_id', projectId)
      .maybeSingle();

    if (error || !assignment) {
      throw new Error(`EVALUATOR_UNASSIGNED_PROJECT: Evaluator '${evaluatorId}' is not assigned to project '${projectId}'`);
    }

    const validity = this.evaluateAccessValidity({
      viewFrom: assignment.view_from,
      evaluationEndAt: assignment.evaluation_end_at,
      lifecycleStatus: assignment.access_lifecycle_status as EvaluatorLifecycleState,
      evaluationStatus: assignment.evaluation_status,
      autoRevokeOnCompletion: assignment.auto_revoke_on_completion,
    });

    if (!validity.allowed) {
      throw new Error(validity.reason || 'EVALUATOR_ACCESS_DENIED');
    }

    return {
      assignmentId: assignment.id,
      evaluatorId: assignment.evaluator_id,
      institutionId: assignment.institution_id,
      cycleId: assignment.cycle_id,
      projectId: assignment.project_id,
      viewFrom: assignment.view_from,
      evaluationStartAt: assignment.evaluation_start_at,
      evaluationEndAt: assignment.evaluation_end_at,
      lifecycleStatus: validity.effectiveStatus,
      evaluationStatus: assignment.evaluation_status,
      autoRevokeOnCompletion: assignment.auto_revoke_on_completion,
    };
  }

  /**
   * Asserts Rubric Structure is Read-Only for evaluators
   */
  static assertRubricStructureReadOnly(actorRole: string): void {
    if (actorRole === 'EVALUATOR' || actorRole === 'EXTERNAL_EVALUATOR') {
      throw new Error('FORBIDDEN_MUTATE_RUBRIC_STRUCTURE: Evaluator cannot alter rubric schemes, weightages or criteria');
    }
  }

  /**
   * Asserts Evaluator Score Ownership: Can only write or alter OWN score records
   */
  static assertEvaluationScoreOwnership(
    actorEvaluatorId: string,
    evaluationRecord: { evaluator_id: string }
  ): void {
    if (evaluationRecord.evaluator_id !== actorEvaluatorId) {
      throw new Error('FORBIDDEN_CROSS_EVALUATOR_MUTATION: Evaluators cannot alter another evaluator’s marks or evaluations');
    }
  }

  /**
   * Authorizes file download for evaluator: Strictly scoped to assigned project files
   */
  static async authorizeEvaluatorDownload(
    evaluatorId: string,
    projectId: string,
    storageObjectId: string
  ): Promise<{ downloadUrl: string; fileName: string }> {
    // 1. Assert active assignment for this project
    const assignment = await this.assertEvaluatorProjectScope(evaluatorId, projectId);

    // 2. Authorize via R2StorageService
    const actor: StorageActorContext = {
      userId: evaluatorId,
      tenantId: assignment.institutionId,
      role: 'EVALUATOR',
    };

    const download = await R2StorageService.authorizeDownload(actor, storageObjectId);
    return {
      downloadUrl: download.downloadUrl,
      fileName: download.fileName,
    };
  }

  /**
   * Multi-Assignment Isolation: Check active assignments across different institutions
   */
  static async getEvaluatorActiveInstitutions(evaluatorId: string): Promise<string[]> {
    const { data: assignments } = await supabaseAdmin
      .from('evaluator_assignments')
      .select('institution_id, view_from, evaluation_end_at, access_lifecycle_status, evaluation_status, auto_revoke_on_completion')
      .eq('evaluator_id', evaluatorId);

    if (!assignments) return [];

    const activeInstitutions = new Set<string>();
    for (const a of assignments) {
      const v = this.evaluateAccessValidity({
        viewFrom: a.view_from,
        evaluationEndAt: a.evaluation_end_at,
        lifecycleStatus: a.access_lifecycle_status as EvaluatorLifecycleState,
        evaluationStatus: a.evaluation_status,
        autoRevokeOnCompletion: a.auto_revoke_on_completion,
      });
      if (v.allowed) {
        activeInstitutions.add(a.institution_id);
      }
    }

    return Array.from(activeInstitutions);
  }
}

