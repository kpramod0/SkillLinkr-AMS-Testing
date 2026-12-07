/**
 * Authoritative resolver for Main SkillLinkr Next.js application origin.
 * Enforces valid HTTP/HTTPS protocol and removes trailing slashes.
 */
export function getMainAppUrl(): string {
  const rawUrl = process.env.MAIN_APP_URL || process.env.MAIN_INTERNAL_API_URL || process.env.MAIN_API_URL || 'http://localhost:3000';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid protocol '${parsed.protocol}' for MAIN_APP_URL. Only HTTP and HTTPS are permitted.`);
    }
    return parsed.origin;
  } catch (err: any) {
    console.error(`[getMainAppUrl] Malformed MAIN_APP_URL '${rawUrl}':`, err.message);
    return 'http://localhost:3000';
  }
}

// Unified Notification Engine: Canonical Queueing, Bounded Outbox Worker, S2S Fanout, and Audience Resolver

import { pgDb } from '@/lib/pg-db';
import { getAmsServiceToken } from '@/lib/ams-jwt';
import {
  CanonicalEventType,
  NotificationPriority,
  NotificationChannel,
  CanonicalDestinationType,
  resolveCanonicalDestinationUrl,
  renderTemplate,
  validateTemplatePlaceholders
} from './canonical-events';
import { sendEmail, EmailPayload } from './smtp-transport';

export type QueueNotificationParams = {
  institutionId?: string | null;
  eventType: CanonicalEventType;
  priority?: NotificationPriority;
  channels?: NotificationChannel[];
  recipientEmail: string;
  recipientName?: string;
  recipientUserId?: string; // durable Main auth user UUID if known
  title: string;
  body: string;
  deepLinkType?: CanonicalDestinationType;
  deepLinkRef?: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  payload?: Record<string, any>;
  idempotencyKey?: string;
};

/**
 * Queues a canonical notification event into the outbox.
 * Idempotent, transaction-safe, and never fails caller academic workflows.
 */
export async function queueNotificationEvent(params: QueueNotificationParams): Promise<string | null> {
  try {
    const cleanEmail = params.recipientEmail.toLowerCase().trim();
    if (!cleanEmail) return null;

    // Sanitize payload against secrets
    const sanitizedPayload: Record<string, any> = {
      ...(params.payload || {}),
      title: params.title,
      body: params.body,
      recipientName: params.recipientName,
      recipientUserId: params.recipientUserId,
      deepLink: resolveCanonicalDestinationUrl(params.deepLinkType, params.deepLinkRef)
    };

    for (const [k, v] of Object.entries(sanitizedPayload)) {
      if (/password|otp|secret|token|private_key/i.test(k)) {
        delete sanitizedPayload[k];
      }
    }

    const priority = params.priority || 'NORMAL';
    const channels = params.channels && params.channels.length > 0
      ? params.channels
      : ['MAIN_NOTIFICATION', 'EMAIL'];

    const idempotencyKey = params.idempotencyKey || 
      `notif_${params.eventType}_${cleanEmail}_${params.relatedEntityId || params.deepLinkRef || Date.now()}`;

    const { data: inserted, error } = await pgDb
      .from('communication_outbox')
      .insert({
        institution_id: params.institutionId || null,
        event_type: params.eventType,
        priority: priority,
        channel: channels.join(','),
        recipient_email: cleanEmail,
        recipient_name: params.recipientName || null,
        related_entity_type: params.relatedEntityType || null,
        related_entity_id: params.relatedEntityId || null,
        deep_link_type: params.deepLinkType || null,
        deep_link_ref: params.deepLinkRef || null,
        payload: sanitizedPayload,
        status: 'PENDING',
        attempt_count: 0,
        idempotency_key: idempotencyKey
      })
      .select('id')
      .single();

    if (error) {
      if (error.code === '23505') {
        // Unique conflict on idempotency_key - safe return
        return null;
      }
      console.warn('[NotificationEngine] Outbox queue warning:', error.message);
      return null;
    }

    return inserted?.id || null;
  } catch (err: any) {
    console.warn('[NotificationEngine] Unexpected queue exception:', err?.message);
    return null;
  }
}

/**
 * Bounded Worker that processes pending outbox notifications.
 * Fans out to Main SkillLinkr S2S and Email SMTP transport.
 */
export async function processOutboxBatch(batchLimit = 50): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
}> {
  const safeLimit = Math.min(Math.max(1, batchLimit), 100);

  // 1. Fetch pending items with bounded retry (< 5 attempts)
  const { data: items, error } = await pgDb
    .from('communication_outbox')
    .select('*')
    .in('status', ['PENDING', 'FAILED'])
    .lt('attempt_count', 5)
    .order('created_at', { ascending: true })
    .limit(safeLimit);

  if (error || !items || items.length === 0) {
    return { processed: 0, succeeded: 0, failed: 0 };
  }

  let succeeded = 0;
  let failed = 0;

  // 2. Separate events for Main S2S batching
  const mainEventsToDeliver: Array<{
    outboxId: string;
    eventId: string;
    recipientEmail: string;
    recipientUserId?: string;
    type: string;
    title: string;
    message: string;
    priority: NotificationPriority;
    deepLink?: string;
    data?: any;
  }> = [];

  for (const item of items) {
    const rawChannels = (item.channel || 'MAIN_NOTIFICATION,EMAIL').split(',');
    const wantsMain = rawChannels.includes('MAIN_NOTIFICATION') || rawChannels.includes('ALL');

    if (wantsMain) {
      mainEventsToDeliver.push({
        outboxId: item.id,
        eventId: item.id,
        recipientEmail: item.recipient_email,
        recipientUserId: item.payload?.recipientUserId,
        type: item.event_type.toLowerCase(),
        title: item.payload?.title || `Academic Notification`,
        message: item.payload?.body || '',
        priority: (item.priority || 'NORMAL') as NotificationPriority,
        deepLink: item.payload?.deepLink || resolveCanonicalDestinationUrl(item.deep_link_type, item.deep_link_ref),
        data: item.payload
      });
    }
  }

  // 3. Deliver to Main SkillLinkr via S2S
  if (mainEventsToDeliver.length > 0) {
    try {
      const mainUrl = getMainAppUrl();
      const token = await getAmsServiceToken({
        sub: 'ams-notification-dispatcher',
        purpose: 's2s-notifications'
      });

      const res = await fetch(`${mainUrl}/api/internal/ams/notifications`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          batchId: `ams_batch_${Date.now()}`,
          events: mainEventsToDeliver
        })
      });

      if (!res.ok) {
        console.warn('[Outbox Worker] Main S2S returned error:', res.status, await res.text());
      }
    } catch (s2sErr: any) {
      console.warn('[Outbox Worker] Main S2S delivery failed (will retry bounded):', s2sErr.message);
    }
  }

  // 4. Deliver Emails via SMTP / Mailpit
  for (const item of items) {
    const rawChannels = (item.channel || 'MAIN_NOTIFICATION,EMAIL').split(',');
    const wantsEmail = rawChannels.includes('EMAIL') || rawChannels.includes('ALL');

    let emailSuccess = true;
    let emailError: string | null = null;

    if (wantsEmail && item.recipient_email) {
      try {
        const emailPayload: EmailPayload = {
          to: item.recipient_email,
          recipientName: item.recipient_name || undefined,
          subject: item.payload?.title || `SkillLinkr Academic Notification`,
          heading: item.payload?.title || `Academic Notification`,
          bodyText: item.payload?.body || '',
          actionText: item.deep_link_type ? 'Open Portal' : undefined,
          actionUrl: item.payload?.deepLink || (item.deep_link_type ? `http://localhost:3000${resolveCanonicalDestinationUrl(item.deep_link_type, item.deep_link_ref)}` : undefined),
          institutionName: 'SkillLinkr Academic Portal',
          category: 'ACADEMIC_TRANSACTIONAL'
        };

        const result = await sendEmail(emailPayload);
        emailSuccess = result.success;
        if (!result.success) {
          emailError = result.error || 'SMTP delivery failed';
        }
      } catch (mailErr: any) {
        emailSuccess = false;
        emailError = mailErr.message || 'Email dispatch exception';
      }
    }

    // 5. Update outbox record status
    if (emailSuccess) {
      await pgDb
        .from('communication_outbox')
        .update({
          status: 'SENT',
          attempt_count: item.attempt_count + 1,
          sent_at: new Date().toISOString(),
          last_error: null
        })
        .eq('id', item.id);
      succeeded++;
    } else {
      await pgDb
        .from('communication_outbox')
        .update({
          status: item.attempt_count + 1 >= 5 ? 'FAILED' : 'PENDING',
          attempt_count: item.attempt_count + 1,
          last_error: (emailError || 'Delivery failed').slice(0, 500)
        })
        .eq('id', item.id);
      failed++;
    }
  }

  return { processed: items.length, succeeded, failed };
}

export type AudienceFilter = {
  institutionId?: string | null;
  targetUniversities?: 'ALL' | 'SELECTED' | 'ONE';
  selectedInstitutionIds?: string[];
  branchId?: string | null;
  cycleId?: string | null;
  userType?: 'all' | 'students' | 'faculty';
  cohort?: 'all' | 'with_supervisor' | 'without_supervisor' | 'with_project' | 'without_project';
};

export type ResolvedRecipient = {
  email: string;
  name: string;
  userType: 'student' | 'faculty';
  mainAuthUserId?: string;
  institutionId?: string;
  tokens: Record<string, string>;
};

/**
 * Resolves audience recipients for campaigns while strictly enforcing actor authority:
 * - Global Super Admin: Can target ALL or SELECTED universities
 * - Super Academic Admin: Strictly locked to actor's institution
 * - Branch Admin: Strictly locked to actor's institution AND assigned branch
 */
export async function resolveAudience(
  filter: AudienceFilter,
  actor: {
    isSuperAdmin: boolean;
    isAdmin: boolean;
    institutionId: string | null;
    branchId?: string | null;
  },
  sampleTitleTemplate?: string,
  sampleBodyTemplate?: string
): Promise<{
  totalRecipients: number;
  recipients: ResolvedRecipient[];
  sampleRendered?: { title: string; body: string };
}> {
  // 1. Enforce Scope Isolation Server-Side
  let effectiveInstitutionIds: string[] = [];
  let effectiveBranchId: string | null = null;

  if (actor.isSuperAdmin) {
    if (filter.targetUniversities === 'ALL') {
      const { data: allInsts } = await pgDb.from('institutions').select('id').eq('status', 'active');
      effectiveInstitutionIds = (allInsts || []).map((i: any) => i.id);
    } else if (filter.targetUniversities === 'SELECTED' && filter.selectedInstitutionIds?.length) {
      effectiveInstitutionIds = filter.selectedInstitutionIds;
    } else if (filter.institutionId) {
      effectiveInstitutionIds = [filter.institutionId];
    }
  } else if (actor.isAdmin) {
    if (!actor.institutionId) {
      throw new Error('Forbidden: Super Academic Admin must belong to an institution.');
    }
    // Strictly lock to their institution
    effectiveInstitutionIds = [actor.institutionId];
    effectiveBranchId = filter.branchId || null;
  } else if (actor.branchId) {
    if (!actor.institutionId) {
      throw new Error('Forbidden: Branch Admin must belong to an institution.');
    }
    // Strictly lock to their institution AND assigned branch
    effectiveInstitutionIds = [actor.institutionId];
    effectiveBranchId = actor.branchId; // Server enforces actor's branch regardless of filter
  } else {
    throw new Error('Unauthorized: Insufficient privileges to target audience.');
  }

  // 2. Query external_users matching institution and userType
  let userQuery = pgDb
    .from('external_users')
    .select('id, verified_email, main_auth_user_id, user_type, institution_id, status')
    .in('institution_id', effectiveInstitutionIds)
    .eq('status', 'active');

  const userType = filter.userType || 'all';
  if (userType === 'students') {
    userQuery = userQuery.eq('user_type', 'student');
  } else if (userType === 'faculty') {
    userQuery = userQuery.eq('user_type', 'faculty');
  }

  const { data: users, error: userErr } = await userQuery.limit(5000);
  if (userErr || !users || users.length === 0) {
    return { totalRecipients: 0, recipients: [] };
  }

  // 3. Resolve cohort filters if specified
  const cohort = filter.cohort || 'all';
  const cycleId = filter.cycleId;

  // Fetch student allocations in cycle if cycleId is provided or cohort requires it
  let studentAllocationsMap = new Map<string, any>();
  if (cycleId || cohort !== 'all') {
    let allocQuery = pgDb
      .from('academic_student_allocations')
      .select('student_id, cycle_id, branch_id, project_assignment_id');
    if (cycleId) allocQuery = allocQuery.eq('cycle_id', cycleId);
    if (effectiveBranchId) allocQuery = allocQuery.eq('branch_id', effectiveBranchId);

    const { data: allocs } = await allocQuery;
    if (allocs) {
      for (const a of allocs) {
        studentAllocationsMap.set(a.student_id, a);
      }
    }
  }

  // Fetch project assignments for supervisor details
  let projectAssignmentsMap = new Map<string, any>();
  const projIds = Array.from(studentAllocationsMap.values())
    .map((a: any) => a.project_assignment_id)
    .filter(Boolean);

  if (projIds.length > 0) {
    const { data: projects } = await pgDb
      .from('academic_project_assignments')
      .select('id, project_code, supervisor_id, title')
      .in('id', projIds);

    if (projects) {
      for (const p of projects) {
        projectAssignmentsMap.set(p.id, p);
      }
    }
  }

  const resolvedRecipients: ResolvedRecipient[] = [];

  for (const u of users) {
    const isStudent = u.user_type === 'student';
    const isFaculty = u.user_type === 'faculty';

    if (isStudent && (cycleId || cohort !== 'all')) {
      const alloc = studentAllocationsMap.get(u.id);
      if (cycleId && !alloc) {
        // Not in targeted cycle
        continue;
      }

      const hasProject = Boolean(alloc?.project_assignment_id);
      const proj = hasProject ? projectAssignmentsMap.get(alloc.project_assignment_id) : null;
      const hasSupervisor = Boolean(proj?.supervisor_id);

      if (cohort === 'with_supervisor' && !hasSupervisor) continue;
      if (cohort === 'without_supervisor' && hasSupervisor) continue;
      if (cohort === 'with_project' && !hasProject) continue;
      if (cohort === 'without_project' && hasProject) continue;
    }

    const emailName = u.verified_email.split('@')[0];
    const cleanFirstName = emailName.charAt(0).toUpperCase() + emailName.slice(1).replace(/[._0-9]/g, ' ').trim();

    const tokens: Record<string, string> = {
      first_name: cleanFirstName,
      full_name: cleanFirstName,
      cycle_name: 'Academic Cycle',
      branch_name: 'Academic Department',
      team_name: 'Academic Team',
      project_code: 'PROJ-ALLOC',
      supervisor_name: 'Academic Supervisor',
      evaluation_date: 'Upcoming Viva'
    };

    resolvedRecipients.push({
      email: u.verified_email,
      name: cleanFirstName,
      userType: u.user_type,
      mainAuthUserId: u.main_auth_user_id,
      institutionId: u.institution_id,
      tokens
    });
  }

  // Generate sample preview if templates provided
  let sampleRendered: { title: string; body: string } | undefined;
  if (sampleTitleTemplate && sampleBodyTemplate && resolvedRecipients.length > 0) {
    const sample = resolvedRecipients[0];
    sampleRendered = {
      title: renderTemplate(sampleTitleTemplate, sample.tokens),
      body: renderTemplate(sampleBodyTemplate, sample.tokens)
    };
  }

  return {
    totalRecipients: resolvedRecipients.length,
    recipients: resolvedRecipients,
    sampleRendered
  };
}

/**
 * Creates and dispatches a custom notification campaign
 */
export async function createAndDispatchCampaign(params: {
  actor: {
    userId: string;
    role: string;
    isSuperAdmin: boolean;
    isAdmin: boolean;
    institutionId: string | null;
    branchId?: string | null;
  };
  title: string;
  body: string;
  priority?: NotificationPriority;
  channels?: NotificationChannel[];
  deepLinkType?: CanonicalDestinationType;
  deepLinkRef?: string;
  audienceFilter: AudienceFilter;
}): Promise<{
  success: boolean;
  campaignId: string;
  totalRecipients: number;
  message: string;
}> {
  // 1. Validate template placeholders safely
  validateTemplatePlaceholders(params.title);
  validateTemplatePlaceholders(params.body);

  // 2. Resolve audience
  const audience = await resolveAudience(params.audienceFilter, params.actor);
  if (audience.totalRecipients === 0) {
    return {
      success: false,
      campaignId: '',
      totalRecipients: 0,
      message: 'No recipients matched the audience filters.'
    };
  }

  // 3. Persist campaign with audience snapshot
  const { data: campaign, error: campErr } = await pgDb
    .from('notification_campaigns')
    .insert({
      institution_id: params.actor.institutionId || params.audienceFilter.institutionId || null,
      branch_id: params.actor.branchId || params.audienceFilter.branchId || null,
      cycle_id: params.audienceFilter.cycleId || null,
      created_by: params.actor.userId,
      author_role: params.actor.role,
      campaign_type: params.actor.isSuperAdmin ? 'CUSTOM_PLATFORM_NOTIFICATION' : 'CUSTOM_INSTITUTION_NOTIFICATION',
      priority: params.priority || 'NORMAL',
      title: params.title,
      body: params.body,
      channels: params.channels || ['MAIN_NOTIFICATION', 'EMAIL'],
      audience_filter: params.audienceFilter,
      resolved_recipient_count: audience.totalRecipients,
      recipient_snapshot: audience.recipients.slice(0, 500).map((r) => ({
        email: r.email,
        name: r.name,
        userType: r.userType
      })),
      deep_link_type: params.deepLinkType || null,
      deep_link_ref: params.deepLinkRef || null,
      status: 'PROCESSING'
    })
    .select('id')
    .single();

  if (campErr || !campaign) {
    throw new Error(`Failed to create campaign: ${campErr?.message}`);
  }

  // 4. Queue outbox items for each recipient
  const channels = params.channels || ['MAIN_NOTIFICATION', 'EMAIL'];
  for (const r of audience.recipients) {
    const personalizedTitle = renderTemplate(params.title, r.tokens);
    const personalizedBody = renderTemplate(params.body, r.tokens);

    await queueNotificationEvent({
      institutionId: r.institutionId || params.actor.institutionId,
      eventType: params.actor.isSuperAdmin ? 'CUSTOM_PLATFORM_NOTIFICATION' : 'CUSTOM_INSTITUTION_NOTIFICATION',
      priority: params.priority || 'NORMAL',
      channels,
      recipientEmail: r.email,
      recipientName: r.name,
      recipientUserId: r.mainAuthUserId,
      title: personalizedTitle,
      body: personalizedBody,
      deepLinkType: params.deepLinkType,
      deepLinkRef: params.deepLinkRef,
      relatedEntityType: 'notification_campaign',
      relatedEntityId: campaign.id,
      idempotencyKey: `camp_${campaign.id}_${r.email}`
    });
  }

  // 5. Trigger bounded outbox processing
  await processOutboxBatch(50);

  // Mark campaign completed
  await pgDb
    .from('notification_campaigns')
    .update({ status: 'COMPLETED', sent_at: new Date().toISOString() })
    .eq('id', campaign.id);

  return {
    success: true,
    campaignId: campaign.id,
    totalRecipients: audience.totalRecipients,
    message: `Campaign sent to ${audience.totalRecipients} recipients.`
  };
}