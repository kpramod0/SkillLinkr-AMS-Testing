// Automatic Academic Notification Dispatchers for Phase N1
// Strictly observes academic workflows; idempotent; transaction-safe.

import { pgDb } from '@/lib/pg-db';
import { queueNotificationEvent } from "./notification-engine";
import { CanonicalEventType, NotificationPriority } from "./canonical-events";

export type CycleAssignmentStudentParams = {
  institutionId?: string | null;
  cycleId: string;
  cycleName: string;
  studentEmail: string;
  studentName?: string;
  studentUserId?: string;
};

export type CycleAssignmentFacultyParams = {
  institutionId?: string | null;
  cycleId: string;
  cycleName: string;
  facultyEmail: string;
  facultyName?: string;
  facultyUserId?: string;
};

export type SupervisorReminderParams = {
  institutionId?: string | null;
  cycleId: string;
  cycleName: string;
  studentEmail: string;
  studentName?: string;
  studentUserId?: string;
  reminderWindow?: string;
};

export type TeamInvitationNotificationParams = {
  institutionId?: string | null;
  teamId: string;
  teamName: string;
  cycleName?: string;
  inviterName: string;
  inviteeEmail: string;
  inviteeName?: string;
  inviteeUserId?: string;
};

export type TeamInvitationResponseParams = {
  institutionId?: string | null;
  teamId: string;
  teamName: string;
  responderEmail: string;
  responderName?: string;
  inviterEmail: string;
  action: "accept" | "decline";
};

export type SupervisionRequestNotificationParams = {
  institutionId?: string | null;
  cycleId?: string | null;
  cycleName?: string;
  teamId: string;
  teamName: string;
  facultyEmail: string;
  facultyName?: string;
};

export type SupervisionResponseNotificationParams = {
  institutionId?: string | null;
  cycleId?: string | null;
  teamId: string;
  teamName: string;
  supervisorName: string;
  projectCode?: string;
  memberEmails: string[];
  action: "accept" | "reject";
};

export type ProjectAllocationNotificationParams = {
  institutionId?: string | null;
  cycleId?: string | null;
  projectCode: string;
  projectTitle: string;
  supervisorEmail: string;
  supervisorName: string;
  studentEmails: string[];
};

export type EvaluationScheduleNotificationParams = {
  institutionId?: string | null;
  cycleId?: string | null;
  projectId: string;
  projectCode: string;
  recipientEmails: string[];
  scheduleDateStr: string;
  isRescheduled?: boolean;
};

export type ResultReleasedNotificationParams = {
  institutionId?: string | null;
  cycleId?: string | null;
  projectId: string;
  projectCode?: string;
  studentEmails: string[];
  isPublished: boolean;
};

/**
 * AUTO01: Student assigned to Academic Cycle
 */
export async function notifyStudentCycleAssignment(params: CycleAssignmentStudentParams) {
  const cleanEmail = params.studentEmail.toLowerCase().trim();
  const name = params.studentName || cleanEmail.split("@")[0];

  return queueNotificationEvent({
    institutionId: params.institutionId,
    eventType: "ACADEMIC_CYCLE_ASSIGNED_STUDENT",
    priority: "IMPORTANT",
    channels: ["MAIN_NOTIFICATION", "EMAIL"],
    recipientEmail: cleanEmail,
    recipientName: name,
    recipientUserId: params.studentUserId,
    title: `Assigned to ${params.cycleName}`,
    body: `You have been added to the ${params.cycleName} academic cycle. Open Academic Projects to continue.`,
    deepLinkType: "ACADEMIC_CYCLE",
    deepLinkRef: params.cycleId,
    relatedEntityType: "academic_cycle",
    relatedEntityId: params.cycleId,
    idempotencyKey: `notif_cycle_student_${params.cycleId}_${cleanEmail}`
  });
}

/**
 * AUTO02: Faculty assigned to Academic Cycle
 */
export async function notifyFacultyCycleAssignment(params: CycleAssignmentFacultyParams) {
  const cleanEmail = params.facultyEmail.toLowerCase().trim();
  const name = params.facultyName || cleanEmail.split("@")[0];

  return queueNotificationEvent({
    institutionId: params.institutionId,
    eventType: "ACADEMIC_CYCLE_ASSIGNED_FACULTY",
    priority: "IMPORTANT",
    channels: ["MAIN_NOTIFICATION", "EMAIL"],
    recipientEmail: cleanEmail,
    recipientName: name,
    recipientUserId: params.facultyUserId,
    title: `Assigned to ${params.cycleName}`,
    body: `You have been added as eligible Faculty/Supervisor for this academic cycle.`,
    deepLinkType: "ACADEMIC_CYCLE",
    deepLinkRef: params.cycleId,
    relatedEntityType: "academic_cycle",
    relatedEntityId: params.cycleId,
    idempotencyKey: `notif_cycle_faculty_${params.cycleId}_${cleanEmail}`
  });
}

/**
 * AUTO04 / AUTO05: Supervisor Selection Reminder
 * Only sends if student does not yet have an assigned supervisor.
 */
export async function dispatchSupervisorSelectionReminder(params: SupervisorReminderParams): Promise<string | null> {
  const cleanEmail = params.studentEmail.toLowerCase().trim();

  // Verify student truly has no supervisor
  const { data: alloc } = await pgDb
    .from("academic_student_allocations")
    .select("project_assignment_id, supervisor_id")
    .eq("cycle_id", params.cycleId)
    .ilike("student_id", cleanEmail)
    .maybeSingle();

  if (alloc && (alloc.supervisor_id || alloc.project_assignment_id)) {
    // Student already has a supervisor or project - MUST STOP reminder! (AUTO05)
    return null;
  }

  const windowKey = params.reminderWindow || new Date().toISOString().slice(0, 10);
  const name = params.studentName || cleanEmail.split("@")[0];

  return queueNotificationEvent({
    institutionId: params.institutionId,
    eventType: "SUPERVISOR_SELECTION_PENDING",
    priority: "IMPORTANT",
    channels: ["MAIN_NOTIFICATION", "EMAIL"],
    recipientEmail: cleanEmail,
    recipientName: name,
    recipientUserId: params.studentUserId,
    title: `Supervisor Selection Reminder`,
    body: `Hi ${name}, you have not yet been allocated to a Supervisor for ${params.cycleName}. Please complete Supervisor selection as soon as possible.`,
    deepLinkType: "SUPERVISOR_SELECTION",
    deepLinkRef: params.cycleId,
    relatedEntityType: "academic_cycle",
    relatedEntityId: params.cycleId,
    idempotencyKey: `notif_sup_reminder_${params.cycleId}_${cleanEmail}_${windowKey}`
  });
}

/**
 * AUTO06: Team Invitation Sent to Invitee
 */
export async function notifyTeamInvitation(params: TeamInvitationNotificationParams) {
  const cleanInvitee = params.inviteeEmail.toLowerCase().trim();

  return queueNotificationEvent({
    institutionId: params.institutionId,
    eventType: "TEAM_INVITATION",
    priority: "NORMAL",
    channels: ["MAIN_NOTIFICATION", "EMAIL"],
    recipientEmail: cleanInvitee,
    recipientName: params.inviteeName || cleanInvitee.split("@")[0],
    recipientUserId: params.inviteeUserId,
    title: `Team Invitation: ${params.teamName}`,
    body: `${params.inviterName} invited you to join Team ${params.teamName} for ${params.cycleName || "Academic Projects"}.`,
    deepLinkType: "TEAM_INVITATION",
    deepLinkRef: params.teamId,
    relatedEntityType: "teams",
    relatedEntityId: params.teamId,
    idempotencyKey: `notif_team_inv_${params.teamId}_${cleanInvitee}`
  });
}

/**
 * AUTO07 / Rejection: Team Invitation Accepted/Declined Sent to Inviter
 */
export async function notifyTeamInvitationResponse(params: TeamInvitationResponseParams) {
  const cleanInviter = params.inviterEmail.toLowerCase().trim();
  const responder = params.responderName || params.responderEmail.split("@")[0];

  if (params.action === "accept") {
    return queueNotificationEvent({
      institutionId: params.institutionId,
      eventType: "TEAM_INVITATION_ACCEPTED",
      priority: "NORMAL",
      channels: ["MAIN_NOTIFICATION", "EMAIL"],
      recipientEmail: cleanInviter,
      recipientName: cleanInviter.split("@")[0],
      title: `Invitation Accepted`,
      body: `${responder} accepted your invitation to join Team ${params.teamName}.`,
      deepLinkType: "ACADEMIC_PROJECT",
      deepLinkRef: params.teamId,
      relatedEntityType: "teams",
      relatedEntityId: params.teamId,
      idempotencyKey: `notif_team_acc_${params.teamId}_${params.responderEmail}_${cleanInviter}`
    });
  } else {
    return queueNotificationEvent({
      institutionId: params.institutionId,
      eventType: "TEAM_INVITATION_REJECTED",
      priority: "NORMAL",
      channels: ["MAIN_NOTIFICATION"],
      recipientEmail: cleanInviter,
      recipientName: cleanInviter.split("@")[0],
      title: `Invitation Declined`,
      body: `${responder} was unable to accept your invitation to join Team ${params.teamName}. You may invite another student.`,
      deepLinkType: "ACADEMIC_PROJECT",
      deepLinkRef: params.teamId,
      relatedEntityType: "teams",
      relatedEntityId: params.teamId,
      idempotencyKey: `notif_team_rej_${params.teamId}_${params.responderEmail}_${cleanInviter}`
    });
  }
}

/**
 * AUTO08: Supervision Requested Sent to Faculty
 */
export async function notifySupervisionRequested(params: SupervisionRequestNotificationParams) {
  const cleanFaculty = params.facultyEmail.toLowerCase().trim();
  const cycleLabel = params.cycleName || "this academic cycle";

  return queueNotificationEvent({
    institutionId: params.institutionId,
    eventType: "SUPERVISION_REQUESTED",
    priority: "IMPORTANT",
    channels: ["MAIN_NOTIFICATION", "EMAIL"],
    recipientEmail: cleanFaculty,
    recipientName: params.facultyName || cleanFaculty.split("@")[0],
    title: `New Supervision Request`,
    body: `Team ${params.teamName} has requested you as Supervisor for ${cycleLabel}.`,
    deepLinkType: "SUPERVISION_REQUESTS",
    deepLinkRef: params.teamId,
    relatedEntityType: "teams",
    relatedEntityId: params.teamId,
    idempotencyKey: `notif_sup_req_${params.teamId}_${cleanFaculty}`
  });
}

/**
 * AUTO09 / AUTO10: Supervision Accepted or Rejected Sent to Team Members
 */
export async function notifySupervisionResponse(params: SupervisionResponseNotificationParams) {
  const results: (string | null)[] = [];

  for (const rawEmail of params.memberEmails) {
    const cleanEmail = rawEmail.toLowerCase().trim();
    if (!cleanEmail) continue;

    if (params.action === "accept") {
      const qId = await queueNotificationEvent({
        institutionId: params.institutionId,
        eventType: "SUPERVISION_ACCEPTED",
        priority: "IMPORTANT",
        channels: ["MAIN_NOTIFICATION", "EMAIL"],
        recipientEmail: cleanEmail,
        recipientName: cleanEmail.split("@")[0],
        title: `Supervisor Request Accepted`,
        body: `${params.supervisorName} has accepted your supervision request for Team ${params.teamName}.`,
        deepLinkType: "ACADEMIC_PROJECT",
        deepLinkRef: params.teamId,
        relatedEntityType: "teams",
        relatedEntityId: params.teamId,
        idempotencyKey: `notif_sup_acc_${params.teamId}_${cleanEmail}`
      });
      results.push(qId);
    } else {
      // Rejection: Never leak private faculty remarks
      const qId = await queueNotificationEvent({
        institutionId: params.institutionId,
        eventType: "SUPERVISION_REJECTED",
        priority: "IMPORTANT",
        channels: ["MAIN_NOTIFICATION", "EMAIL"],
        recipientEmail: cleanEmail,
        recipientName: cleanEmail.split("@")[0],
        title: `Supervisor Request Update`,
        body: `${params.supervisorName} was unable to accept your supervision request. You may select another eligible Supervisor.`,
        deepLinkType: "SUPERVISOR_SELECTION",
        deepLinkRef: params.teamId,
        relatedEntityType: "teams",
        relatedEntityId: params.teamId,
        idempotencyKey: `notif_sup_rej_${params.teamId}_${cleanEmail}`
      });
      results.push(qId);
    }
  }

  return results;
}

/**
 * AUTO11: Project Allocation Sent to Students & Supervisor
 */
export async function notifyProjectAllocated(params: ProjectAllocationNotificationParams) {
  const results: (string | null)[] = [];

  // Notify Students
  for (const rawEmail of params.studentEmails) {
    const cleanEmail = rawEmail.toLowerCase().trim();
    if (!cleanEmail) continue;

    const qId = await queueNotificationEvent({
      institutionId: params.institutionId,
      eventType: "PROJECT_ALLOCATED",
      priority: "IMPORTANT",
      channels: ["MAIN_NOTIFICATION", "EMAIL"],
      recipientEmail: cleanEmail,
      recipientName: cleanEmail.split("@")[0],
      title: `Academic Project Allocated`,
      body: `Your academic Project has been registered as ${params.projectCode} under ${params.supervisorName}.`,
      deepLinkType: "ACADEMIC_PROJECT",
      deepLinkRef: params.projectCode,
      relatedEntityType: "academic_project",
      relatedEntityId: params.projectCode,
      idempotencyKey: `notif_proj_alloc_${params.projectCode}_${cleanEmail}`
    });
    results.push(qId);
  }

  // Notify Supervisor
  const cleanSupEmail = params.supervisorEmail.toLowerCase().trim();
  if (cleanSupEmail) {
    const supQId = await queueNotificationEvent({
      institutionId: params.institutionId,
      eventType: "PROJECT_ALLOCATED",
      priority: "IMPORTANT",
      channels: ["MAIN_NOTIFICATION", "EMAIL"],
      recipientEmail: cleanSupEmail,
      recipientName: params.supervisorName,
      title: `Academic Project Allocated`,
      body: `Project ${params.projectCode} (${params.projectTitle}) has been allocated to your supervision.`,
      deepLinkType: "ACADEMIC_PROJECT",
      deepLinkRef: params.projectCode,
      relatedEntityType: "academic_project",
      relatedEntityId: params.projectCode,
      idempotencyKey: `notif_proj_alloc_${params.projectCode}_${cleanSupEmail}`
    });
    results.push(supQId);
  }

  return results;
}

/**
 * AUTO12: Evaluation Scheduled or Rescheduled Sent to Intended Users
 */
export async function notifyEvaluationSchedule(params: EvaluationScheduleNotificationParams) {
  const results: (string | null)[] = [];
  const eventType: CanonicalEventType = params.isRescheduled ? "EVALUATION_RESCHEDULED" : "EVALUATION_SCHEDULED";
  const priority: NotificationPriority = params.isRescheduled ? "URGENT" : "IMPORTANT";
  const title = params.isRescheduled ? `Evaluation Rescheduled: ${params.projectCode}` : `Evaluation Scheduled: ${params.projectCode}`;
  const body = params.isRescheduled
    ? `Your project evaluation for ${params.projectCode} has been rescheduled to ${params.scheduleDateStr}. Please review your schedule.`
    : `Your project evaluation for ${params.projectCode} has been scheduled for ${params.scheduleDateStr}.`;

  for (const rawEmail of params.recipientEmails) {
    const cleanEmail = rawEmail.toLowerCase().trim();
    if (!cleanEmail) continue;

    const qId = await queueNotificationEvent({
      institutionId: params.institutionId,
      eventType,
      priority,
      channels: ["MAIN_NOTIFICATION", "EMAIL"],
      recipientEmail: cleanEmail,
      recipientName: cleanEmail.split("@")[0],
      title,
      body,
      deepLinkType: "EVALUATION_SCHEDULE",
      deepLinkRef: params.projectId,
      relatedEntityType: "evaluation_schedule",
      relatedEntityId: params.projectId,
      idempotencyKey: `notif_eval_sched_${params.projectId}_${params.isRescheduled ? "resched" : "sched"}_${cleanEmail}_${params.scheduleDateStr}`
    });
    results.push(qId);
  }

  return results;
}

/**
 * AUTO13 / AUTO14: Official Result Release
 * CRITICAL: Strictly verifies publication status before notifying!
 * Never includes numeric marks or internal comments in push/email.
 */
export async function notifyResultReleased(params: ResultReleasedNotificationParams) {
  if (!params.isPublished) {
    // Draft, unfinalized or unpublished result - MUST NEVER leak! (AUTO14)
    return [];
  }

  const results: (string | null)[] = [];

  for (const rawEmail of params.studentEmails) {
    const cleanEmail = rawEmail.toLowerCase().trim();
    if (!cleanEmail) continue;

    const qId = await queueNotificationEvent({
      institutionId: params.institutionId,
      eventType: "RESULT_RELEASED",
      priority: "IMPORTANT",
      channels: ["MAIN_NOTIFICATION", "EMAIL"],
      recipientEmail: cleanEmail,
      recipientName: cleanEmail.split("@")[0],
      title: `Academic Evaluation Result Available`,
      body: `Your approved academic Project evaluation is now available. Open Academic Results to review.`,
      deepLinkType: "RESULTS",
      deepLinkRef: params.projectCode,
      relatedEntityType: "evaluation_result",
      relatedEntityId: params.projectId,
      idempotencyKey: `notif_result_released_${params.projectId}_${cleanEmail}`
    });
    results.push(qId);
  }

  return results;
}
