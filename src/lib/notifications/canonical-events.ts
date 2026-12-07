// Canonical Academic Notification Events, Safe Placeholders, and Deep Links

export type CanonicalEventType =
  | 'ACADEMIC_CYCLE_ASSIGNED_STUDENT'
  | 'ACADEMIC_CYCLE_ASSIGNED_FACULTY'
  | 'SUPERVISOR_SELECTION_PENDING'
  | 'TEAM_INVITATION'
  | 'TEAM_INVITATION_ACCEPTED'
  | 'TEAM_INVITATION_REJECTED'
  | 'SUPERVISION_REQUESTED'
  | 'SUPERVISION_ACCEPTED'
  | 'SUPERVISION_REJECTED'
  | 'PROJECT_ALLOCATED'
  | 'EVALUATION_SCHEDULED'
  | 'EVALUATION_RESCHEDULED'
  | 'ACADEMIC_ANNOUNCEMENT'
  | 'RESULT_RELEASED'
  | 'CUSTOM_INSTITUTION_NOTIFICATION'
  | 'CUSTOM_PLATFORM_NOTIFICATION';

export type NotificationPriority = 'NORMAL' | 'IMPORTANT' | 'URGENT';

export type NotificationChannel = 'MAIN_NOTIFICATION' | 'EMAIL';

export const ALLOWED_PLACEHOLDERS = [
  'first_name',
  'full_name',
  'cycle_name',
  'branch_name',
  'team_name',
  'project_code',
  'supervisor_name',
  'evaluation_date'
] as const;

export type AllowedPlaceholder = typeof ALLOWED_PLACEHOLDERS[number];

const FORBIDDEN_WORDS = /password|otp|token|secret|private_key|api_key|service_role/i;

/**
 * Validates that template text only uses permitted safe placeholders
 * Throws an Error if unsupported or sensitive placeholders are detected.
 */
export function validateTemplatePlaceholders(text: string): { valid: boolean; invalidKeys: string[] } {
  if (!text) return { valid: true, invalidKeys: [] };

  const matches = text.match(/\{\{([^{}]+)\}\}/g) || [];
  const invalidKeys: string[] = [];

  for (const match of matches) {
    const rawKey = match.replace(/[{}]/g, '').trim();
    if (FORBIDDEN_WORDS.test(rawKey) || !(ALLOWED_PLACEHOLDERS as readonly string[]).includes(rawKey)) {
      invalidKeys.push(rawKey);
    }
  }

  if (invalidKeys.length > 0) {
    throw new Error(
      `Unsupported placeholder(s) detected: ${invalidKeys.map((k) => `{{${k}}}`).join(', ')}. ` +
      `Allowed placeholders are: ${ALLOWED_PLACEHOLDERS.map((k) => `{{${k}}}`).join(', ')}`
    );
  }

  return { valid: true, invalidKeys: [] };
}

/**
 * Safely renders a template string with resolved recipient placeholders
 */
export function renderTemplate(
  template: string,
  data: Record<string, string | number | undefined | null>
): string {
  if (!template) return '';
  validateTemplatePlaceholders(template);

  return template.replace(/\{\{([^{}]+)\}\}/g, (_, key) => {
    const cleanKey = key.trim();
    const val = data[cleanKey];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

export type CanonicalDestinationType =
  | 'ACADEMIC_DASHBOARD'
  | 'ACADEMIC_CYCLE'
  | 'TEAM_INVITATION'
  | 'ACADEMIC_PROJECT'
  | 'SUPERVISOR_SELECTION'
  | 'SUPERVISION_REQUESTS'
  | 'EVALUATION_SCHEDULE'
  | 'RESULTS'
  | 'OPPORTUNITIES';

/**
 * Maps a canonical destination type and safe entity reference to a trusted Main SkillLinkr route.
 * Admin CANNOT inject arbitrary URLs.
 */
export function resolveCanonicalDestinationUrl(
  destinationType?: CanonicalDestinationType | string | null,
  entityRef?: string | null
): string {
  if (!destinationType) return '/main/academic';

  const cleanType = destinationType.toUpperCase().trim();
  const cleanRef = entityRef ? encodeURIComponent(entityRef.trim()) : '';

  switch (cleanType) {
    case 'ACADEMIC_DASHBOARD':
      return '/main/academic';
    case 'ACADEMIC_CYCLE':
      return cleanRef ? `/main/academic?cycleId=${cleanRef}` : '/main/academic';
    case 'TEAM_INVITATION':
      return '/main/academic?tab=invitations';
    case 'ACADEMIC_PROJECT':
      return cleanRef ? `/main/academic?tab=projects&projectId=${cleanRef}` : '/main/academic?tab=projects';
    case 'SUPERVISOR_SELECTION':
      return '/main/academic?tab=supervisor-selection';
    case 'SUPERVISION_REQUESTS':
      return '/main/academic?tab=supervision';
    case 'EVALUATION_SCHEDULE':
      return '/main/academic?tab=evaluations';
    case 'RESULTS':
      return '/main/results';
    case 'OPPORTUNITIES':
      return '/main/opportunities';
    default:
      return '/main/academic';
  }
}